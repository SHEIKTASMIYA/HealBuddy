import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  timingSafeEqual,
  verifyCronSecret,
  isScheduleEligibleOnDate,
  isScheduleDueAtTime,
  evaluateScheduleDueNow,
  isDeadEndpointStatusCode,
  getNextDispatchStatusOnFailure,
  processDispatchBatch,
  buildGenericPushPayload,
  sanitizeError,
  MAX_DISPATCH_ATTEMPTS,
} from '../src/lib/pushDispatcherLogic.js'

describe('Server-to-Server Authentication (CRON_SECRET) & Constant-Time Verification', () => {
  const SERVER_SECRET = 'super-secure-cron-secret-12345'

  test('timingSafeEqual operates in constant time across supported runtimes without Web Crypto dependency', () => {
    assert.equal(timingSafeEqual('exact-match-token', 'exact-match-token'), true)
    assert.equal(timingSafeEqual('exact-match-token', 'exact-match-tokex'), false)
    assert.equal(timingSafeEqual('exact-match-token', 'short'), false)
    assert.equal(timingSafeEqual('short', 'exact-match-token'), false)
    assert.equal(timingSafeEqual(null, 'token'), false)
    assert.equal(timingSafeEqual('token', undefined), false)
    assert.equal(timingSafeEqual(123, 123), false)
  })

  test('rejects request when expected server secret is not configured or empty', () => {
    const res1 = verifyCronSecret('some-secret', undefined)
    assert.equal(res1.valid, false)
    assert.equal(res1.error, 'cron_secret_not_configured')

    const res2 = verifyCronSecret('some-secret', '')
    assert.equal(res2.valid, false)
    assert.equal(res2.error, 'cron_secret_not_configured')
  })

  test('rejects request when X-Cron-Secret header is missing or empty', () => {
    const res1 = verifyCronSecret(null, SERVER_SECRET)
    assert.equal(res1.valid, false)
    assert.equal(res1.error, 'missing_cron_secret')

    const res2 = verifyCronSecret('', SERVER_SECRET)
    assert.equal(res2.valid, false)
    assert.equal(res2.error, 'missing_cron_secret')
  })

  test('rejects request when provided secret is wrong or has mismatched length', () => {
    const wrongRes = verifyCronSecret('wrong-secret', SERVER_SECRET)
    assert.equal(wrongRes.valid, false)
    assert.equal(wrongRes.error, 'invalid_cron_secret')

    const wrongLengthRes = verifyCronSecret('super-secure-cron-secret-1234', SERVER_SECRET)
    assert.equal(wrongLengthRes.valid, false)
    assert.equal(wrongLengthRes.error, 'invalid_cron_secret')
  })

  test('authenticates successfully when matching secret is provided in X-Cron-Secret or Bearer format', () => {
    const directRes = verifyCronSecret(SERVER_SECRET, SERVER_SECRET)
    assert.equal(directRes.valid, true)

    const bearerRes = verifyCronSecret(`Bearer ${SERVER_SECRET}`, SERVER_SECRET)
    assert.equal(bearerRes.valid, true)
  })
})

describe('Schedule Eligibility & Ownership Verification', () => {
  const validUser = 'user-111'
  const otherUser = 'user-999'

  const baseMed = {
    id: 'med-001',
    user_id: validUser,
    name: 'Metformin',
    is_current: true,
    start_date: '2026-01-01',
    end_date: null,
  }

  const baseSchedule = {
    id: 'sched-001',
    user_id: validUser,
    medication_id: 'med-001',
    reminder_time: '08:00:00',
    days_of_week: [1, 2, 3, 4, 5], // Mon-Fri
    timezone: 'Asia/Kolkata',
    enabled: true,
  }

  test('rejects schedule when disabled', () => {
    const disabledSchedule = { ...baseSchedule, enabled: false }
    assert.equal(isScheduleEligibleOnDate(disabledSchedule, baseMed, '2026-10-09', 5), false)
  })

  test('rejects schedule when medication is stopped (is_current: false)', () => {
    const stoppedMed = { ...baseMed, is_current: false }
    assert.equal(isScheduleEligibleOnDate(baseSchedule, stoppedMed, '2026-10-09', 5), false)
  })

  test('rejects schedule when user ownership is mismatched (cross-user spoofing prevention)', () => {
    const spoofedSchedule = { ...baseSchedule, user_id: otherUser }
    assert.equal(isScheduleEligibleOnDate(spoofedSchedule, baseMed, '2026-10-09', 5), false)

    const spoofedMed = { ...baseMed, user_id: otherUser }
    assert.equal(isScheduleEligibleOnDate(baseSchedule, spoofedMed, '2026-10-09', 5), false)
  })

  test('rejects schedule when medication_id does not match medication', () => {
    const mismatchedSchedule = { ...baseSchedule, medication_id: 'med-other' }
    assert.equal(isScheduleEligibleOnDate(mismatchedSchedule, baseMed, '2026-10-09', 5), false)
  })

  test('respects medication start_date and end_date bounds', () => {
    const futureMed = { ...baseMed, start_date: '2026-11-01' }
    assert.equal(isScheduleEligibleOnDate(baseSchedule, futureMed, '2026-10-09', 5), false)

    const pastMed = { ...baseMed, end_date: '2026-10-01' }
    assert.equal(isScheduleEligibleOnDate(baseSchedule, pastMed, '2026-10-09', 5), false)

    const activeMed = { ...baseMed, start_date: '2026-10-01', end_date: '2026-10-15' }
    assert.equal(isScheduleEligibleOnDate(baseSchedule, activeMed, '2026-10-09', 5), true)
  })

  test('respects selected days of the week', () => {
    // 0 = Sun, 5 = Fri, 6 = Sat
    assert.equal(isScheduleEligibleOnDate(baseSchedule, baseMed, '2026-10-09', 5), true) // Friday
    assert.equal(isScheduleEligibleOnDate(baseSchedule, baseMed, '2026-10-10', 6), false) // Saturday
    assert.equal(isScheduleEligibleOnDate(baseSchedule, baseMed, '2026-10-11', 0), false) // Sunday
  })
})

describe('Timezone Wall-Clock Matching & Idempotent Occurrence Calculation', () => {
  const schedule = {
    id: 'sched-100',
    user_id: 'user-1',
    medication_id: 'med-1',
    reminder_time: '08:00:00',
    days_of_week: [0, 1, 2, 3, 4, 5, 6],
    timezone: 'Asia/Kolkata',
    enabled: true,
  }

  const med = {
    id: 'med-1',
    user_id: 'user-1',
    name: 'Atorvastatin',
    is_current: true,
    start_date: '2026-01-01',
    end_date: null,
  }

  test('matches when current wall-clock time in schedule timezone matches reminder_time', () => {
    // 08:00 IST is 02:30 UTC
    const refDate = new Date('2026-10-09T02:30:00.000Z')
    const result = evaluateScheduleDueNow(schedule, med, refDate)

    assert.equal(result.isDue, true)
    assert.equal(result.localTimeHm, '08:00')
    assert.equal(result.localDate, '2026-10-09')
    assert.equal(result.scheduledForIso, '2026-10-09T08:00:00+05:30')
    assert.equal(new Date(result.scheduledForIso).toISOString(), '2026-10-09T02:30:00.000Z')
  })

  test('does not trigger when wall-clock time does not match reminder_time', () => {
    // 08:05 IST is 02:35 UTC
    const refDate = new Date('2026-10-09T02:35:00.000Z')
    const result = evaluateScheduleDueNow(schedule, med, refDate)
    assert.equal(result.isDue, false)
  })

  test('evaluates independently across timezones without cross-timezone contamination', () => {
    const nySchedule = {
      ...schedule,
      timezone: 'America/New_York',
      reminder_time: '08:00:00',
    }

    // At 02:30 UTC, it is 08:00 in Kolkata (+5:30) but 22:30 previous day in New York (EDT, UTC-4)
    const refDate = new Date('2026-10-09T02:30:00.000Z')

    const istResult = evaluateScheduleDueNow(schedule, med, refDate)
    const nyResult = evaluateScheduleDueNow(nySchedule, med, refDate)

    assert.equal(istResult.isDue, true)
    assert.equal(nyResult.isDue, false) // 22:30 in NY, not 08:00!
  })

  test('produces idempotent scheduled_for ISO for identical occurrences to satisfy unique constraint', () => {
    const run1 = evaluateScheduleDueNow(schedule, med, new Date('2026-10-09T02:30:00.000Z'))
    const run2 = evaluateScheduleDueNow(schedule, med, new Date('2026-10-09T02:30:15.000Z'))

    assert.equal(run1.scheduledForIso, run2.scheduledForIso)
  })
})

describe('Failure Handling, Bounded Retries & Tight-Loop Prevention', () => {
  test('identifies HTTP 404 and HTTP 410 as dead push endpoints', () => {
    assert.equal(isDeadEndpointStatusCode(404), true)
    assert.equal(isDeadEndpointStatusCode(410), true)
    assert.equal(isDeadEndpointStatusCode(200), false)
    assert.equal(isDeadEndpointStatusCode(201), false)
    assert.equal(isDeadEndpointStatusCode(429), false)
    assert.equal(isDeadEndpointStatusCode(500), false)
  })

  test('dead endpoint transitions immediately to failed with sanitized endpoint_unregistered code', () => {
    const next = getNextDispatchStatusOnFailure(1, MAX_DISPATCH_ATTEMPTS, true)
    assert.equal(next.status, 'failed')
    assert.equal(next.lastError, 'endpoint_unregistered')
    assert.equal(next.retryable, false)
  })

  test('temporary push failure keeps status as processing to enforce recovery backoff and avoid tight loops', () => {
    const nextAttempt1 = getNextDispatchStatusOnFailure(1, 3, false)
    assert.equal(nextAttempt1.status, 'processing')
    assert.equal(nextAttempt1.lastError, 'push_service_temporary_error')
    assert.equal(nextAttempt1.retryable, true)

    const nextAttempt2 = getNextDispatchStatusOnFailure(2, 3, false)
    assert.equal(nextAttempt2.status, 'processing')
    assert.equal(nextAttempt2.lastError, 'push_service_temporary_error')
    assert.equal(nextAttempt2.retryable, true)
  })

  test('exceeding max attempts permanently transitions dispatch to failed', () => {
    const nextMax = getNextDispatchStatusOnFailure(3, 3, false)
    assert.equal(nextMax.status, 'failed')
    assert.equal(nextMax.lastError, 'max_attempts_exceeded')
    assert.equal(nextMax.retryable, false)
  })

  test('sanitizeError scrubs raw stack traces and private endpoints', () => {
    const err410 = { statusCode: 410, message: 'Subscription expired at https://fcm.googleapis.com/...' }
    assert.equal(sanitizeError(err410), 'endpoint_unregistered')

    const err500 = { statusCode: 502, message: 'Bad Gateway from push server' }
    assert.equal(sanitizeError(err500), 'push_service_temporary_error')
  })
})

describe('Per-Dispatch Error Isolation in Batch Processing', () => {
  test('a database/query failure for one dispatch does not abort the rest of the batch', async () => {
    const dispatches = [
      { id: 'disp-001', user_id: 'user-1' },
      { id: 'disp-002', user_id: 'user-2' }, // will simulate failure
      { id: 'disp-003', user_id: 'user-3' },
    ]

    const processedOrder = []

    const results = await processDispatchBatch(dispatches, async (dispatch) => {
      processedOrder.push(dispatch.id)
      if (dispatch.id === 'disp-002') {
        throw new Error('Database connection timeout on query for disp-002')
      }
      return { status: 'sent' }
    })

    // All three dispatches must have been attempted
    assert.deepEqual(processedOrder, ['disp-001', 'disp-002', 'disp-003'])
    assert.equal(results.length, 3)

    // Dispatch 1 succeeded
    assert.equal(results[0].id, 'disp-001')
    assert.equal(results[0].success, true)
    assert.equal(results[0].outcome.status, 'sent')

    // Dispatch 2 failed safely without crashing the batch
    assert.equal(results[1].id, 'disp-002')
    assert.equal(results[1].success, false)
    assert.equal(results[1].error, 'push_dispatch_error')

    // Dispatch 3 succeeded
    assert.equal(results[2].id, 'disp-003')
    assert.equal(results[2].success, true)
    assert.equal(results[2].outcome.status, 'sent')
  })
})

describe('Medical Privacy Mandate & Non-Diagnostic Content', () => {
  test('buildGenericPushPayload never contains sensitive medical details or medicine names', () => {
    const payload = buildGenericPushPayload()

    assert.equal(payload.title, 'HealBuddy Reminder')
    assert.equal(payload.body, "It's time to check your medication reminder.")
    assert.equal(payload.url, '/medicines?tab=doses')

    // Notification text visible to user on device lockscreen / notification center
    const notificationText = `${payload.title} ${payload.body}`.toLowerCase()

    // Ensure strictly generic content: never includes medicine names, doses, symptoms, or diagnoses
    const prohibitedWords = ['mg', 'dose', 'metformin', 'lisinopril', 'diabetes', 'hypertension', 'prescription', 'pill']
    for (const word of prohibitedWords) {
      assert.equal(
        notificationText.includes(word),
        false,
        `Notification text must never contain private medical word: "${word}"`
      )
    }
  })
})
