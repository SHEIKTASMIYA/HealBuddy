// Medication Reminders & Dose Tracking Helper Utilities

export const DEFAULT_TIMEZONE = 'Asia/Kolkata'

export const COMMON_TIMEZONES = [
  { value: 'Asia/Kolkata', label: 'India Standard Time (IST - Asia/Kolkata, UTC+5:30)' },
  { value: 'Asia/Dubai', label: 'Gulf Standard Time (GST - Asia/Dubai, UTC+4:00)' },
  { value: 'Asia/Singapore', label: 'Singapore Time (SGT - Asia/Singapore, UTC+8:00)' },
  { value: 'Asia/Tokyo', label: 'Japan Standard Time (JST - Asia/Tokyo, UTC+9:00)' },
  { value: 'Europe/London', label: 'London Time (GMT/BST - Europe/London)' },
  { value: 'Europe/Paris', label: 'Central European Time (CET - Europe/Paris)' },
  { value: 'America/New_York', label: 'Eastern Time (ET - America/New_York)' },
  { value: 'America/Chicago', label: 'Central Time (CT - America/Chicago)' },
  { value: 'America/Denver', label: 'Mountain Time (MT - America/Denver)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (PT - America/Los_Angeles)' },
  { value: 'UTC', label: 'Coordinated Universal Time (UTC)' },
]

export const DAYS_OF_WEEK = [
  { id: 0, short: 'Sun', name: 'Sunday' },
  { id: 1, short: 'Mon', name: 'Monday' },
  { id: 2, short: 'Tue', name: 'Tuesday' },
  { id: 3, short: 'Wed', name: 'Wednesday' },
  { id: 4, short: 'Thu', name: 'Thursday' },
  { id: 5, short: 'Fri', name: 'Friday' },
  { id: 6, short: 'Sat', name: 'Saturday' },
]

/**
 * Returns current or given date formatted as 'YYYY-MM-DD' in the target timezone
 */
export function getLocalDateString(date = new Date(), timeZone = DEFAULT_TIMEZONE) {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || DEFAULT_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    return formatter.format(date instanceof Date ? date : new Date(date))
  } catch {
    const d = date instanceof Date ? date : new Date(date)
    return d.toISOString().split('T')[0]
  }
}

/**
 * Returns current time formatted as 'HH:MM' (24-hour) in the target timezone
 */
export function getLocalTimeString(date = new Date(), timeZone = DEFAULT_TIMEZONE) {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: timeZone || DEFAULT_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    return formatter.format(date instanceof Date ? date : new Date(date))
  } catch {
    const d = date instanceof Date ? date : new Date(date)
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  }
}

/**
 * Returns integer day of the week (0 = Sunday, 1 = Monday ... 6 = Saturday)
 * for a specific 'YYYY-MM-DD' date in the specified timezone
 */
export function getDayOfWeekForDate(dateString, timeZone = DEFAULT_TIMEZONE) {
  if (!dateString) return 0
  try {
    const [year, month, day] = dateString.split('-').map(Number)
    // Use noon UTC to avoid date edge shift
    const utcDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0))
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || DEFAULT_TIMEZONE,
      weekday: 'short',
    })
    const weekday = formatter.format(utcDate)
    const map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
    return map[weekday] ?? 0
  } catch {
    return new Date(dateString).getDay()
  }
}

/**
 * Formats 'HH:MM:SS' or 'HH:MM' into friendly 12-hour string (e.g. '8:30 AM')
 */
export function formatTime12Hour(timeStr) {
  if (!timeStr) return '—'
  const parts = timeStr.split(':')
  const hours = parseInt(parts[0], 10)
  const minutes = parseInt(parts[1] || '0', 10)
  if (isNaN(hours) || isNaN(minutes)) return timeStr

  const period = hours >= 12 ? 'PM' : 'AM'
  const displayHours = hours % 12 || 12
  const displayMinutes = String(minutes).padStart(2, '0')
  return `${displayHours}:${displayMinutes} ${period}`
}

/**
 * Formats 'YYYY-MM-DD' into a human-friendly label (e.g. 'Friday, 9 Oct 2026')
 */
export function formatDateHuman(dateString) {
  if (!dateString) return '—'
  try {
    const [year, month, day] = dateString.split('-').map(Number)
    const d = new Date(year, month - 1, day)
    return d.toLocaleDateString(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return dateString
  }
}

/**
 * Formats array of integer days into friendly text (e.g. 'Every day', 'Weekdays', 'Mon, Wed, Fri')
 */
export function formatDaysOfWeek(days = []) {
  if (!Array.isArray(days) || days.length === 0) return 'No days selected'
  if (days.length === 7) return 'Every day'

  const sorted = [...days].sort((a, b) => a - b)
  const isWeekdays = sorted.length === 5 && [1, 2, 3, 4, 5].every((d) => sorted.includes(d))
  if (isWeekdays) return 'Weekdays (Mon–Fri)'

  const isWeekends = sorted.length === 2 && [0, 6].every((d) => sorted.includes(d))
  if (isWeekends) return 'Weekends (Sat–Sun)'

  return sorted.map((id) => DAYS_OF_WEEK.find((d) => d.id === id)?.short || id).join(', ')
}

/**
 * Checks if a scheduled time has already passed for a given date in the target timezone
 */
export function isDoseTimePast(timeStr, dateString, timeZone = DEFAULT_TIMEZONE) {
  if (!timeStr || !dateString) return false
  const todayStr = getLocalDateString(new Date(), timeZone)
  if (dateString < todayStr) return true
  if (dateString > todayStr) return false

  const currentTimeStr = getLocalTimeString(new Date(), timeZone)
  // Compare HH:MM
  const timeOnly = timeStr.slice(0, 5)
  return timeOnly <= currentTimeStr
}

/**
 * Checks if a scheduled reminder time is due now, allowing a grace window (in minutes)
 * to handle delayed timers in backgrounded browser tabs.
 */
export function isScheduleDueNow(reminderTimeStr, localTimeStr, graceMinutes = 15) {
  if (!reminderTimeStr || !localTimeStr) return false
  const [schedH, schedM] = reminderTimeStr.slice(0, 5).split(':').map(Number)
  const [currH, currM] = localTimeStr.slice(0, 5).split(':').map(Number)
  if (isNaN(schedH) || isNaN(schedM) || isNaN(currH) || isNaN(currM)) return false
  const schedMins = schedH * 60 + schedM
  const currMins = currH * 60 + currM
  const diff = currMins - schedMins
  return diff >= 0 && diff <= graceMinutes
}

/**
 * Accurately calculates the exact UTC offset string (+HH:MM or -HH:MM) and ISO timestamp
 * for a specific local date and wall-clock time in any IANA time zone, without depending
 * on the browser's local time zone. Also detects and handles DST gaps or ambiguities.
 */
export function getTimeZoneDetails(dateString, timeStr, timeZone = DEFAULT_TIMEZONE) {
  const cleanTime = (timeStr || '08:00').slice(0, 5)
  const [year, month, day] = dateString.split('-').map(Number)
  const [hour, minute] = cleanTime.split(':').map(Number)
  const tz = timeZone || DEFAULT_TIMEZONE

  // Target wall-clock milliseconds from UTC epoch for this date/time tuple
  const targetLocalMs = Date.UTC(year, month - 1, day, hour, minute, 0)

  function getRenderedLocalMs(utcMs) {
    const d = new Date(utcMs)
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hour12: false,
    }).formatToParts(d)
    const get = (type) => Number(parts.find((p) => p.type === type)?.value || 0)
    let h = get('hour')
    if (h === 24) h = 0
    return Date.UTC(get('year'), get('month') - 1, get('day'), h, get('minute'), get('second'))
  }

  let utcGuess = targetLocalMs
  let rendered = getRenderedLocalMs(utcGuess)
  let offsetMs = rendered - utcGuess
  let trueUtcMs = targetLocalMs - offsetMs

  let renderedTrue = getRenderedLocalMs(trueUtcMs)
  const isAmbiguousOrNonexistent = renderedTrue !== targetLocalMs

  // If local time does not exist (e.g. DST spring-forward gap),
  // recompute offset based on the adjusted valid transition time
  if (isAmbiguousOrNonexistent) {
    offsetMs = renderedTrue - trueUtcMs
    trueUtcMs = targetLocalMs - offsetMs
  }

  const offsetMinutes = Math.round(offsetMs / 60000)
  const sign = offsetMinutes >= 0 ? '+' : '-'
  const absMins = Math.abs(offsetMinutes)
  const offH = String(Math.floor(absMins / 60)).padStart(2, '0')
  const offM = String(absMins % 60).padStart(2, '0')
  const offsetString = `${sign}${offH}:${offM}`

  return {
    offsetString,
    isAmbiguousOrNonexistent,
    trueUtcMs,
    isoString: `${dateString}T${cleanTime}:00${offsetString}`,
  }
}

/**
 * Builds an ISO timestamp representation for a schedule on a specific date in the timezone.
 * Handles DST transitions safely without relying on browser host timezone parsing.
 */
export function buildScheduledForIso(dateString, timeStr, timeZone = DEFAULT_TIMEZONE) {
  try {
    const details = getTimeZoneDetails(dateString, timeStr, timeZone)
    return details.isoString
  } catch {
    const cleanTime = (timeStr || '08:00').slice(0, 5)
    return `${dateString}T${cleanTime}:00+05:30`
  }
}

// ─── Snooze (Remind Me Later) Management ─────────────────────────────────────
export const SNOOZE_STORAGE_KEY = 'healbuddy_snoozed_reminders_v1'

export function getSafeStorage(storageOverride) {
  if (storageOverride) return storageOverride
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
  return null
}

/**
 * Retrieves snooze entry for a schedule and date.
 * Does NOT delete expired entries so the timer can detect expiration and trigger the alert.
 */
export function getSnoozeState(scheduleId, dateString, storageOverride = null) {
  try {
    const storage = getSafeStorage(storageOverride)
    if (!storage) return null
    const raw = storage.getItem(SNOOZE_STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw)
    const key = `${scheduleId}_${dateString}`
    const entry = data[key]
    return entry || null
  } catch {
    return null
  }
}

/**
 * Sets snooze state in local storage.
 * Resets alertTriggeredAt to ensure the new snooze expiration will alert once reached.
 */
export function setSnoozeState(scheduleId, dateString, minutes = 10, storageOverride = null) {
  try {
    const storage = getSafeStorage(storageOverride)
    const raw = storage?.getItem(SNOOZE_STORAGE_KEY)
    const data = raw ? JSON.parse(raw) : {}
    const key = `${scheduleId}_${dateString}`
    const snoozedUntil = Date.now() + minutes * 60 * 1000
    data[key] = {
      scheduleId,
      dateString,
      snoozedUntil,
      snoozeMinutes: minutes,
      alertTriggeredAt: null,
    }
    if (storage) {
      storage.setItem(SNOOZE_STORAGE_KEY, JSON.stringify(data))
    }
    return snoozedUntil
  } catch {
    return Date.now() + minutes * 60 * 1000
  }
}

/**
 * Marks that the alert sound/notification for an expired snooze was fired,
 * preventing repeated alerts every 20s while keeping the dose in due state.
 */
export function markSnoozeAlertTriggered(scheduleId, dateString, storageOverride = null) {
  try {
    const storage = getSafeStorage(storageOverride)
    if (!storage) return
    const raw = storage.getItem(SNOOZE_STORAGE_KEY)
    if (!raw) return
    const data = JSON.parse(raw)
    const key = `${scheduleId}_${dateString}`
    if (data[key]) {
      data[key].alertTriggeredAt = Date.now()
      storage.setItem(SNOOZE_STORAGE_KEY, JSON.stringify(data))
    }
  } catch {}
}

export function clearSnoozeState(scheduleId, dateString, storageOverride = null) {
  try {
    const storage = getSafeStorage(storageOverride)
    if (!storage) return
    const raw = storage.getItem(SNOOZE_STORAGE_KEY)
    if (!raw) return
    const data = JSON.parse(raw)
    const key = `${scheduleId}_${dateString}`
    delete data[key]
    storage.setItem(SNOOZE_STORAGE_KEY, JSON.stringify(data))
  } catch {
    // Ignore storage errors
  }
}

// ─── Cross-Tab Coordination ──────────────────────────────────────────────────
export const REMINDER_LOCK_PREFIX = 'healbuddy_notif_lock_'

/**
 * Coordinates notification/chime events across multiple open tabs.
 * Returns true if this tab acquires the lock to sound the alarm and fire the notification.
 */
export function shouldAcquireNotificationLock(lockKey, nowMs = Date.now(), storageOverride = null) {
  const storage = getSafeStorage(storageOverride)
  if (!storage) return true

  try {
    const fullKey = REMINDER_LOCK_PREFIX + lockKey
    const existing = storage.getItem(fullKey)
    if (existing) {
      const lockTime = Number(existing)
      // 50-second lock window prevents duplicate alerts across multiple open tabs
      if (nowMs - lockTime < 50000) {
        return false
      }
    }
    storage.setItem(fullKey, String(nowMs))
    return true
  } catch {
    return true
  }
}

// ─── Dose History Visibility Filter ──────────────────────────────────────────
/**
 * Determines whether a schedule should produce a visible dose card on a selected date.
 * Prevents generating phantom historical unconfirmed doses for dates before the schedule
 * or medication existed, while preserving explicit past log rows.
 */
export function shouldScheduleBeVisibleOnDate(
  schedule,
  medication,
  selectedDate,
  timeZone = DEFAULT_TIMEZONE,
  doseLogs = []
) {
  if (!schedule || !selectedDate) return false

  // 1. If an explicit log exists for this schedule on this date, always include it
  const hasLog = Array.isArray(doseLogs) && doseLogs.some((log) => {
    if (log.schedule_id !== schedule.id) return false
    return getLocalDateString(log.scheduled_for, timeZone) === selectedDate
  })
  if (hasLog) return true

  // 2. Check schedule creation date (do not generate ghost doses before schedule was added)
  if (schedule.created_at) {
    const scheduleCreatedDate = getLocalDateString(schedule.created_at, timeZone)
    if (selectedDate < scheduleCreatedDate) {
      return false
    }
  }

  // 3. Check medication start_date, created_at, and end_date
  if (medication) {
    if (medication.start_date) {
      const medStartDate = medication.start_date.split('T')[0]
      if (selectedDate < medStartDate) {
        return false
      }
    } else if (medication.created_at) {
      const medCreatedDate = getLocalDateString(medication.created_at, timeZone)
      if (selectedDate < medCreatedDate) {
        return false
      }
    }

    if (medication.end_date) {
      const medEndDate = medication.end_date.split('T')[0]
      if (selectedDate > medEndDate) {
        return false
      }
    }
  }

  return true
}

// ─── Web Audio Chime Management ──────────────────────────────────────────────
let activeAudioContext = null
let activeChimeTimeout = null

/**
 * Immediately stops any playing reminder chime and releases the AudioContext.
 */
export function stopReminderChime() {
  if (activeChimeTimeout) {
    clearTimeout(activeChimeTimeout)
    activeChimeTimeout = null
  }
  if (activeAudioContext) {
    try {
      if (activeAudioContext.state !== 'closed') {
        activeAudioContext.close()
      }
    } catch {}
    activeAudioContext = null
  }
}

/**
 * Plays a clear, noticeably louder, pleasant multi-tone alert with a short repeated motif.
 * Uses Web Audio API with safe master gain (0.65) to cut through ambient noise without clipping.
 * Cleans up previous audio nodes and handles browser autoplay restrictions gracefully.
 */
export async function playReminderChime() {
  // Prevent overlapping sound playback
  stopReminderChime()

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) {
      return { success: false, reason: 'unsupported' }
    }

    const ctx = new AudioCtx()
    activeAudioContext = ctx

    // Check if context is suspended due to autoplay restrictions
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume()
      } catch {
        return { success: false, reason: 'autoplay_blocked' }
      }
    }
    if (ctx.state !== 'running') {
      return { success: false, reason: 'autoplay_blocked' }
    }

    const now = ctx.currentTime

    // Master gain: safe peak gain 0.65 (noticeably louder than previous 0.2, prevents clipping)
    const masterGain = ctx.createGain()
    masterGain.gain.setValueAtTime(0.001, now)
    masterGain.gain.exponentialRampToValueAtTime(0.65, now + 0.05)
    masterGain.connect(ctx.destination)

    // Pleasant multi-tone alert with a short repeated motif:
    // Motif 1: C5 (523.25 Hz) -> E5 (659.25 Hz) -> G5 (783.99 Hz)
    // Brief 150ms pause
    // Motif 2 (higher confirmation): E5 (659.25 Hz) -> G5 (783.99 Hz) -> C6 (1046.50 Hz)
    const notes = [
      { freq: 523.25, start: 0.0, dur: 0.2, type: 'triangle' },
      { freq: 659.25, start: 0.18, dur: 0.2, type: 'sine' },
      { freq: 783.99, start: 0.36, dur: 0.28, type: 'triangle' },
      // Repeated motif with confirmation lift
      { freq: 659.25, start: 0.72, dur: 0.2, type: 'sine' },
      { freq: 783.99, start: 0.9, dur: 0.2, type: 'triangle' },
      { freq: 1046.5, start: 1.08, dur: 0.38, type: 'sine' },
    ]

    notes.forEach(({ freq, start, dur, type }) => {
      const osc = ctx.createOscillator()
      const noteGain = ctx.createGain()

      osc.type = type
      osc.frequency.setValueAtTime(freq, now + start)

      const tStart = now + start
      const tEnd = tStart + dur

      noteGain.gain.setValueAtTime(0.001, tStart)
      noteGain.gain.exponentialRampToValueAtTime(0.85, tStart + 0.03)
      noteGain.gain.exponentialRampToValueAtTime(0.001, tEnd)

      osc.connect(noteGain)
      noteGain.connect(masterGain)

      osc.start(tStart)
      osc.stop(tEnd + 0.05)
    })

    // Clean up AudioContext once playback completes (~1.6 seconds)
    activeChimeTimeout = setTimeout(() => {
      stopReminderChime()
    }, 1650)

    return { success: true }
  } catch (err) {
    stopReminderChime()
    return { success: false, reason: err?.message || 'error' }
  }
}

// ─── Browser Notifications API ──────────────────────────────────────────────
export async function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
      return reg
    } catch {
      return null
    }
  }
  return null
}

export function getNotificationPermissionStatus() {
  if (!('Notification' in window)) return 'unsupported'
  return Notification.permission
}

export async function requestNotificationPermission() {
  if (!('Notification' in window)) return 'unsupported'
  try {
    const permission = await Notification.requestPermission()
    if (permission === 'granted') {
      await registerServiceWorker()
    }
    return permission
  } catch {
    return 'denied'
  }
}

/**
 * Fires a browser notification using generic, privacy-conscious text.
 * Never includes sensitive medical diagnosis or prescription details in notification body.
 */
export async function triggerBrowserReminderNotification({
  title = 'HealBuddy Reminder',
  body = "It's time to check your medication reminder.",
  url = '/medicines?tab=doses',
} = {}) {
  // Try Service Worker registration first
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready
      if (reg && reg.showNotification) {
        return reg.showNotification(title, {
          body,
          icon: '/favicon.svg',
          badge: '/favicon.svg',
          tag: 'medication-reminder',
          renotify: true,
          data: { url },
        })
      }
    } catch {
      // Fallback to window.Notification
    }
  }

  // Fallback to standard window Notification
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      const notification = new Notification(title, {
        body,
        icon: '/favicon.svg',
        tag: 'medication-reminder',
      })
      notification.onclick = () => {
        window.focus()
        if (window.location.pathname !== '/medicines') {
          window.location.href = url
        }
        notification.close()
      }
      return notification
    } catch {
      // Notification creation failed
    }
  }
}
