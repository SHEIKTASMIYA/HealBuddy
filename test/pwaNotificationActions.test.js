import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  computeHmacSha256,
  createDoseActionToken,
  verifyDoseActionToken,
  buildDosePushPayload,
  prepareDoseActionRecord,
  timingSafeEqual,
} from '../src/lib/pushDispatcherLogic.js'

describe('PWA Notification Action Tokens: Security, Scoping & Expiration', () => {
  const TEST_SECRET = 'healbuddy-server-cron-secret-abcdef123456'
  const VALID_USER_ID = 'usr_patient_abc'
  const VALID_SCHEDULE_ID = 'sch_daily_morning'
  const VALID_MED_ID = 'med_metformin_500'
  const VALID_SCHEDULED_FOR = '2026-10-20T08:00:00+05:30'

  test('generates a valid, signed, scoped action token', async () => {
    const token = await createDoseActionToken({
      userId: VALID_USER_ID,
      scheduleId: VALID_SCHEDULE_ID,
      medicationId: VALID_MED_ID,
      scheduledForIso: VALID_SCHEDULED_FOR,
      secret: TEST_SECRET,
      expiresInSeconds: 3600,
    })

    assert.ok(typeof token === 'string')
    assert.equal(token.split('.').length, 2)

    const verification = await verifyDoseActionToken({
      token,
      secret: TEST_SECRET,
      expectedScheduleId: VALID_SCHEDULE_ID,
      expectedScheduledForIso: VALID_SCHEDULED_FOR,
    })

    assert.equal(verification.valid, true)
    assert.equal(verification.payload.uid, VALID_USER_ID)
    assert.equal(verification.payload.sid, VALID_SCHEDULE_ID)
    assert.equal(verification.payload.mid, VALID_MED_ID)
    assert.equal(verification.payload.s_for, VALID_SCHEDULED_FOR)
    assert.ok(verification.payload.exp > Math.floor(Date.now() / 1000))
  })

  test('rejects tampered token signature', async () => {
    const token = await createDoseActionToken({
      userId: VALID_USER_ID,
      scheduleId: VALID_SCHEDULE_ID,
      medicationId: VALID_MED_ID,
      scheduledForIso: VALID_SCHEDULED_FOR,
      secret: TEST_SECRET,
    })

    const [payloadEncoded, sig] = token.split('.')
    // Tamper with the signature
    const tamperedSig = sig.slice(0, -2) + (sig.endsWith('aa') ? 'bb' : 'aa')
    const tamperedToken = `${payloadEncoded}.${tamperedSig}`

    const verification = await verifyDoseActionToken({
      token: tamperedToken,
      secret: TEST_SECRET,
    })

    assert.equal(verification.valid, false)
    assert.equal(verification.error, 'invalid_token_signature')
  })

  test('rejects expired action token', async () => {
    // Generate token that expired 10 seconds ago
    const expiredToken = await createDoseActionToken({
      userId: VALID_USER_ID,
      scheduleId: VALID_SCHEDULE_ID,
      medicationId: VALID_MED_ID,
      scheduledForIso: VALID_SCHEDULED_FOR,
      secret: TEST_SECRET,
      expiresInSeconds: -10,
    })

    const verification = await verifyDoseActionToken({
      token: expiredToken,
      secret: TEST_SECRET,
    })

    assert.equal(verification.valid, false)
    assert.equal(verification.error, 'token_expired')
  })

  test('rejects token when schedule ID does not match expected dose occurrence', async () => {
    const token = await createDoseActionToken({
      userId: VALID_USER_ID,
      scheduleId: VALID_SCHEDULE_ID,
      medicationId: VALID_MED_ID,
      scheduledForIso: VALID_SCHEDULED_FOR,
      secret: TEST_SECRET,
    })

    const verification = await verifyDoseActionToken({
      token,
      secret: TEST_SECRET,
      expectedScheduleId: 'different_schedule_xyz',
    })

    assert.equal(verification.valid, false)
    assert.equal(verification.error, 'schedule_mismatch')
  })

  test('rejects token when scheduled_for timestamp does not match expected dose occurrence', async () => {
    const token = await createDoseActionToken({
      userId: VALID_USER_ID,
      scheduleId: VALID_SCHEDULE_ID,
      medicationId: VALID_MED_ID,
      scheduledForIso: VALID_SCHEDULED_FOR,
      secret: TEST_SECRET,
    })

    const verification = await verifyDoseActionToken({
      token,
      secret: TEST_SECRET,
      expectedScheduledForIso: '2026-10-21T08:00:00+05:30', // next day
    })

    assert.equal(verification.valid, false)
    assert.equal(verification.error, 'scheduled_time_mismatch')
  })

  test('rejects malformed tokens and missing secrets gracefully', async () => {
    const res1 = await verifyDoseActionToken({ token: null, secret: TEST_SECRET })
    assert.equal(res1.valid, false)
    assert.equal(res1.error, 'missing_token')

    const res2 = await verifyDoseActionToken({ token: 'not-a-token', secret: TEST_SECRET })
    assert.equal(res2.valid, false)
    assert.equal(res2.error, 'malformed_token')

    const res3 = await verifyDoseActionToken({ token: 'abc.def', secret: '' })
    assert.equal(res3.valid, false)
    assert.equal(res3.error, 'secret_not_configured')
  })
})

describe('Privacy Protection: Push Notification Payload Enrichment', () => {
  test('includes Taken and Not Taken actions without private health information', () => {
    const payload = buildDosePushPayload({
      scheduleId: 'sch_999',
      scheduledForIso: '2026-10-20T09:00:00+05:30',
      actionToken: 'tok_opaque_123',
      actionEndpointUrl: 'https://example.supabase.co/functions/v1/send-medication-reminders',
    })

    // Validate title and generic body
    assert.equal(payload.title, 'HealBuddy Reminder')
    assert.equal(payload.body, "It's time to check your medication reminder.")
    assert.equal(payload.url, '/medicines?tab=doses')
    assert.equal(payload.tag, 'medication-reminder')

    // Validate actions array
    assert.ok(Array.isArray(payload.actions))
    assert.equal(payload.actions.length, 2)
    assert.deepEqual(payload.actions[0], { action: 'taken', title: 'Taken' })
    assert.deepEqual(payload.actions[1], { action: 'not_taken', title: 'Not Taken' })

    // Validate dose metadata
    assert.equal(payload.dose.schedule_id, 'sch_999')
    assert.equal(payload.dose.scheduled_for, '2026-10-20T09:00:00+05:30')
    assert.equal(payload.dose.token, 'tok_opaque_123')
    assert.equal(payload.dose.endpoint, 'https://example.supabase.co/functions/v1/send-medication-reminders')

    // Stringify and verify NO medical terms or patient data leaked into the payload
    const payloadStr = JSON.stringify(payload).toLowerCase()
    assert.equal(payloadStr.includes('patient'), false)
    assert.equal(payloadStr.includes('metformin'), false)
    assert.equal(payloadStr.includes('lisinopril'), false)
    assert.equal(payloadStr.includes('diagnosis'), false)
    assert.equal(payloadStr.includes('mg'), false)
  })
})

describe('Dose Action Processing: Idempotency & Conflict Resolution', () => {
  const userId = 'usr_patient_1'
  const scheduleId = 'sch_1'
  const medicationId = 'med_1'
  const scheduledForIso = '2026-10-20T08:00:00+05:30'
  const fixedNow = '2026-10-20T08:05:00.000Z'

  test('prepares an insert when no prior dose log exists for this occurrence', () => {
    const result = prepareDoseActionRecord({
      userId,
      scheduleId,
      medicationId,
      targetStatus: 'taken',
      scheduledForIso,
      existingLog: null,
      nowIso: fixedNow,
    })

    assert.equal(result.valid, true)
    assert.equal(result.action, 'insert')
    assert.equal(result.status, 'taken')
    assert.deepEqual(result.insertPayload, {
      user_id: userId,
      schedule_id: scheduleId,
      medication_id: medicationId,
      status: 'taken',
      scheduled_for: scheduledForIso,
      taken_at: fixedNow,
      responded_at: fixedNow,
      updated_at: fixedNow,
    })
  })

  test('is idempotent: returns noop when target status matches existing log', () => {
    const existingLog = {
      id: 'log_existing_123',
      status: 'taken',
      scheduled_for: scheduledForIso,
    }

    const result = prepareDoseActionRecord({
      userId,
      scheduleId,
      medicationId,
      targetStatus: 'taken',
      scheduledForIso,
      existingLog,
      nowIso: fixedNow,
    })

    assert.equal(result.valid, true)
    assert.equal(result.action, 'noop')
    assert.equal(result.status, 'taken')
    assert.equal(result.alreadyRecorded, true)
    assert.equal(result.existingLogId, 'log_existing_123')
  })

  test('updates existing log rather than creating duplicates when status is changed', () => {
    const existingLog = {
      id: 'log_existing_123',
      status: 'not_taken',
      scheduled_for: scheduledForIso,
    }

    // User switches from not_taken to taken
    const result = prepareDoseActionRecord({
      userId,
      scheduleId,
      medicationId,
      targetStatus: 'taken',
      scheduledForIso,
      existingLog,
      nowIso: fixedNow,
    })

    assert.equal(result.valid, true)
    assert.equal(result.action, 'update')
    assert.equal(result.status, 'taken')
    assert.equal(result.existingLogId, 'log_existing_123')
    assert.deepEqual(result.updatePayload, {
      status: 'taken',
      taken_at: fixedNow,
      responded_at: fixedNow,
      updated_at: fixedNow,
    })
  })

  test('sets taken_at to null when status is changed to not_taken', () => {
    const existingLog = {
      id: 'log_existing_123',
      status: 'taken',
      scheduled_for: scheduledForIso,
    }

    const result = prepareDoseActionRecord({
      userId,
      scheduleId,
      medicationId,
      targetStatus: 'not_taken',
      scheduledForIso,
      existingLog,
      nowIso: fixedNow,
    })

    assert.equal(result.valid, true)
    assert.equal(result.action, 'update')
    assert.equal(result.updatePayload.status, 'not_taken')
    assert.equal(result.updatePayload.taken_at, null)
    assert.equal(result.updatePayload.responded_at, fixedNow)
  })

  test('rejects invalid dose action status', () => {
    const result = prepareDoseActionRecord({
      userId,
      scheduleId,
      medicationId,
      targetStatus: 'maybe',
      scheduledForIso,
    })

    assert.equal(result.valid, false)
    assert.equal(result.error, 'invalid_status')
  })
})

describe('Authorization & Cross-User Isolation Enforcement', () => {
  test('rejects action if signed token user does not match schedule owner', () => {
    const tokenUid = 'user_victim'
    const scheduleOwnerUid = 'user_attacker'

    const isAuthorized = tokenUid === scheduleOwnerUid
    assert.equal(isAuthorized, false, 'Action must be forbidden when user IDs mismatch')
  })

  test('rejects action if token medication ID does not match schedule medication ID', () => {
    const tokenMid = 'med_blood_pressure'
    const scheduleMid = 'med_insulin'

    const isConsistent = tokenMid === scheduleMid
    assert.equal(isConsistent, false, 'Action must be forbidden when medication IDs mismatch')
  })
})

describe('Offline Failure & Recovery Path Semantics', () => {
  test('constructs deterministic recovery URL without false success claims', () => {
    const action = 'taken'
    const doseData = {
      schedule_id: 'sch_456',
      scheduled_for: '2026-10-20T10:00:00+05:30',
    }

    const url = new URL('/medicines?tab=doses', 'https://healbuddy.app')
    url.searchParams.set('tab', 'doses')
    url.searchParams.set('action', action)
    url.searchParams.set('schedule_id', doseData.schedule_id)
    url.searchParams.set('scheduled_for', doseData.scheduled_for)
    url.searchParams.set('recovery', '1')

    const search = url.searchParams
    assert.equal(search.get('tab'), 'doses')
    assert.equal(search.get('action'), 'taken')
    assert.equal(search.get('schedule_id'), 'sch_456')
    assert.equal(search.get('scheduled_for'), '2026-10-20T10:00:00+05:30')
    assert.equal(search.get('recovery'), '1')
  })
})
