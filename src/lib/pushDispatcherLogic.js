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
