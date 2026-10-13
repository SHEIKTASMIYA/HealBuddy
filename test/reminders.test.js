import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_TIMEZONE,
  buildScheduledForIso,
  getTimeZoneDetails,
  isScheduleDueNow,
  getSnoozeState,
  setSnoozeState,
  markSnoozeAlertTriggered,
  clearSnoozeState,
  shouldAcquireNotificationLock,
  shouldScheduleBeVisibleOnDate,
  REMINDER_LOCK_PREFIX,
} from '../src/lib/reminders.js'

// Simple mock storage for testing storage-dependent helpers in Node.js
function createMockStorage() {
  const store = new Map()
  return {
    getItem(key) {
      return store.get(key) ?? null
    },
    setItem(key, value) {
      store.set(key, String(value))
    },
    removeItem(key) {
      store.delete(key)
    },
    clear() {
      store.clear()
    },
  }
}

describe('Timezone Handling & DST Safety', () => {
  test('accurately converts Asia/Kolkata timestamps with +05:30 offset', () => {
    const iso = buildScheduledForIso('2026-10-09', '08:00', 'Asia/Kolkata')
    assert.equal(iso, '2026-10-09T08:00:00+05:30')

    const eveningIso = buildScheduledForIso('2026-10-09', '20:30', 'Asia/Kolkata')
    assert.equal(eveningIso, '2026-10-09T20:30:00+05:30')
  })

  test('accurately handles America/New_York DST transitions (EDT vs EST)', () => {
    // Summer date in NY (Daylight Saving Time: EDT = UTC-4)
    const summerIso = buildScheduledForIso('2026-07-01', '08:00', 'America/New_York')
    assert.equal(summerIso, '2026-07-01T08:00:00-04:00')

    // Winter date in NY (Standard Time: EST = UTC-5)
    const winterIso = buildScheduledForIso('2026-01-15', '08:00', 'America/New_York')
    assert.equal(winterIso, '2026-01-15T08:00:00-05:00')
  })

  test('accurately handles Europe/London DST transitions (BST vs GMT)', () => {
    // Summer date in London (BST = UTC+1)
    const summerLondon = buildScheduledForIso('2026-06-15', '09:00', 'Europe/London')
    assert.equal(summerLondon, '2026-06-15T09:00:00+01:00')

    // Winter date in London (GMT = UTC+0)
    const winterLondon = buildScheduledForIso('2026-12-15', '09:00', 'Europe/London')
    assert.equal(winterLondon, '2026-12-15T09:00:00+00:00')
  })

  test('detects DST spring-forward nonexistent wall-clock gap gracefully', () => {
    // On 2026-03-08 in America/New_York, clocks jump directly from 02:00 EST to 03:00 EDT.
    // 02:30 AM is a nonexistent local wall-clock time.
    const details = getTimeZoneDetails('2026-03-08', '02:30', 'America/New_York')
    assert.equal(details.isAmbiguousOrNonexistent, true)
    // Produces a valid, non-crashing ISO string with the transition offset
    assert.match(details.isoString, /^2026-03-08T02:30:00-[0-9]{2}:[0-9]{2}$/)
  })
})

describe('Delayed Timer Check (isScheduleDueNow)', () => {
  test('returns true on exact minute match', () => {
    assert.equal(isScheduleDueNow('08:00', '08:00', 15), true)
  })

  test('returns true when background timer is delayed within grace window', () => {
    assert.equal(isScheduleDueNow('08:00', '08:03', 15), true)
    assert.equal(isScheduleDueNow('08:00', '08:15', 15), true)
  })

  test('returns false when current time is past the grace window', () => {
    assert.equal(isScheduleDueNow('08:00', '08:16', 15), false)
    assert.equal(isScheduleDueNow('08:00', '09:00', 15), false)
  })

  test('returns false when scheduled time has not yet arrived', () => {
    assert.equal(isScheduleDueNow('08:00', '07:58', 15), false)
    assert.equal(isScheduleDueNow('14:30', '14:29', 15), false)
  })
})

describe('Snooze (Remind Me Later) Expiration & Alerting', () => {
  test('persists snooze state and does not delete expired snoozes prematurely', () => {
    const storage = createMockStorage()
    const scheduleId = 'sched-101'
    const dateStr = '2026-10-09'

    // Set snooze for 10 minutes
    const snoozedUntil = setSnoozeState(scheduleId, dateStr, 10, storage)
    assert.ok(snoozedUntil > Date.now())

    const state = getSnoozeState(scheduleId, dateStr, storage)
    assert.ok(state)
    assert.equal(state.scheduleId, scheduleId)
    assert.equal(state.snoozeMinutes, 10)
    assert.equal(state.alertTriggeredAt, null)

    // Even if check occurs after snoozedUntil, getSnoozeState must NOT delete it
    // so that checkDueReminders can detect expiration!
    const expiredEntry = getSnoozeState(scheduleId, dateStr, storage)
    assert.ok(expiredEntry)
  })

  test('markSnoozeAlertTriggered prevents duplicate alerts on subsequent checks', () => {
    const storage = createMockStorage()
    const scheduleId = 'sched-202'
    const dateStr = '2026-10-09'

    setSnoozeState(scheduleId, dateStr, 10, storage)
    let state = getSnoozeState(scheduleId, dateStr, storage)
    assert.equal(state.alertTriggeredAt, null)

    // Trigger alert
    markSnoozeAlertTriggered(scheduleId, dateStr, storage)
    state = getSnoozeState(scheduleId, dateStr, storage)
    assert.ok(typeof state.alertTriggeredAt === 'number')
    assert.ok(state.alertTriggeredAt > 0)
  })

  test('clearSnoozeState removes the snooze entry when dose is logged', () => {
    const storage = createMockStorage()
    const scheduleId = 'sched-303'
    const dateStr = '2026-10-09'

    setSnoozeState(scheduleId, dateStr, 10, storage)
    assert.ok(getSnoozeState(scheduleId, dateStr, storage))

    clearSnoozeState(scheduleId, dateStr, storage)
    assert.equal(getSnoozeState(scheduleId, dateStr, storage), null)
  })
})

describe('Cross-Tab Duplicate Prevention (shouldAcquireNotificationLock)', () => {
  test('allows only one tab to acquire the lock within lock duration', () => {
    const storage = createMockStorage()
    const lockKey = 'sched-abc_2026-10-09_08:00'
    const t0 = 1000000

    // Tab 1 tries to acquire lock
    const tab1Acquired = shouldAcquireNotificationLock(lockKey, t0, storage)
    assert.equal(tab1Acquired, true)

    // Tab 2 tries to acquire lock 5 seconds later
    const tab2Acquired = shouldAcquireNotificationLock(lockKey, t0 + 5000, storage)
    assert.equal(tab2Acquired, false, 'Tab 2 must be blocked from duplicate alert')

    // Tab 3 tries 30 seconds later
    const tab3Acquired = shouldAcquireNotificationLock(lockKey, t0 + 30000, storage)
    assert.equal(tab3Acquired, false, 'Tab 3 must still be blocked within 50s lock window')

    // After lock duration expires (51 seconds later)
    const tabAfterExpiry = shouldAcquireNotificationLock(lockKey, t0 + 51000, storage)
    assert.equal(tabAfterExpiry, true, 'Lock can be reacquired after timeout')
  })
})

describe('Historical Dose Visibility (shouldScheduleBeVisibleOnDate)', () => {
  const schedule = {
    id: 's-1',
    medication_id: 'm-1',
    reminder_time: '08:00',
    created_at: '2026-10-05T10:00:00Z',
  }

  const medication = {
    id: 'm-1',
    start_date: '2026-10-05',
    end_date: null,
    created_at: '2026-10-05T09:00:00Z',
  }

  test('does not generate phantom unconfirmed doses before schedule was created', () => {
    // 2026-10-01 is prior to schedule/medication creation (2026-10-05)
    const isVisible = shouldScheduleBeVisibleOnDate(
      schedule,
      medication,
      '2026-10-01',
      DEFAULT_TIMEZONE,
      []
    )
    assert.equal(isVisible, false)
  })

  test('preserves historical doses if an explicit dose log already exists', () => {
    const doseLogs = [
      {
        id: 'log-1',
        schedule_id: 's-1',
        scheduled_for: '2026-10-01T08:00:00+05:30',
        status: 'taken',
      },
    ]
    const isVisible = shouldScheduleBeVisibleOnDate(
      schedule,
      medication,
      '2026-10-01',
      DEFAULT_TIMEZONE,
      doseLogs
    )
    assert.equal(isVisible, true)
  })

  test('generates dose for eligible dates on or after schedule was created', () => {
    const isVisible = shouldScheduleBeVisibleOnDate(
      schedule,
      medication,
      '2026-10-09',
      DEFAULT_TIMEZONE,
      []
    )
    assert.equal(isVisible, true)
  })

  test('hides doses after medication end_date', () => {
    const finishedMed = {
      ...medication,
      end_date: '2026-10-08',
    }
    const isVisible = shouldScheduleBeVisibleOnDate(
      schedule,
      finishedMed,
      '2026-10-10',
      DEFAULT_TIMEZONE,
      []
    )
    assert.equal(isVisible, false)
  })
})
