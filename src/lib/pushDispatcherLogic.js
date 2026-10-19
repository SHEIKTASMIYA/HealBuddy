// Pure helper logic for server-side push reminder dispatching and evaluation.
// Used by both Edge Functions and Node.js automated test suites.

import {
  DEFAULT_TIMEZONE,
  getLocalDateString,
  getLocalTimeString,
  getDayOfWeekForDate,
  buildScheduledForIso,
} from './reminders.js'

export const MAX_DISPATCH_ATTEMPTS = 3
export const CRASH_RECOVERY_INTERVAL_MS = 5 * 60 * 1000 // 5 minutes

/**
 * Constant-time string equality check to prevent timing attacks.
 *
 * NOTE: SubtleCrypto (crypto.subtle) does not define timingSafeEqual in the
 * standard Web Cryptography API. We perform a constant-time bitwise XOR
 * comparison over UTF-8 encoded byte arrays, ensuring consistent timing
 * regardless of match position and avoiding runtime missing-method errors.
 */
export function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const encoder = new TextEncoder()
  const aBuf = encoder.encode(a)
  const bBuf = encoder.encode(b)
  if (aBuf.byteLength !== bBuf.byteLength) return false

  let diff = 0
  for (let i = 0; i < aBuf.byteLength; i++) {
    diff |= aBuf[i] ^ bBuf[i]
  }
  return diff === 0
}

/**
 * Validates the server-to-server cron secret header.
 */
export function verifyCronSecret(headerSecret, expectedSecret) {
  if (!expectedSecret || typeof expectedSecret !== 'string' || expectedSecret.trim().length === 0) {
    return { valid: false, error: 'cron_secret_not_configured' }
  }
  if (!headerSecret || typeof headerSecret !== 'string' || headerSecret.trim().length === 0) {
    return { valid: false, error: 'missing_cron_secret' }
  }

  // Handle possible 'Bearer <secret>' formatting
  const sanitizedHeader = headerSecret.startsWith('Bearer ')
    ? headerSecret.slice(7).trim()
    : headerSecret.trim()

  if (!timingSafeEqual(sanitizedHeader, expectedSecret.trim())) {
    return { valid: false, error: 'invalid_cron_secret' }
  }

  return { valid: true }
}

/**
 * Checks whether an enabled schedule is valid and eligible for a medication on a given date.
 * Enforces ownership consistency and medication date range constraints.
 */
export function isScheduleEligibleOnDate(schedule, medication, localDate, dayOfWeek) {
  if (!schedule || !schedule.enabled) return false
  if (!medication || !medication.is_current) return false

  // Strict ownership check: medication and schedule must belong to the exact same user
  if (schedule.user_id !== medication.user_id) return false
  if (schedule.medication_id !== medication.id) return false

  // Check medication start and end date bounds
  if (medication.start_date && medication.start_date > localDate) return false
  if (medication.end_date && medication.end_date < localDate) return false

  // Check day of week
  const days = Array.isArray(schedule.days_of_week) ? schedule.days_of_week : []
  if (!days.includes(dayOfWeek)) return false

  return true
}

/**
 * Checks if the schedule reminder time matches the local time (HH:MM).
 */
export function isScheduleDueAtTime(schedule, localTimeHm) {
  if (!schedule || !schedule.reminder_time || !localTimeHm) return false
  const scheduleHm = schedule.reminder_time.slice(0, 5)
  return scheduleHm === localTimeHm
}

/**
 * Evaluates whether a schedule is due for a specific Date in its configured timezone.
 */
export function evaluateScheduleDueNow(schedule, medication, referenceDate = new Date()) {
  const tz = schedule.timezone || DEFAULT_TIMEZONE
  const localDate = getLocalDateString(referenceDate, tz)
  const localTimeHm = getLocalTimeString(referenceDate, tz)
  const dayOfWeek = getDayOfWeekForDate(localDate, tz)

  const isEligible = isScheduleEligibleOnDate(schedule, medication, localDate, dayOfWeek)
  if (!isEligible) return { isDue: false }

  const isDue = isScheduleDueAtTime(schedule, localTimeHm)
  if (!isDue) return { isDue: false }

  const scheduledForIso = buildScheduledForIso(localDate, schedule.reminder_time.slice(0, 5), tz)
  return {
    isDue: true,
    localDate,
    localTimeHm,
    scheduledForIso,
    timezone: tz,
  }
}

/**
 * Identifies dead Web Push endpoints based on HTTP response status.
 * HTTP 404 (Not Found) or 410 (Gone) indicates the subscription has expired or been revoked.
 */
export function isDeadEndpointStatusCode(statusCode) {
  return statusCode === 404 || statusCode === 410
}

/**
 * Computes next status and sanitized error code on dispatch failure.
 *
 * RETRY POLICY & PREVENTING TIGHT RETRY LOOPS:
 * The current schema does not have a `next_retry_at` column.
 * If we marked retryable failures as `status = 'pending'`, the scheduler would
 * immediately re-claim them on the next 1-minute tick because `scheduled_for <= now()`.
 *
 * Instead, for retryable failures (`attemptCount < maxAttempts`), the dispatch
 * remains in `status = 'processing'` with updated `claimed_at = now()` and `last_error`.
 * Because `claim_reminder_dispatches` only reclaims processing rows where
 * `claimed_at < now() - crash_recovery_interval` (5 minutes), this naturally
 * enforces a 5-minute backoff delay before the next retry attempt without tight loops.
 *
 * Once `attemptCount >= maxAttempts`, it permanently transitions to `status = 'failed'`.
 */
export function getNextDispatchStatusOnFailure(attemptCount, maxAttempts = MAX_DISPATCH_ATTEMPTS, isDeadEndpoint = false) {
  if (isDeadEndpoint) {
    return {
      status: 'failed',
      lastError: 'endpoint_unregistered',
      retryable: false,
    }
  }

  if (attemptCount >= maxAttempts) {
    return {
      status: 'failed',
      lastError: 'max_attempts_exceeded',
      retryable: false,
    }
  }

  return {
    status: 'processing',
    lastError: 'push_service_temporary_error',
    retryable: true,
  }
}

/**
 * Processes a batch of claimed dispatches with strict per-dispatch error isolation.
 * A database, network, or runtime failure for one dispatch must NEVER abort or
 * prevent subsequent dispatches in the batch from being processed.
 */
export async function processDispatchBatch(dispatches, processSingleDispatchFn) {
  const results = []
  if (!Array.isArray(dispatches)) return results

  for (const dispatch of dispatches) {
    try {
      const outcome = await processSingleDispatchFn(dispatch)
      results.push({ id: dispatch.id, success: true, outcome })
    } catch (err) {
      results.push({
        id: dispatch.id,
        success: false,
        error: sanitizeError(err) || 'dispatch_processing_error',
      })
    }
  }

  return results
}

/**
 * Converts ArrayBuffer or Uint8Array to hex string.
 */
export function bufferToHex(buffer) {
  const bytes = new Uint8Array(buffer)
  let hex = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    hex += bytes[i].toString(16).padStart(2, '0')
  }
  return hex
}

/**
 * Computes an HMAC-SHA256 hex signature over input string using Web Cryptography API.
 * Portable across Node.js, Deno, and modern browser environments.
 */
export async function computeHmacSha256(secret, message) {
  if (!secret || typeof secret !== 'string') throw new Error('Secret is required for HMAC')
  if (typeof message !== 'string') throw new Error('Message must be a string')

  const encoder = new TextEncoder()
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const signature = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(message))
  return bufferToHex(signature)
}

/**
 * Encodes an object to URL-safe Base64.
 */
export function base64UrlEncode(obj) {
  const json = JSON.stringify(obj)
  const bytes = new TextEncoder().encode(json)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  const base64 = btoa(binary)
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * Decodes a URL-safe Base64 string to an object.
 */
export function base64UrlDecode(str) {
  if (typeof str !== 'string') return null
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/')
  while (base64.length % 4) {
    base64 += '='
  }
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  const json = new TextDecoder().decode(bytes)
  return JSON.parse(json)
}

/**
 * Creates a narrowly scoped, cryptographically signed, expiring action token
 * for a specific dose occurrence.
 *
 * @param {Object} params
 * @param {string} params.userId
 * @param {string} params.scheduleId
 * @param {string} params.medicationId
 * @param {string} params.scheduledForIso
 * @param {string} params.secret - Server-side secret (e.g. CRON_SECRET)
 * @param {number} [params.expiresInSeconds=86400] - Token expiration in seconds (default: 24h)
 * @returns {Promise<string>} Token in format `${payloadBase64}.${hmacSignatureHex}`
 */
export async function createDoseActionToken({
  userId,
  scheduleId,
  medicationId,
  scheduledForIso,
  secret,
  expiresInSeconds = 86400,
}) {
  if (!userId || !scheduleId || !medicationId || !scheduledForIso || !secret) {
    throw new Error('Missing required parameters to create dose action token')
  }

  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds
  const payload = {
    uid: userId,
    sid: scheduleId,
    mid: medicationId,
    s_for: scheduledForIso,
    exp,
  }

  const payloadEncoded = base64UrlEncode(payload)
  const message = `${payload.uid}:${payload.sid}:${payload.mid}:${payload.s_for}:${payload.exp}`
  const signatureHex = await computeHmacSha256(secret, message)

  return `${payloadEncoded}.${signatureHex}`
}

/**
 * Validates a dose action token.
 *
 * Checks:
 * 1. Well-formed format
 * 2. Signature match using constant-time comparison
 * 3. Token expiration
 * 4. Matching schedule ID and scheduled_for timestamp
 *
 * @returns {Promise<{ valid: boolean, error?: string, payload?: object }>}
 */
export async function verifyDoseActionToken({
  token,
  secret,
  expectedScheduleId,
  expectedScheduledForIso,
}) {
  if (!secret || typeof secret !== 'string') {
    return { valid: false, error: 'secret_not_configured' }
  }
  if (!token || typeof token !== 'string') {
    return { valid: false, error: 'missing_token' }
  }

  const parts = token.split('.')
  if (parts.length !== 2) {
    return { valid: false, error: 'malformed_token' }
  }

  const [payloadEncoded, signatureHex] = parts
  let payload
  try {
    payload = base64UrlDecode(payloadEncoded)
  } catch {
    return { valid: false, error: 'invalid_token_payload' }
  }

  if (!payload || !payload.uid || !payload.sid || !payload.mid || !payload.s_for || !payload.exp) {
    return { valid: false, error: 'invalid_token_claims' }
  }

  // Check expiration
  const currentUnix = Math.floor(Date.now() / 1000)
  if (payload.exp < currentUnix) {
    return { valid: false, error: 'token_expired' }
  }

  // Verify HMAC signature using constant-time comparison
  const message = `${payload.uid}:${payload.sid}:${payload.mid}:${payload.s_for}:${payload.exp}`
  const expectedSigHex = await computeHmacSha256(secret, message)

  if (!timingSafeEqual(signatureHex, expectedSigHex)) {
    return { valid: false, error: 'invalid_token_signature' }
  }

  // Verify bound schedule and scheduled time if provided
  if (expectedScheduleId && payload.sid !== expectedScheduleId) {
    return { valid: false, error: 'schedule_mismatch' }
  }
  if (expectedScheduledForIso && payload.s_for !== expectedScheduledForIso) {
    return { valid: false, error: 'scheduled_time_mismatch' }
  }

  return { valid: true, payload }
}

/**
 * Generates the generic, privacy-conscious push notification payload.
 * NEVER includes medication names, dosages, symptoms, or diagnoses.
 */
export function buildGenericPushPayload() {
  return {
    title: 'HealBuddy Reminder',
    body: "It's time to check your medication reminder.",
    url: '/medicines?tab=doses',
    tag: 'medication-reminder',
  }
}

/**
 * Builds the enriched push payload with Taken and Not Taken actions and minimal dose context.
 * Strictly adheres to privacy mandates: NO medication names, NO patient names, NO dosages.
 */
export function buildDosePushPayload({
  scheduleId,
  scheduledForIso,
  actionToken,
  actionEndpointUrl,
}) {
  return {
    title: 'HealBuddy Reminder',
    body: "It's time to check your medication reminder.",
    url: '/medicines?tab=doses',
    tag: 'medication-reminder',
    actions: [
      { action: 'taken', title: 'Taken' },
      { action: 'not_taken', title: 'Not Taken' },
    ],
    dose: {
      schedule_id: scheduleId,
      scheduled_for: scheduledForIso,
      token: actionToken,
      endpoint: actionEndpointUrl || '',
    },
  }
}

/**
 * Prepares an idempotent dose log insert/update.
 * Prevents duplicate logs, protects against cross-user mutations, and updates conflicting responses.
 */
export function prepareDoseActionRecord({
  userId,
  scheduleId,
  medicationId,
  targetStatus, // 'taken' | 'not_taken'
  scheduledForIso,
  existingLog = null,
  nowIso = new Date().toISOString(),
}) {
  if (!['taken', 'not_taken'].includes(targetStatus)) {
    return { valid: false, error: 'invalid_status' }
  }

  if (existingLog) {
    // If the existing record already has the target status, it's an idempotent no-op
    if (existingLog.status === targetStatus) {
      return {
        valid: true,
        action: 'noop',
        existingLogId: existingLog.id,
        status: targetStatus,
        alreadyRecorded: true,
      }
    }

    // Existing record exists with a conflicting status -> prepare update
    return {
      valid: true,
      action: 'update',
      existingLogId: existingLog.id,
      updatePayload: {
        status: targetStatus,
        taken_at: targetStatus === 'taken' ? nowIso : null,
        responded_at: nowIso,
        updated_at: nowIso,
      },
      status: targetStatus,
    }
  }

  // No existing log -> prepare insert
  return {
    valid: true,
    action: 'insert',
    insertPayload: {
      user_id: userId,
      schedule_id: scheduleId,
      medication_id: medicationId,
      status: targetStatus,
      scheduled_for: scheduledForIso,
      taken_at: targetStatus === 'taken' ? nowIso : null,
      responded_at: nowIso,
      updated_at: nowIso,
    },
    status: targetStatus,
  }
}

/**
 * Sanitizes errors to prevent credential, URL, or health data leakage.
 */
export function sanitizeError(err) {
  if (!err) return null
  if (typeof err === 'string') {
    if (err.includes('404') || err.includes('410') || err.includes('unregistered')) {
      return 'endpoint_unregistered'
    }
    if (err.includes('timeout') || err.includes('500') || err.includes('502') || err.includes('503')) {
      return 'push_service_temporary_error'
    }
    return 'push_dispatch_error'
  }
  if (err.statusCode === 404 || err.statusCode === 410) {
    return 'endpoint_unregistered'
  }
  if (err.statusCode >= 500) {
    return 'push_service_temporary_error'
  }
  return 'push_dispatch_error'
}
