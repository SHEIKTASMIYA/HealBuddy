import { useState, useEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useVoiceAssistant } from '../context/VoiceAssistantContext.jsx'
import {
  Pill,
  Plus,
  Trash2,
  Edit3,
  Calendar,
  Clock,
  PowerOff,
  RotateCcw,
  Activity,
  FileText,
  Check,
  CheckCircle2,
  XCircle,
  AlertCircle,
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  Volume2,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Info,
  CalendarDays,
} from 'lucide-react'
import { supabase } from '../lib/supabase.js'
import PageHeader from '../components/ui/PageHeader.jsx'
import Card from '../components/ui/Card.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Notice from '../components/ui/Notice.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Modal from '../components/ui/Modal.jsx'
import Input from '../components/ui/Input.jsx'
import {
  DEFAULT_TIMEZONE,
  COMMON_TIMEZONES,
  DAYS_OF_WEEK,
  getLocalDateString,
  getLocalTimeString,
  getDayOfWeekForDate,
  formatTime12Hour,
  formatDateHuman,
  formatDaysOfWeek,
  isDoseTimePast,
  buildScheduledForIso,
  getSnoozeState,
  setSnoozeState,
  clearSnoozeState,
  markSnoozeAlertTriggered,
  shouldAcquireNotificationLock,
  isScheduleDueNow,
  shouldScheduleBeVisibleOnDate,
  stopReminderChime,
  playReminderChime,
  getNotificationPermissionStatus,
  requestNotificationPermission,
  triggerBrowserReminderNotification,
} from '../lib/reminders.js'
import {
  isPushNotificationSupported,
  getBrowserPushSubscription,
  subscribeToPushNotifications,
  unsubscribeFromPushNotifications,
} from '../lib/pushSubscription.js'
import {
  isValidIsoDate,
  parseSpokenDate,
  isSkipPhrase,
} from '../lib/voiceAssistantActionLogic.js'


// Format ISO date string into clean date
function formatDate(dateStr) {
  if (!dateStr) return '—'
  try {
    const [year, month, day] = dateStr.split('T')[0].split('-')
    if (year && month && day) {
      const d = new Date(Number(year), Number(month) - 1, Number(day))
      return d.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    }
    return dateStr
  } catch {
    return dateStr
  }
}

function formatRelativeUpdated(isoString) {
  if (!isoString) return ''
  try {
    const date = new Date(isoString)
    const now = new Date()
    const diffSecs = Math.floor((now - date) / 1000)
    if (diffSecs < 60) return 'Just now'
    const diffMins = Math.floor(diffSecs / 60)
    if (diffMins < 60) return `${diffMins}m ago`
    const diffHours = Math.floor(diffMins / 60)
    if (diffHours < 24) return `${diffHours}h ago`
    const diffDays = Math.floor(diffHours / 24)
    if (diffDays === 1) return 'Yesterday'
    if (diffDays < 7) return `${diffDays}d ago`
    return formatDate(isoString)
  } catch {
    return ''
  }
}

const INITIAL_MED_FORM = {
  name: '',
  dosage: '',
  frequency: '',
  instructions: '',
  start_date: '',
  end_date: '',
  notes: '',
  is_current: true,
}

const INITIAL_SCHEDULE_FORM = {
  medication_id: '',
  reminder_time: '08:00',
  days_of_week: [0, 1, 2, 3, 4, 5, 6], // Every day by default
  enabled: true,
  timezone: DEFAULT_TIMEZONE,
}

export default function MedicinesPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  // Primary navigation tab: 'doses' | 'medicines' | 'schedules'
  const activeTab = searchParams.get('tab') || 'doses'
  function setActiveTab(tab) {
    setSearchParams({ tab })
  }

  let registerPageActions = null
  try {
    const voiceCtx = useVoiceAssistant()
    registerPageActions = voiceCtx?.registerPageActions
  } catch {
    // ignore if outside VoiceAssistantProvider
  }

  // Current user ID state
  const [currentUserId, setCurrentUserId] = useState(null)

  // ─── Data States ─────────────────────────────────────────────────────────────
  const [medications, setMedications] = useState([])
  const [schedules, setSchedules] = useState([])
  const [doseLogs, setDoseLogs] = useState([])

  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [actionSuccess, setActionSuccess] = useState(null)

  // Filter for Medicines list tab: 'all' | 'current' | 'stopped'
  const [medFilter, setMedFilter] = useState('all')

  // Selected date for Dose Tracker (defaults to today in default timezone)
  const [selectedDate, setSelectedDate] = useState(() => getLocalDateString(new Date(), DEFAULT_TIMEZONE))

  // Dose status filter for Today's Doses tab: 'all' | 'taken' | 'not_taken' | 'unconfirmed'
  const [doseStatusFilter, setDoseStatusFilter] = useState('all')

  // ─── Notification & Permission State ─────────────────────────────────────────
  const [notifPermission, setNotifPermission] = useState(getNotificationPermissionStatus)
  const [pushSupported, setPushSupported] = useState(isPushNotificationSupported)
  const [pushSubscribed, setPushSubscribed] = useState(false)
  const [pushLoading, setPushLoading] = useState(false)
  const [activeDueReminders, setActiveDueReminders] = useState([])
  const lastNotifiedMinuteRef = useRef('')

  useEffect(() => {
    getBrowserPushSubscription().then((res) => {
      setPushSupported(res.supported)
      setPushSubscribed(res.subscribed)
      setNotifPermission(res.permission)
    })
  }, [])

  const prevTabRef = useRef(activeTab)
  useEffect(() => {
    if (activeTab === 'doses' && prevTabRef.current !== 'doses') {
      setSelectedDate(getLocalDateString(new Date(), DEFAULT_TIMEZONE))
      setDoseStatusFilter('all')
    }
    prevTabRef.current = activeTab
  }, [activeTab])

  // ─── Medicine Modals State ───────────────────────────────────────────────────
  const [medModalOpen, setMedModalOpen] = useState(false)
  const [editingMed, setEditingMed] = useState(null)
  const [medFormData, setMedFormData] = useState(INITIAL_MED_FORM)
  const [medFormErrors, setMedFormErrors] = useState({})
  const [medSaving, setMedSaving] = useState(false)
  const [medSaveError, setMedSaveError] = useState(null)

  const [deleteMedTarget, setDeleteMedTarget] = useState(null)
  const [medDeleting, setMedDeleting] = useState(false)
  const [medDeleteError, setMedDeleteError] = useState(null)

  const [stopTarget, setStopTarget] = useState(null)
  const [stopping, setStopping] = useState(false)
  const [stopError, setStopError] = useState(null)

  const [resumeTarget, setResumeTarget] = useState(null)
  const [resuming, setResuming] = useState(false)
  const [resumeError, setResumeError] = useState(null)

  // ─── Schedule Modals State ───────────────────────────────────────────────────
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false)
  const [editingSchedule, setEditingSchedule] = useState(null)
  const [scheduleFormData, setScheduleFormData] = useState(INITIAL_SCHEDULE_FORM)
  const [scheduleFormErrors, setScheduleFormErrors] = useState({})
  const [scheduleSaving, setScheduleSaving] = useState(false)
  const [scheduleSaveError, setScheduleSaveError] = useState(null)

  const [deleteScheduleTarget, setDeleteScheduleTarget] = useState(null)
  const [scheduleDeleting, setScheduleDeleting] = useState(false)
  const [scheduleDeleteError, setScheduleDeleteError] = useState(null)

  // ─── Dose Action In-Progress State ───────────────────────────────────────────
  const [processingDoseKey, setProcessingDoseKey] = useState(null)

  // ─── Auth & Data Loading ─────────────────────────────────────────────────────
  async function getAuthenticatedUserId() {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    return session?.user?.id ?? null
  }

  async function loadAllData(showSpinner = true) {
    if (showSpinner) setLoading(true)
    setFetchError(null)

    const userId = await getAuthenticatedUserId()
    if (!userId) {
      setFetchError('You are not signed in. Please log in to manage your medications and reminders.')
      if (showSpinner) setLoading(false)
      return
    }
    setCurrentUserId(userId)

    try {
      // 1. Fetch Medications
      const { data: medsData, error: medsError } = await supabase
        .from('medications')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })

      if (medsError) throw medsError
      setMedications(medsData || [])

      // 2. Fetch Reminder Schedules
      const { data: schedData, error: schedError } = await supabase
        .from('medication_schedules')
        .select('*')
        .eq('user_id', userId)
        .order('reminder_time', { ascending: true })

      if (schedError) throw schedError
      setSchedules(schedData || [])

      // 3. Fetch Dose Logs
      const { data: logsData, error: logsError } = await supabase
        .from('medication_dose_logs')
        .select('*')
        .eq('user_id', userId)
        .order('scheduled_for', { ascending: false })

      if (logsError) throw logsError
      setDoseLogs(logsData || [])
    } catch (err) {
      setFetchError(err.message || 'Could not load your medication records. Please try again.')
    } finally {
      if (showSpinner) setLoading(false)
    }
  }

  useEffect(() => {
    loadAllData(true)

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      loadAllData(false)
    })

    return () => {
      subscription?.unsubscribe?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ─── Live Sync from Service Worker Notification Actions ─────────────────────
  useEffect(() => {
    function handleDoseUpdateMessage(event) {
      if (event?.data?.type === 'DOSE_STATUS_UPDATED') {
        loadAllData(false)
      }
    }

    let broadcastChannel = null
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        broadcastChannel = new BroadcastChannel('healbuddy_doses')
        broadcastChannel.onmessage = handleDoseUpdateMessage
      } catch {
        // BroadcastChannel unavailable
      }
    }

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleDoseUpdateMessage)
    }

    return () => {
      broadcastChannel?.close?.()
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleDoseUpdateMessage)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ─── Offline Notification Action Recovery Handler ───────────────────────────
  useEffect(() => {
    const isRecovery = searchParams.get('recovery') === '1' || searchParams.get('offline') === '1'
    const action = searchParams.get('action')
    const scheduleId = searchParams.get('schedule_id')
    const scheduledFor = searchParams.get('scheduled_for')

    if (!isRecovery || !action || !scheduleId || !scheduledFor) return
    if (!['taken', 'not_taken'].includes(action)) return

    async function recoverOfflineAction() {
      const userId = await getAuthenticatedUserId()
      if (!userId) {
        setActionError('Please sign in to confirm and sync your medication reminder action.')
        return
      }

      try {
        // Fetch schedule to get medication_id and verify ownership
        const { data: schedule, error: schedError } = await supabase
          .from('medication_schedules')
          .select('id, user_id, medication_id')
          .eq('id', scheduleId)
          .eq('user_id', userId)
          .maybeSingle()

        if (schedError || !schedule) {
          setActionError('Could not verify medication schedule for the recovered reminder.')
          return
        }

        const nowIso = new Date().toISOString()

        // Check if dose log already exists
        const { data: existingLogs } = await supabase
          .from('medication_dose_logs')
          .select('id, status')
          .eq('schedule_id', scheduleId)
          .eq('scheduled_for', scheduledFor)

        if (existingLogs && existingLogs.length > 0) {
          const existing = existingLogs[0]
          if (existing.status !== action) {
            await supabase
              .from('medication_dose_logs')
              .update({
                status: action,
                taken_at: action === 'taken' ? nowIso : null,
                responded_at: nowIso,
                updated_at: nowIso,
              })
              .eq('id', existing.id)
              .eq('user_id', userId)
          }
        } else {
          await supabase.from('medication_dose_logs').insert([
            {
              user_id: userId,
              schedule_id: scheduleId,
              medication_id: schedule.medication_id,
              status: action,
              scheduled_for: scheduledFor,
              taken_at: action === 'taken' ? nowIso : null,
              responded_at: nowIso,
              updated_at: nowIso,
            },
          ])
        }

        setActionSuccess(
          action === 'taken'
            ? 'Offline action synced: Dose recorded as Taken.'
            : 'Offline action synced: Dose recorded as Not Taken.'
        )
        setTimeout(() => setActionSuccess(null), 4000)
        loadAllData(false)
      } catch (err) {
        setActionError('Could not sync offline reminder action: ' + (err.message || 'database error'))
      } finally {
        // Clear recovery search parameters from URL without reloading
        setSearchParams({ tab: 'doses' }, { replace: true })
      }
    }

    recoverOfflineAction()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  // ─── In-App Reminder Check & Periodic Trigger ────────────────────────────────
  useEffect(() => {
    function checkDueReminders() {
      if (!schedules.length) return

      const now = new Date()
      const due = []
      let triggerAlert = false
      let alertLockKey = ''

      for (const s of schedules) {
        if (!s.enabled) continue
        const schedTz = s.timezone || DEFAULT_TIMEZONE
        const schedTodayStr = getLocalDateString(now, schedTz)
        const schedCurrentHm = getLocalTimeString(now, schedTz)
        const schedDayOfWeek = getDayOfWeekForDate(schedTodayStr, schedTz)

        const days = Array.isArray(s.days_of_week) ? s.days_of_week : []
        if (!days.includes(schedDayOfWeek)) continue

        // Check if dose has already been taken or marked not taken today
        const alreadyLogged = doseLogs.some(
          (log) =>
            log.schedule_id === s.id &&
            getLocalDateString(log.scheduled_for, schedTz) === schedTodayStr &&
            (log.status === 'taken' || log.status === 'not_taken')
        )
        if (alreadyLogged) continue

        const snooze = getSnoozeState(s.id, schedTodayStr)
        const isCurrentlySnoozed = snooze && Date.now() < snooze.snoozedUntil
        const isSnoozeExpired = snooze && Date.now() >= snooze.snoozedUntil
        const isSnoozeAlertPending = isSnoozeExpired && !snooze.alertTriggeredAt

        // If currently in active snooze countdown, suppress reminder
        if (isCurrentlySnoozed) continue

        const scheduleHm = (s.reminder_time || '').slice(0, 5)
        // Check if schedule is due now (with 15 min grace window for background timer throttling)
        const isDueNow = isScheduleDueNow(scheduleHm, schedCurrentHm, 15)

        // Track if this regular schedule was already alerted today
        const regularAlertStorageKey = `reg_${s.id}_${schedTodayStr}`
        const alreadyAlertedRegularly = Boolean(getSnoozeState(regularAlertStorageKey, schedTodayStr)?.alertTriggeredAt)

        if (isSnoozeAlertPending) {
          due.push(s)
          markSnoozeAlertTriggered(s.id, schedTodayStr)
          triggerAlert = true
          alertLockKey = `snooze_${s.id}_${schedTodayStr}_${snooze.snoozedUntil}`
        } else if (isDueNow && !alreadyAlertedRegularly) {
          due.push(s)
          setSnoozeState(regularAlertStorageKey, schedTodayStr, 1440)
          markSnoozeAlertTriggered(regularAlertStorageKey, schedTodayStr)
          triggerAlert = true
          alertLockKey = `reg_${s.id}_${schedTodayStr}_${scheduleHm}`
        } else if (isSnoozeExpired || isDueNow) {
          // Keep in due banner/list without repeating the audio chime every 20s
          due.push(s)
        }
      }

      if (due.length > 0) {
        setActiveDueReminders(due)

        // Only fire chime and notification if not fired by another tab within lock window
        if (triggerAlert && alertLockKey) {
          if (shouldAcquireNotificationLock(alertLockKey)) {
            playReminderChime()
            triggerBrowserReminderNotification({
              title: 'HealBuddy Reminder',
              body: "It's time to check your medication reminder.",
              url: '/medicines?tab=doses',
            })
          }
        }
      } else {
        setActiveDueReminders([])
      }
    }

    checkDueReminders()
    const timer = setInterval(checkDueReminders, 20000) // check every 20s
    return () => {
      clearInterval(timer)
      stopReminderChime()
    }
  }, [schedules, doseLogs])

  // Request browser notification permission and register Web Push for closed-app reminders
  async function handleEnableNotifications() {
    setPushLoading(true)
    const perm = await requestNotificationPermission()
    setNotifPermission(perm)

    if (perm === 'granted') {
      // Register Web Push via register_push_subscription RPC
      const pushRes = await subscribeToPushNotifications(supabase)
      if (pushRes.success) {
        setPushSubscribed(true)
        setActionSuccess('Notifications enabled! Closed-app reminders will be delivered when your device is online and permissions remain active.')
      } else if (pushRes.reason === 'vapid_key_missing') {
        setActionSuccess('In-app notifications enabled! Server VAPID keys are being configured for closed-app delivery.')
      } else if (pushRes.reason === 'unsupported') {
        setActionSuccess('In-app reminders enabled. Note: Closed-app Web Push is not supported in this browser.')
      } else {
        setActionSuccess('Browser notifications enabled. In-app reminders are active.')
      }
      setTimeout(() => setActionSuccess(null), 5000)
    } else if (perm === 'denied') {
      setActionError('Browser notification permission was denied. You will still see in-app alerts while HealBuddy is open.')
    }
    setPushLoading(false)
  }

  // Safely unsubscribe current browser from Web Push
  async function handleDisablePush() {
    setPushLoading(true)
    const res = await unsubscribeFromPushNotifications(supabase)
    if (res.success) {
      setPushSubscribed(false)
      setActionSuccess('Closed-app push notifications disabled for this browser.')
      setTimeout(() => setActionSuccess(null), 4000)
    } else {
      setActionError('Could not disable push notifications. Please check your browser settings.')
    }
    setPushLoading(false)
  }

  // Standalone reminder sound tester (completely separate from notification permissions)
  const [testingSound, setTestingSound] = useState(false)
  const [soundFeedback, setSoundFeedback] = useState(null)

  async function handleTestReminderSound() {
    setTestingSound(true)
    setSoundFeedback(null)
    const result = await playReminderChime()
    setTestingSound(false)

    if (result.success) {
      setSoundFeedback({
        variant: 'info',
        message: 'Playing reminder chime. Notice: Web sounds rely on your system volume and cannot bypass hardware mute switches or silent mode.',
      })
      setTimeout(() => setSoundFeedback(null), 5000)
    } else if (result.reason === 'autoplay_blocked') {
      setSoundFeedback({
        variant: 'warning',
        message: 'Browser autoplay blocked audio playback. Clicking this test button provides the user gesture required by your browser to enable sound.',
      })
    } else {
      setSoundFeedback({
        variant: 'error',
        message: 'Web Audio playback was not available or was suppressed by your device.',
      })
    }
  }

  // ─── Medicine Tab Calculations ───────────────────────────────────────────────
  const allMedsCount = medications.length
  const currentMeds = useMemo(() => medications.filter((m) => Boolean(m.is_current)), [medications])
  const currentMedsCount = currentMeds.length
  const stoppedMedsCount = useMemo(() => medications.filter((m) => !m.is_current).length, [medications])

  const filteredMedications = useMemo(() => {
    if (medFilter === 'current') return medications.filter((m) => Boolean(m.is_current))
    if (medFilter === 'stopped') return medications.filter((m) => !m.is_current)
    return medications
  }, [medications, medFilter])

  // ─── Dose Tracker Calculations for Selected Date ─────────────────────────────
  const dayOfWeekForSelectedDate = useMemo(
    () => getDayOfWeekForDate(selectedDate, DEFAULT_TIMEZONE),
    [selectedDate]
  )

  const isSelectedDateToday = useMemo(() => {
    const today = getLocalDateString(new Date(), DEFAULT_TIMEZONE)
    return selectedDate === today
  }, [selectedDate])

  // Map each schedule to its dose instance on selectedDate
  const dailyDoses = useMemo(() => {
    // Lookup table for medications
    const medMap = new Map(medications.map((m) => [m.id, m]))

    // Find all schedules that apply to this day of the week and existed on selectedDate
    const applicableSchedules = schedules.filter((s) => {
      const days = Array.isArray(s.days_of_week) ? s.days_of_week : []
      if (!days.includes(dayOfWeekForSelectedDate)) return false

      const medication = medMap.get(s.medication_id)
      const tz = s.timezone || DEFAULT_TIMEZONE
      return shouldScheduleBeVisibleOnDate(s, medication, selectedDate, tz, doseLogs)
    })

    return applicableSchedules.map((schedule) => {
      const medication = medMap.get(schedule.medication_id)
      const tz = schedule.timezone || DEFAULT_TIMEZONE

      // Find any dose log record matching this schedule on this date
      const matchingLog = doseLogs.find((log) => {
        if (log.schedule_id !== schedule.id) return false
        const logDateStr = getLocalDateString(log.scheduled_for, tz)
        return logDateStr === selectedDate
      })

      const isPast = isDoseTimePast(schedule.reminder_time, selectedDate, tz)
      const snoozeInfo = getSnoozeState(schedule.id, selectedDate)

      let status = 'upcoming'
      if (matchingLog) {
        status = matchingLog.status // 'taken' | 'not_taken'
      } else if (isPast) {
        status = 'unconfirmed'
      }

      return {
        schedule,
        medication,
        log: matchingLog || null,
        status, // 'taken' | 'not_taken' | 'unconfirmed' | 'upcoming'
        isPast,
        snoozeInfo,
      }
    })
  }, [schedules, medications, doseLogs, selectedDate, dayOfWeekForSelectedDate])

  // Stats for the chosen date
  const doseStats = useMemo(() => {
    const total = dailyDoses.length
    const taken = dailyDoses.filter((d) => d.status === 'taken').length
    const notTaken = dailyDoses.filter((d) => d.status === 'not_taken').length
    const unconfirmed = dailyDoses.filter((d) => d.status === 'unconfirmed').length
    const upcoming = dailyDoses.filter((d) => d.status === 'upcoming').length
    return { total, taken, notTaken, unconfirmed, upcoming }
  }, [dailyDoses])

  // Filtered doses based on active doseStatusFilter
  const displayedDoses = useMemo(() => {
    if (doseStatusFilter === 'all') return dailyDoses
    if (doseStatusFilter === 'taken') return dailyDoses.filter((d) => d.status === 'taken')
    if (doseStatusFilter === 'not_taken') return dailyDoses.filter((d) => d.status === 'not_taken')
    if (doseStatusFilter === 'unconfirmed') return dailyDoses.filter((d) => d.status === 'unconfirmed')
    return dailyDoses
  }, [dailyDoses, doseStatusFilter])

  // Date Navigator Actions
  function handleShiftDate(daysDelta) {
    try {
      const [y, m, d] = selectedDate.split('-').map(Number)
      const date = new Date(y, m - 1, d)
      date.setDate(date.getDate() + daysDelta)
      const newDateStr = getLocalDateString(date, DEFAULT_TIMEZONE)
      setSelectedDate(newDateStr)
    } catch {
      // Keep selected date
    }
  }

  function handleJumpToToday() {
    setSelectedDate(getLocalDateString(new Date(), DEFAULT_TIMEZONE))
  }

  // ─── Dose Actions: Taken, Not Taken, Snooze ──────────────────────────────────
  async function handleRecordDose(doseItem, targetStatus) {
    const { schedule, log } = doseItem
    const key = `${schedule.id}_${selectedDate}`
    setProcessingDoseKey(key)
    setActionError(null)

    const userId = currentUserId || (await getAuthenticatedUserId())
    if (!userId) {
      setActionError('Session expired. Please log in again.')
      setProcessingDoseKey(null)
      return
    }

    const tz = schedule.timezone || DEFAULT_TIMEZONE
    const scheduledForIso = buildScheduledForIso(selectedDate, schedule.reminder_time, tz)
    const nowIso = new Date().toISOString()

    try {
      if (log) {
        // Update existing dose log to prevent duplicate rows
        const updatePayload = {
          status: targetStatus,
          taken_at: targetStatus === 'taken' ? nowIso : null,
          responded_at: nowIso,
          updated_at: nowIso,
        }

        const { data, error } = await supabase
          .from('medication_dose_logs')
          .update(updatePayload)
          .eq('id', log.id)
          .eq('user_id', userId)
          .select()
          .single()

        if (error) throw error
        setDoseLogs((prev) => prev.map((item) => (item.id === log.id ? data : item)))
      } else {
        // Insert new dose log
        const insertPayload = {
          user_id: userId,
          schedule_id: schedule.id,
          medication_id: schedule.medication_id,
          status: targetStatus,
          scheduled_for: scheduledForIso,
          taken_at: targetStatus === 'taken' ? nowIso : null,
          responded_at: nowIso,
          updated_at: nowIso,
        }

        const { data, error } = await supabase
          .from('medication_dose_logs')
          .insert([insertPayload])
          .select()
          .single()

        if (error) throw error
        setDoseLogs((prev) => [data, ...prev])
      }

      // Clear any snooze for this dose
      clearSnoozeState(schedule.id, selectedDate)

      setActionSuccess(
        targetStatus === 'taken'
          ? `Dose recorded as taken for ${doseItem.medication?.name || 'medication'}.`
          : `Dose recorded as not taken for ${doseItem.medication?.name || 'medication'}.`
      )
      setTimeout(() => setActionSuccess(null), 3000)
    } catch (err) {
      setActionError(err.message || 'Could not update dose record. Please try again.')
    } finally {
      setProcessingDoseKey(null)
    }
  }

  function handleSnoozeDose(doseItem, minutes = 10) {
    const { schedule } = doseItem
    setSnoozeState(schedule.id, selectedDate, minutes)
    // Force rerender by updating local state
    setDoseLogs((prev) => [...prev])
    setActionSuccess(`Reminder postponed by ${minutes} minutes.`)
    setTimeout(() => setActionSuccess(null), 3000)
  }

  // ─── Schedule CRUD Handlers ──────────────────────────────────────────────────
  function handleOpenAddSchedule(preselectedMedId = '') {
    setEditingSchedule(null)
    setScheduleFormData({
      ...INITIAL_SCHEDULE_FORM,
      medication_id: preselectedMedId || (currentMeds[0]?.id ?? ''),
    })
    setScheduleFormErrors({})
    setScheduleSaveError(null)
    setScheduleModalOpen(true)
  }

  function handleOpenEditSchedule(sched) {
    setEditingSchedule(sched)
    setScheduleFormData({
      medication_id: sched.medication_id,
      reminder_time: (sched.reminder_time || '08:00').slice(0, 5),
      days_of_week: Array.isArray(sched.days_of_week) ? sched.days_of_week : [0, 1, 2, 3, 4, 5, 6],
      enabled: Boolean(sched.enabled),
      timezone: sched.timezone || DEFAULT_TIMEZONE,
    })
    setScheduleFormErrors({})
    setScheduleSaveError(null)
    setScheduleModalOpen(true)
  }

  function handleToggleScheduleDay(dayId) {
    setScheduleFormData((prev) => {
      const current = prev.days_of_week || []
      const next = current.includes(dayId)
        ? current.filter((d) => d !== dayId)
        : [...current, dayId].sort((a, b) => a - b)
      return { ...prev, days_of_week: next }
    })
    if (scheduleFormErrors.days_of_week) {
      setScheduleFormErrors((prev) => {
        const next = { ...prev }
        delete next.days_of_week
        return next
      })
    }
  }

  function validateScheduleForm() {
    const errors = {}
    if (!scheduleFormData.medication_id) {
      errors.medication_id = 'Please select a medicine.'
    }
    // Verify medicine belongs to current user and is current
    const med = medications.find((m) => m.id === scheduleFormData.medication_id)
    if (!med) {
      errors.medication_id = 'Selected medicine not found in your account.'
    }
    if (!scheduleFormData.reminder_time) {
      errors.reminder_time = 'Please specify a reminder time.'
    }
    if (!scheduleFormData.days_of_week || scheduleFormData.days_of_week.length === 0) {
      errors.days_of_week = 'Please select at least one day of the week.'
    }
    return errors
  }

  async function handleSaveScheduleSubmit(e) {
    if (e) e.preventDefault()
    setActionError(null)

    const errors = validateScheduleForm()
    if (Object.keys(errors).length > 0) {
      setScheduleFormErrors(errors)
      return
    }

    setScheduleSaving(true)
    setScheduleSaveError(null)

    const userId = currentUserId || (await getAuthenticatedUserId())
    if (!userId) {
      setScheduleSaveError('Your session has expired. Please log in again.')
      setScheduleSaving(false)
      return
    }

    const payload = {
      medication_id: scheduleFormData.medication_id,
      reminder_time: `${scheduleFormData.reminder_time}:00`,
      days_of_week: scheduleFormData.days_of_week,
      enabled: Boolean(scheduleFormData.enabled),
      timezone: scheduleFormData.timezone || DEFAULT_TIMEZONE,
      updated_at: new Date().toISOString(),
    }

    try {
      if (editingSchedule) {
        const { data, error } = await supabase
          .from('medication_schedules')
          .update(payload)
          .eq('id', editingSchedule.id)
          .eq('user_id', userId)
          .select()
          .single()

        if (error) throw error
        setSchedules((prev) => prev.map((s) => (s.id === editingSchedule.id ? data : s)))
      } else {
        const insertPayload = {
          ...payload,
          user_id: userId,
        }
        const { data, error } = await supabase
          .from('medication_schedules')
          .insert([insertPayload])
          .select()
          .single()

        if (error) throw error
        setSchedules((prev) => [...prev, data])
      }

      setScheduleModalOpen(false)
      setEditingSchedule(null)
      setActionSuccess('Reminder schedule saved successfully.')
      setTimeout(() => setActionSuccess(null), 3000)
    } catch (err) {
      setScheduleSaveError(err.message || 'Could not save reminder schedule.')
    } finally {
      setScheduleSaving(false)
    }
  }

  async function handleToggleScheduleEnabled(sched) {
    const userId = currentUserId || (await getAuthenticatedUserId())
    if (!userId) return

    const newEnabled = !sched.enabled
    try {
      const { data, error } = await supabase
        .from('medication_schedules')
        .update({ enabled: newEnabled, updated_at: new Date().toISOString() })
        .eq('id', sched.id)
        .eq('user_id', userId)
        .select()
        .single()

      if (error) throw error
      setSchedules((prev) => prev.map((s) => (s.id === sched.id ? data : s)))
    } catch (err) {
      setActionError(err.message || 'Could not toggle schedule status.')
    }
  }

  async function handleConfirmDeleteSchedule() {
    if (!deleteScheduleTarget) return
    setScheduleDeleting(true)
    setScheduleDeleteError(null)

    const userId = currentUserId || (await getAuthenticatedUserId())
    if (!userId) {
      setScheduleDeleteError('Session expired. Please log in again.')
      setScheduleDeleting(false)
      return
    }

    try {
      const { error } = await supabase
        .from('medication_schedules')
        .delete()
        .eq('id', deleteScheduleTarget.id)
        .eq('user_id', userId)

      if (error) throw error
      setSchedules((prev) => prev.filter((s) => s.id !== deleteScheduleTarget.id))
      setScheduleDeleting(false)
      setDeleteScheduleTarget(null)
    } catch (err) {
      setScheduleDeleteError(err.message || 'Could not delete schedule.')
      setScheduleDeleting(false)
    }
  }

  // ─── Existing Medicine CRUD Handlers ─────────────────────────────────────────
  function handleOpenAddMed() {
    setEditingMed(null)
    setMedFormData(INITIAL_MED_FORM)
    setMedFormErrors({})
    setMedSaveError(null)
    setMedModalOpen(true)
  }

  function handleOpenAddMedWithSlots(slots = {}) {
    setEditingMed(null)
    setMedFormData({
      ...INITIAL_MED_FORM,
      name: slots.name || '',
      dosage: slots.dosage || '',
      frequency: slots.frequency || '',
      instructions: slots.instructions || '',
      start_date: slots.start_date || '',
      end_date: slots.end_date || '',
      notes: slots.notes || '',
      is_current: slots.is_current !== undefined ? Boolean(slots.is_current) : true,
    })
    setMedFormErrors({})
    setMedSaveError(null)
    setMedModalOpen(true)
  }

  async function handleSaveMedFromVoice(slots = {}) {
    if (medSaving) {
      return { success: false, error: 'A save operation is already in progress.' }
    }
    const medName = (slots.name || medFormData.name || '').trim()
    if (!medName) {
      return { success: false, error: 'Medicine name is required.' }
    }
    const userId = currentUserId || (await getAuthenticatedUserId())
    if (!userId) {
      return { success: false, error: 'Your session has expired. Please log in again.' }
    }

    // Sanitize and validate start_date
    let cleanStartDate = null
    const rawStart = slots.start_date !== undefined ? slots.start_date : medFormData.start_date
    if (rawStart && typeof rawStart === 'string' && rawStart.trim()) {
      const sTrim = rawStart.trim()
      if (isSkipPhrase(sTrim)) {
        cleanStartDate = new Date().toISOString().split('T')[0]
      } else if (isValidIsoDate(sTrim)) {
        cleanStartDate = sTrim
      } else {
        const parsed = parseSpokenDate(sTrim)
        if (parsed && isValidIsoDate(parsed)) {
          cleanStartDate = parsed
        } else {
          return {
            success: false,
            error: `Invalid start date "${rawStart}". Please specify a valid date or say skip.`,
          }
        }
      }
    } else {
      cleanStartDate = new Date().toISOString().split('T')[0]
    }

    // Sanitize and validate end_date
    let cleanEndDate = null
    const rawEnd = slots.end_date !== undefined ? slots.end_date : medFormData.end_date
    if (rawEnd && typeof rawEnd === 'string' && rawEnd.trim()) {
      const eTrim = rawEnd.trim()
      if (isSkipPhrase(eTrim) || /^(ongoing|no end date|none|null|undefined|blank)$/i.test(eTrim)) {
        cleanEndDate = null
      } else if (isValidIsoDate(eTrim)) {
        cleanEndDate = eTrim
      } else {
        const parsed = parseSpokenDate(eTrim)
        if (parsed && isValidIsoDate(parsed)) {
          cleanEndDate = parsed
        } else {
          return {
            success: false,
            error: `Invalid end date "${rawEnd}". Please specify a valid date or say skip.`,
          }
        }
      }
    }

    // Preserve validation: end_date cannot be earlier than start_date
    if (cleanStartDate && cleanEndDate && cleanEndDate < cleanStartDate) {
      return {
        success: false,
        error: 'End date cannot be earlier than start date.',
      }
    }

    setMedSaving(true)
    setMedSaveError(null)

    const payload = {
      name: medName,
      dosage: (slots.dosage !== undefined ? slots.dosage : medFormData.dosage)?.trim() || null,
      frequency: (slots.frequency !== undefined ? slots.frequency : medFormData.frequency)?.trim() || null,
      instructions: (slots.instructions !== undefined ? slots.instructions : medFormData.instructions)?.trim() || null,
      start_date: cleanStartDate,
      end_date: cleanEndDate,
      notes: (slots.notes !== undefined ? slots.notes : medFormData.notes)?.trim() || null,
      is_current: cleanEndDate
        ? new Date().toISOString().split('T')[0] <= cleanEndDate
        : slots.is_current !== undefined
        ? Boolean(slots.is_current)
        : Boolean(medFormData.is_current),
      updated_at: new Date().toISOString(),
      user_id: userId,
    }

    try {
      const { data, error } = await supabase
        .from('medications')
        .insert([payload])
        .select()
        .single()

      if (error) throw error

      setMedications((prev) => [data, ...prev])
      setMedModalOpen(false)
      setEditingMed(null)
      setMedFormData(INITIAL_MED_FORM)
      return { success: true, data }
    } catch (err) {
      setMedSaveError(err.message || 'Could not save medicine record.')
      return { success: false, error: err.message || 'Could not save medicine record.' }
    } finally {
      setMedSaving(false)
    }
  }

  // Register page actions with shared Voice Assistant
  useEffect(() => {
    if (typeof registerPageActions === 'function') {
      const unregister = registerPageActions({
        switchTab: (tab) => {
          if (tab && ['doses', 'medicines', 'schedules'].includes(tab)) {
            if (tab === 'doses') {
              setSelectedDate(getLocalDateString(new Date(), DEFAULT_TIMEZONE))
              setDoseStatusFilter('all')
            }
            setActiveTab(tab)
          }
        },
        isAddMedicineOpen: () => medModalOpen,
        filterDoses: (status) => {
          setSelectedDate(getLocalDateString(new Date(), DEFAULT_TIMEZONE))
          if (['all', 'taken', 'not_taken', 'unconfirmed'].includes(status)) {
            setDoseStatusFilter(status)
            const count =
              status === 'all'
                ? dailyDoses.length
                : dailyDoses.filter((d) => d.status === status).length
            return { success: true, filter: status, count, total: dailyDoses.length }
          }
          return { success: false, filter: status, count: 0, total: dailyDoses.length }
        },
        getDoseStats: () => doseStats,
        openAddMedicine: (slots = {}) => {
          setActiveTab('medicines')
          handleOpenAddMedWithSlots(slots)
        },
        updateMedicineSlots: (slots = {}) => {
          setMedFormData((prev) => ({
            ...prev,
            name: slots.name !== undefined ? slots.name : prev.name,
            dosage: slots.dosage !== undefined ? slots.dosage : prev.dosage,
            frequency: slots.frequency !== undefined ? slots.frequency : prev.frequency,
            instructions: slots.instructions !== undefined ? slots.instructions : prev.instructions,
            start_date: slots.start_date !== undefined ? slots.start_date : prev.start_date,
            end_date: slots.end_date !== undefined ? slots.end_date : prev.end_date,
            is_current: slots.is_current !== undefined ? Boolean(slots.is_current) : prev.is_current,
            notes: slots.notes !== undefined ? slots.notes : prev.notes,
          }))
        },
        saveMedicine: async (slots) => {
          return await handleSaveMedFromVoice(slots)
        },
        cancelMedicine: () => {
          handleCloseMedModal()
        },
        openAddSchedule: (scheduleSlots = {}) => {
          setActiveTab('schedules')
          handleOpenAddSchedule()
          if (scheduleSlots.medication_id) {
            setScheduleFormData((prev) => ({
              ...prev,
              medication_id: scheduleSlots.medication_id,
            }))
          }
          if (scheduleSlots.reminder_time) {
            setScheduleFormData((prev) => ({
              ...prev,
              reminder_time: scheduleSlots.reminder_time,
            }))
          }
        },
        saveSchedule: async (scheduleSlots = {}) => {
          const userId = currentUserId || (await getAuthenticatedUserId())
          if (!userId) return { success: false, error: 'User not signed in.' }
          let medId = scheduleSlots.medication_id
          if (!medId && scheduleSlots.medication_name) {
            const found = medications.find(
              (m) => m.name.toLowerCase() === scheduleSlots.medication_name.toLowerCase()
            )
            if (found) medId = found.id
          }
          if (!medId && medications.length > 0) {
            medId = medications[0].id
          }
          if (!medId) {
            return {
              success: false,
              error: 'Please add a medication first before creating a reminder schedule.',
            }
          }
          const time = scheduleSlots.reminder_time || '08:00'
          const formattedTime =
            time.length === 5 && time.includes(':') ? `${time}:00` : time
          const payload = {
            user_id: userId,
            medication_id: medId,
            reminder_time: formattedTime,
            days_of_week: [0, 1, 2, 3, 4, 5, 6],
            enabled: true,
            timezone: DEFAULT_TIMEZONE,
            updated_at: new Date().toISOString(),
          }
          try {
            const { data, error } = await supabase
              .from('medication_schedules')
              .insert([payload])
              .select()
              .single()
            if (error) throw error
            setSchedules((prev) => [...prev, data])
            return { success: true, data }
          } catch (err) {
            return {
              success: false,
              error: err.message || 'Could not save reminder schedule.',
            }
          }
        },
        getMedications: () => medications,
      })
      return unregister
    }
  }, [registerPageActions, currentUserId, medications, dailyDoses, doseStats, medModalOpen])

  function handleOpenEditMed(med) {
    setEditingMed(med)
    setMedFormData({
      name: med.name || '',
      dosage: med.dosage || '',
      frequency: med.frequency || '',
      instructions: med.instructions || '',
      start_date: med.start_date ? med.start_date.split('T')[0] : '',
      end_date: med.end_date ? med.end_date.split('T')[0] : '',
      notes: med.notes || '',
      is_current: Boolean(med.is_current),
    })
    setMedFormErrors({})
    setMedSaveError(null)
    setMedModalOpen(true)
  }

  function handleCloseMedModal() {
    if (medSaving) return
    setMedModalOpen(false)
    setEditingMed(null)
    setMedFormData(INITIAL_MED_FORM)
    setMedFormErrors({})
    setMedSaveError(null)
  }

  function validateMedForm() {
    const errors = {}
    if (!medFormData.name || !medFormData.name.trim()) {
      errors.name = 'Medicine name is required.'
    }
    if (medFormData.start_date && typeof medFormData.start_date === 'string' && medFormData.start_date.trim()) {
      if (!isValidIsoDate(medFormData.start_date.trim())) {
        errors.start_date = 'Start date must be in YYYY-MM-DD format.'
      }
    }
    if (medFormData.end_date && typeof medFormData.end_date === 'string' && medFormData.end_date.trim()) {
      if (!isValidIsoDate(medFormData.end_date.trim())) {
        errors.end_date = 'End date must be in YYYY-MM-DD format.'
      }
    }
    if (medFormData.start_date && medFormData.end_date) {
      if (isValidIsoDate(medFormData.start_date.trim()) && isValidIsoDate(medFormData.end_date.trim())) {
        if (medFormData.end_date.trim() < medFormData.start_date.trim()) {
          errors.end_date = 'End date cannot be earlier than start date.'
        }
      }
    }
    return errors
  }

  async function handleSaveMedSubmit(e) {
    if (e) e.preventDefault()
    setActionError(null)

    const errors = validateMedForm()
    if (Object.keys(errors).length > 0) {
      setMedFormErrors(errors)
      return
    }

    setMedSaving(true)
    setMedSaveError(null)

    const userId = currentUserId || (await getAuthenticatedUserId())
    if (!userId) {
      setMedSaveError('Your session has expired. Please log in again.')
      setMedSaving(false)
      return
    }

    const payload = {
      name: medFormData.name.trim(),
      dosage: medFormData.dosage.trim() || null,
      frequency: medFormData.frequency.trim() || null,
      instructions: medFormData.instructions.trim() || null,
      start_date: medFormData.start_date || null,
      end_date: medFormData.end_date || null,
      notes: medFormData.notes.trim() || null,
      is_current: Boolean(medFormData.is_current),
      updated_at: new Date().toISOString(),
    }

    try {
      if (editingMed) {
        const { data, error } = await supabase
          .from('medications')
          .update(payload)
          .eq('id', editingMed.id)
          .eq('user_id', userId)
          .select()
          .single()

        if (error) throw error
        setMedications((prev) => prev.map((item) => (item.id === editingMed.id ? data : item)))
      } else {
        const insertPayload = { ...payload, user_id: userId }
        const { data, error } = await supabase
          .from('medications')
          .insert([insertPayload])
          .select()
          .single()

        if (error) throw error
        setMedications((prev) => [data, ...prev])
      }

      setMedSaving(false)
      setMedModalOpen(false)
      setEditingMed(null)
    } catch (err) {
      setMedSaveError(err.message || 'Could not save medicine record.')
      setMedSaving(false)
    }
  }

  async function handleConfirmStop() {
    if (!stopTarget) return
    setStopping(true)
    setStopError(null)

    const userId = currentUserId || (await getAuthenticatedUserId())
    if (!userId) {
      setStopError('Session expired. Please log in again.')
      setStopping(false)
      return
    }

    const today = new Date().toISOString().split('T')[0]
    const updates = {
      is_current: false,
      end_date: stopTarget.end_date || today,
      updated_at: new Date().toISOString(),
    }

    try {
      const { data, error } = await supabase
        .from('medications')
        .update(updates)
        .eq('id', stopTarget.id)
        .eq('user_id', userId)
        .select()
        .single()

      if (error) throw error
      setMedications((prev) => prev.map((m) => (m.id === stopTarget.id ? data : m)))
      setStopping(false)
      setStopTarget(null)
    } catch (err) {
      setStopError(err.message || 'Could not mark medicine as stopped.')
      setStopping(false)
    }
  }

  async function handleConfirmResume() {
    if (!resumeTarget) return
    setResuming(true)
    setResumeError(null)

    const userId = currentUserId || (await getAuthenticatedUserId())
    if (!userId) {
      setResumeError('Session expired. Please log in again.')
      setResuming(false)
      return
    }

    const updates = {
      is_current: true,
      updated_at: new Date().toISOString(),
    }

    if (resumeTarget.end_date) {
      const historyStamp = `[Past course ended: ${formatDate(resumeTarget.end_date)}]`
      const existingNotes = resumeTarget.notes ? resumeTarget.notes.trim() : ''
      if (!existingNotes.includes(historyStamp)) {
        updates.notes = existingNotes ? `${existingNotes}\n${historyStamp}` : historyStamp
      }
      updates.end_date = null
    }

    try {
      const { data, error } = await supabase
        .from('medications')
        .update(updates)
        .eq('id', resumeTarget.id)
        .eq('user_id', userId)
        .select()
        .single()

      if (error) throw error
      setMedications((prev) => prev.map((m) => (m.id === resumeTarget.id ? data : m)))
      setResuming(false)
      setResumeTarget(null)
    } catch (err) {
      setResumeError(err.message || 'Could not resume medicine.')
      setResuming(false)
    }
  }

  async function handleConfirmDeleteMed() {
    if (!deleteMedTarget) return
    setMedDeleting(true)
    setMedDeleteError(null)

    const userId = currentUserId || (await getAuthenticatedUserId())
    if (!userId) {
      setMedDeleteError('Session expired. Please log in again.')
      setMedDeleting(false)
      return
    }

    try {
      const { error } = await supabase
        .from('medications')
        .delete()
        .eq('id', deleteMedTarget.id)
        .eq('user_id', userId)

      if (error) throw error
      setMedications((prev) => prev.filter((m) => m.id !== deleteMedTarget.id))
      // Also remove any schedules referencing this medication locally
      setSchedules((prev) => prev.filter((s) => s.medication_id !== deleteMedTarget.id))
      setMedDeleting(false)
      setDeleteMedTarget(null)
    } catch (err) {
      setMedDeleteError(err.message || 'Could not delete medicine.')
      setMedDeleting(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Medicines & Reminders"
        description="Organize your medication list, schedule daily reminders, and easily keep track of taken doses."
        actions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {activeTab === 'schedules' ? (
              <Button icon={Plus} onClick={() => handleOpenAddSchedule()}>
                Add reminder schedule
              </Button>
            ) : (
              <Button icon={Plus} onClick={handleOpenAddMed}>
                Add a medicine
              </Button>
            )}
          </div>
        }
      />

      {/* Safety Notice & Medical Disclaimer */}
      <Notice variant="warning" title="Medical Disclaimer">
        Always follow your doctor’s instructions. Do not start, stop, change, or double a dose based on this list.
        All medication details and dose responses shown are user-reported and not clinically verified.
      </Notice>

      {/* Active In-App Reminder Alert Banner (fallback & open-app alert) */}
      {activeDueReminders.length > 0 && (
        <div className="in-app-reminder-alert" style={{ marginTop: '1.25rem' }}>
          <div className="in-app-reminder-alert-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <BellRing size={24} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
              <div>
                <strong style={{ fontSize: '1rem', color: 'var(--color-text)' }}>
                  Medication Reminder Due Right Now
                </strong>
                <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
                  It’s time to check your scheduled dose reminder.
                </p>
              </div>
            </div>
            <button
              type="button"
              className="icon-button"
              onClick={() => playReminderChime()}
              title="Play chime sound"
              aria-label="Play chime sound"
            >
              <Volume2 size={20} />
            </button>
          </div>

          <div className="in-app-reminder-alert-actions">
            <Button
              variant="primary"
              onClick={() => {
                setActiveTab('doses')
                handleJumpToToday()
              }}
              style={{ minHeight: '38px', padding: '0.4rem 0.9rem', fontSize: '0.875rem' }}
            >
              View Today’s Doses ({activeDueReminders.length})
            </Button>
            <Button
              variant="secondary"
              icon={Clock}
              onClick={() => {
                activeDueReminders.forEach((s) => {
                  const sDate = getLocalDateString(new Date(), s.timezone || DEFAULT_TIMEZONE)
                  setSnoozeState(s.id, sDate, 10)
                })
                setActiveDueReminders([])
                setActionSuccess('Reminders snoozed for 10 minutes.')
                setTimeout(() => setActionSuccess(null), 3000)
              }}
              style={{ minHeight: '38px', padding: '0.4rem 0.9rem', fontSize: '0.875rem' }}
            >
              Remind me later (10m)
            </Button>
          </div>
        </div>
      )}

      {/* Action / Error / Success Banners */}
      {actionError && (
        <div style={{ marginTop: '1.25rem' }}>
          <Notice variant="warning" title="Notice">
            {actionError}
          </Notice>
        </div>
      )}
      {actionSuccess && (
        <div style={{ marginTop: '1.25rem' }}>
          <Notice variant="info" title="Success">
            {actionSuccess}
          </Notice>
        </div>
      )}
      {fetchError && (
        <div style={{ marginTop: '1.25rem' }}>
          <Notice variant="warning" title="Unable to load data">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', alignItems: 'flex-start' }}>
              <span>{fetchError}</span>
              <Button variant="secondary" onClick={() => loadAllData(true)}>
                Retry
              </Button>
            </div>
          </Notice>
        </div>
      )}

      {/* Loading Spinner */}
      {loading && !fetchError && (
        <div style={{ padding: '3.5rem 1rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
          <Activity
            size={32}
            className="spin"
            style={{ margin: '0 auto 0.75rem auto', color: 'var(--color-primary)' }}
            aria-hidden="true"
          />
          <p style={{ margin: 0, fontWeight: 600 }}>Loading medications and schedules...</p>
        </div>
      )}

      {/* Main Content Area */}
      {!loading && !fetchError && (
        <section className="section" style={{ marginTop: '1.25rem' }}>
          {/* Main Segmented Navigation Tabs */}
          <nav className="medicines-main-tabs" aria-label="Medications views">
            <button
              type="button"
              className={`medicines-main-tab ${activeTab === 'doses' ? 'active' : ''}`}
              onClick={() => setActiveTab('doses')}
              aria-current={activeTab === 'doses' ? 'page' : undefined}
            >
              <CalendarDays size={18} aria-hidden="true" />
              <span>Today’s Doses</span>
              {doseStats.unconfirmed > 0 && (
                <span className="tab-badge" style={{ background: '#f43f5e', color: '#fff' }}>
                  {doseStats.unconfirmed}
                </span>
              )}
            </button>

            <button
              type="button"
              className={`medicines-main-tab ${activeTab === 'medicines' ? 'active' : ''}`}
              onClick={() => setActiveTab('medicines')}
              aria-current={activeTab === 'medicines' ? 'page' : undefined}
            >
              <Pill size={18} aria-hidden="true" />
              <span>My Medicines</span>
              <span className="tab-badge">{allMedsCount}</span>
            </button>

            <button
              type="button"
              className={`medicines-main-tab ${activeTab === 'schedules' ? 'active' : ''}`}
              onClick={() => setActiveTab('schedules')}
              aria-current={activeTab === 'schedules' ? 'page' : undefined}
            >
              <Bell size={18} aria-hidden="true" />
              <span>Reminder Schedules</span>
              <span className="tab-badge">{schedules.length}</span>
            </button>
          </nav>

          {/* ════════════════════════════════════════════════════════════════════════
              TAB 1: DOSE TRACKER & DAILY HISTORY
          ════════════════════════════════════════════════════════════════════════ */}
          {activeTab === 'doses' && (
            <div>
              {/* Notification Permission Callout if not yet enabled */}
              {notifPermission !== 'granted' && (
                <div style={{ marginBottom: '1.25rem' }}>
                  <Notice variant="info" title="Stay on track with reminders">
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
                      <span>
                        {notifPermission === 'denied'
                          ? 'Browser notifications are blocked in your browser settings. HealBuddy will use gentle in-app chime and alerts while the app is open.'
                          : 'Get gentle reminders on your device when it’s time to take your scheduled medications.'}
                      </span>
                      {notifPermission !== 'denied' && (
                        <Button
                          variant="secondary"
                          icon={Bell}
                          onClick={handleEnableNotifications}
                          style={{ minHeight: '36px', padding: '0.35rem 0.85rem', fontSize: '0.875rem' }}
                        >
                          Enable Notifications
                        </Button>
                      )}
                    </div>
                  </Notice>
                </div>
              )}

              {/* Date Navigator Bar */}
              <div className="dose-date-navigator">
                <div className="dose-date-display">
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => handleShiftDate(-1)}
                    title="Previous day"
                    aria-label="Previous day"
                  >
                    <ChevronLeft size={20} />
                  </button>

                  <div>
                    <span className="dose-date-label">{formatDateHuman(selectedDate)}</span>
                    {isSelectedDateToday && <span className="dose-today-pill" style={{ marginLeft: '0.5rem' }}>Today</span>}
                  </div>

                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => handleShiftDate(1)}
                    title="Next day"
                    aria-label="Next day"
                  >
                    <ChevronRight size={20} />
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {!isSelectedDateToday && (
                    <Button
                      variant="secondary"
                      onClick={handleJumpToToday}
                      style={{ minHeight: '36px', padding: '0.35rem 0.85rem', fontSize: '0.875rem' }}
                    >
                      Jump to Today
                    </Button>
                  )}
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                    style={{
                      padding: '0.4rem 0.65rem',
                      border: '1px solid var(--color-border)',
                      borderRadius: 'var(--radius-sm)',
                      font: 'inherit',
                      fontSize: '0.875rem',
                      color: 'var(--color-text)',
                    }}
                    aria-label="Select date for dose history"
                  />
                </div>
              </div>

              {/* Dose Daily Stats Bar (Clickable Status Filters) */}
              <div className="dose-stats-bar" role="toolbar" aria-label="Filter doses by status">
                <div
                  className={`dose-stat-box ${doseStatusFilter === 'all' ? 'dose-stat-box--active' : ''}`}
                  role="button"
                  tabIndex={0}
                  aria-pressed={doseStatusFilter === 'all'}
                  aria-label={`All Scheduled Doses: ${doseStats.total}`}
                  onClick={() => setDoseStatusFilter('all')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setDoseStatusFilter('all')
                    }
                  }}
                  title="Show all scheduled doses"
                >
                  <div className="dose-stat-num">{doseStats.total}</div>
                  <div className="dose-stat-label">Scheduled Doses</div>
                </div>

                <div
                  className={`dose-stat-box ${doseStatusFilter === 'taken' ? 'dose-stat-box--active' : ''}`}
                  style={{ borderColor: 'var(--color-success)' }}
                  role="button"
                  tabIndex={0}
                  aria-pressed={doseStatusFilter === 'taken'}
                  aria-label={`Filter Taken doses: ${doseStats.taken}`}
                  onClick={() => setDoseStatusFilter((prev) => (prev === 'taken' ? 'all' : 'taken'))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setDoseStatusFilter((prev) => (prev === 'taken' ? 'all' : 'taken'))
                    }
                  }}
                  title="Filter to taken doses (click again to show all)"
                >
                  <div className="dose-stat-num" style={{ color: 'var(--color-success)' }}>
                    {doseStats.taken}
                  </div>
                  <div className="dose-stat-label">Taken</div>
                </div>

                <div
                  className={`dose-stat-box ${doseStatusFilter === 'not_taken' ? 'dose-stat-box--active' : ''}`}
                  style={{ borderColor: 'var(--color-warning)' }}
                  role="button"
                  tabIndex={0}
                  aria-pressed={doseStatusFilter === 'not_taken'}
                  aria-label={`Filter Not taken doses: ${doseStats.notTaken}`}
                  onClick={() => setDoseStatusFilter((prev) => (prev === 'not_taken' ? 'all' : 'not_taken'))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setDoseStatusFilter((prev) => (prev === 'not_taken' ? 'all' : 'not_taken'))
                    }
                  }}
                  title="Filter to not taken doses (click again to show all)"
                >
                  <div className="dose-stat-num" style={{ color: 'var(--color-warning)' }}>
                    {doseStats.notTaken}
                  </div>
                  <div className="dose-stat-label">Not Taken</div>
                </div>

                <div
                  className={`dose-stat-box ${doseStatusFilter === 'unconfirmed' ? 'dose-stat-box--active' : ''}`}
                  style={{ borderColor: doseStats.unconfirmed > 0 ? '#e11d48' : 'var(--color-border)' }}
                  role="button"
                  tabIndex={0}
                  aria-pressed={doseStatusFilter === 'unconfirmed'}
                  aria-label={`Filter Unconfirmed doses: ${doseStats.unconfirmed}`}
                  onClick={() => setDoseStatusFilter((prev) => (prev === 'unconfirmed' ? 'all' : 'unconfirmed'))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setDoseStatusFilter((prev) => (prev === 'unconfirmed' ? 'all' : 'unconfirmed'))
                    }
                  }}
                  title="Filter to unconfirmed doses (click again to show all)"
                >
                  <div className="dose-stat-num" style={{ color: doseStats.unconfirmed > 0 ? '#e11d48' : 'var(--color-text-muted)' }}>
                    {doseStats.unconfirmed}
                  </div>
                  <div className="dose-stat-label">Unconfirmed</div>
                </div>
              </div>

              {/* Active Filter Indicator Bar */}
              {doseStatusFilter !== 'all' && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginTop: '1rem',
                    padding: '0.625rem 0.875rem',
                    background: 'var(--color-primary-soft, rgba(15, 118, 110, 0.08))',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-primary-soft, rgba(15, 118, 110, 0.2))',
                  }}
                >
                  <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--color-primary)' }}>
                    Showing {doseStatusFilter === 'taken' ? 'Taken' : doseStatusFilter === 'not_taken' ? 'Not Taken' : 'Unconfirmed'} doses ({displayedDoses.length} of {dailyDoses.length})
                  </span>
                  <Button variant="secondary" className="btn-sm" onClick={() => setDoseStatusFilter('all')}>
                    Show all doses
                  </Button>
                </div>
              )}

              {/* Zero Schedules State */}
              {schedules.length === 0 && (
                <EmptyState>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', padding: '1.5rem 0' }}>
                    <div
                      style={{
                        width: '52px',
                        height: '52px',
                        borderRadius: '50%',
                        background: 'var(--color-primary-soft)',
                        display: 'grid',
                        placeItems: 'center',
                        color: 'var(--color-primary)',
                      }}
                    >
                      <Bell size={26} aria-hidden="true" />
                    </div>
                    <h3 style={{ margin: 0, color: 'var(--color-text)', fontSize: '1.25rem' }}>
                      No reminder schedules set yet
                    </h3>
                    <p style={{ margin: 0, color: 'var(--color-text-muted)', maxWidth: '420px', textAlign: 'center' }}>
                      Set up reminder times for your active medications to see your daily dose checklist and track what you take.
                    </p>
                    <Button icon={Plus} onClick={() => handleOpenAddSchedule()} style={{ marginTop: '0.5rem' }}>
                      Add your first schedule
                    </Button>
                  </div>
                </EmptyState>
              )}

              {/* Schedules Exist But None on Selected Day of Week */}
              {schedules.length > 0 && dailyDoses.length === 0 && (
                <EmptyState>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem', padding: '1.5rem 0' }}>
                    <h3 style={{ margin: 0, color: 'var(--color-text)' }}>
                      No doses scheduled for {formatDateHuman(selectedDate)}
                    </h3>
                    <p style={{ margin: 0, color: 'var(--color-text-muted)' }}>
                      None of your {schedules.length} reminder schedules are configured for this day of the week.
                    </p>
                    <Button variant="secondary" onClick={() => setActiveTab('schedules')}>
                      Manage Schedules
                    </Button>
                  </div>
                </EmptyState>
              )}

              {/* Filter active but no matching doses */}
              {dailyDoses.length > 0 && displayedDoses.length === 0 && doseStatusFilter !== 'all' && (
                <EmptyState>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem', padding: '1.5rem 0' }}>
                    <h3 style={{ margin: 0, color: 'var(--color-text)' }}>
                      No {doseStatusFilter === 'taken' ? 'taken' : doseStatusFilter === 'not_taken' ? 'not taken' : 'unconfirmed'} doses found for {formatDateHuman(selectedDate)}
                    </h3>
                    <p style={{ margin: 0, color: 'var(--color-text-muted)' }}>
                      You have {dailyDoses.length} scheduled dose(s) in total for this date.
                    </p>
                    <Button variant="secondary" onClick={() => setDoseStatusFilter('all')}>
                      Show all scheduled doses
                    </Button>
                  </div>
                </EmptyState>
              )}

              {/* Doses List for Selected Date */}
              {displayedDoses.length > 0 && (
                <div className="dose-cards-list">
                  {displayedDoses.map((doseItem) => {
                    const { schedule, medication, log, status, snoozeInfo } = doseItem
                    const doseKey = `${schedule.id}_${selectedDate}`
                    const isProcessing = processingDoseKey === doseKey

                    return (
                      <article key={schedule.id} className={`dose-card dose-card--${status}`}>
                        <div className="dose-card-header">
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                            <span className="icon-badge" aria-hidden="true" style={{ marginTop: '2px' }}>
                              <Pill size={20} />
                            </span>
                            <div>
                              <h3 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 700, color: 'var(--color-text)' }}>
                                {medication?.name || 'Unnamed medication'}
                              </h3>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.25rem', fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
                                {medication?.dosage && <span>{medication.dosage}</span>}
                                {medication?.instructions && <span>• {medication.instructions}</span>}
                              </div>
                            </div>
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.35rem' }}>
                            <div className="dose-time-badge">
                              <Clock size={15} aria-hidden="true" />
                              <span>{formatTime12Hour(schedule.reminder_time)}</span>
                            </div>

                            {/* Status Badges */}
                            {status === 'taken' && (
                              <Badge variant="success">
                                <Check size={13} style={{ marginRight: '3px' }} aria-hidden="true" />
                                Taken
                              </Badge>
                            )}
                            {status === 'not_taken' && (
                              <Badge variant="warning">
                                <XCircle size={13} style={{ marginRight: '3px' }} aria-hidden="true" />
                                Not taken
                              </Badge>
                            )}
                            {status === 'unconfirmed' && (
                              <Badge variant="error">
                                <AlertTriangle size={13} style={{ marginRight: '3px' }} aria-hidden="true" />
                                Unconfirmed
                              </Badge>
                            )}
                            {status === 'upcoming' && (
                              <Badge variant="info">
                                Scheduled
                              </Badge>
                            )}
                          </div>
                        </div>

                        {/* Dose Timestamp & Snooze Details */}
                        <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)', marginTop: '0.25rem' }}>
                          {status === 'taken' && log?.taken_at && (
                            <span style={{ color: 'var(--color-success-text)' }}>
                              Marked taken at {new Date(log.taken_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}
                          {status === 'not_taken' && log?.responded_at && (
                            <span style={{ color: 'var(--color-warning-text)' }}>
                              Marked not taken at {new Date(log.responded_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}
                          {status === 'unconfirmed' && (
                            <span style={{ color: '#be123c', fontWeight: 600 }}>
                              Past scheduled time — no response recorded yet.
                            </span>
                          )}
                          {snoozeInfo && (
                            <div style={{ marginTop: '0.2rem', color: 'var(--color-primary-dark)', fontWeight: 600 }}>
                              <Clock size={13} style={{ verticalAlign: 'text-bottom', marginRight: '4px' }} />
                              Reminder postponed until {new Date(snoozeInfo.snoozedUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                          )}
                        </div>

                        {/* Dose Action Buttons */}
                        <div className="dose-card-actions">
                          {status !== 'taken' && (
                            <Button
                              variant="primary"
                              icon={Check}
                              disabled={isProcessing}
                              onClick={() => handleRecordDose(doseItem, 'taken')}
                              style={{ minHeight: '38px', padding: '0.4rem 0.95rem', fontSize: '0.875rem' }}
                            >
                              {isProcessing ? 'Saving…' : 'Mark Taken'}
                            </Button>
                          )}

                          {status !== 'not_taken' && (
                            <Button
                              variant="secondary"
                              icon={XCircle}
                              disabled={isProcessing}
                              onClick={() => handleRecordDose(doseItem, 'not_taken')}
                              style={{ minHeight: '38px', padding: '0.4rem 0.95rem', fontSize: '0.875rem' }}
                            >
                              {isProcessing ? 'Saving…' : 'Not taken'}
                            </Button>
                          )}

                          {status !== 'taken' && isSelectedDateToday && (
                            <Button
                              variant="ghost"
                              icon={Clock}
                              disabled={isProcessing}
                              onClick={() => handleSnoozeDose(doseItem, 10)}
                              style={{ minHeight: '38px', padding: '0.4rem 0.85rem', fontSize: '0.875rem' }}
                            >
                              Remind me later (10m)
                            </Button>
                          )}

                          {status === 'taken' && (
                            <Button
                              variant="ghost"
                              icon={RotateCcw}
                              disabled={isProcessing}
                              onClick={() => handleRecordDose(doseItem, 'not_taken')}
                              style={{ minHeight: '38px', padding: '0.4rem 0.85rem', fontSize: '0.875rem', color: 'var(--color-text-muted)' }}
                            >
                              Change to Not taken
                            </Button>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* ════════════════════════════════════════════════════════════════════════
              TAB 2: MY MEDICINES LIST (Existing Complete CRUD)
          ════════════════════════════════════════════════════════════════════════ */}
          {activeTab === 'medicines' && (
            <div>
              {/* Filter Pills with accurate counts */}
              <div className="medicine-filter-pills" role="tablist" aria-label="Filter medications by status">
                <button
                  type="button"
                  role="tab"
                  aria-selected={medFilter === 'all'}
                  className={`medicine-filter-pill ${medFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setMedFilter('all')}
                >
                  <span>All</span>
                  <span className="pill-count">{allMedsCount}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={medFilter === 'current'}
                  className={`medicine-filter-pill ${medFilter === 'current' ? 'active' : ''}`}
                  onClick={() => setMedFilter('current')}
                >
                  <span>Currently taking</span>
                  <span className="pill-count">{currentMedsCount}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={medFilter === 'stopped'}
                  className={`medicine-filter-pill ${medFilter === 'stopped' ? 'active' : ''}`}
                  onClick={() => setMedFilter('stopped')}
                >
                  <span>Stopped / Past</span>
                  <span className="pill-count">{stoppedMedsCount}</span>
                </button>
              </div>

              {/* Empty State: Zero medicines */}
              {medications.length === 0 && (
                <EmptyState>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', padding: '1.5rem 0' }}>
                    <div
                      style={{
                        width: '52px',
                        height: '52px',
                        borderRadius: '50%',
                        background: 'var(--color-primary-soft)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--color-primary)',
                      }}
                    >
                      <Pill size={28} aria-hidden="true" />
                    </div>
                    <h3 style={{ margin: 0, color: 'var(--color-text)', fontSize: '1.25rem' }}>
                      No medicines added yet
                    </h3>
                    <p style={{ margin: 0, color: 'var(--color-text-muted)', maxWidth: '420px', textAlign: 'center' }}>
                      Keep your medicines organized in one place to easily share with your healthcare team.
                    </p>
                    <Button icon={Plus} onClick={handleOpenAddMed} style={{ marginTop: '0.5rem' }}>
                      Add a medicine
                    </Button>
                  </div>
                </EmptyState>
              )}

              {/* Empty Filter State */}
              {medications.length > 0 && filteredMedications.length === 0 && (
                <EmptyState>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem', padding: '1.25rem 0' }}>
                    <h3 style={{ margin: 0, color: 'var(--color-text)' }}>
                      {medFilter === 'current' ? 'No currently active medicines' : 'No stopped or past medicines'}
                    </h3>
                    <p style={{ margin: 0, color: 'var(--color-text-muted)' }}>
                      {medFilter === 'current'
                        ? `You have ${stoppedMedsCount} medicine(s) in your stopped list.`
                        : `All ${currentMedsCount} medicine(s) are currently marked as active.`}
                    </p>
                    <Button variant="secondary" onClick={() => setMedFilter('all')}>
                      View all medicines ({allMedsCount})
                    </Button>
                  </div>
                </EmptyState>
              )}

              {/* Medications Grid */}
              {filteredMedications.length > 0 && (
                <div className="medications-grid">
                  {filteredMedications.map((med) => {
                    const isCurrent = Boolean(med.is_current)
                    return (
                      <article
                        key={med.id}
                        className={`medication-card ${!isCurrent ? 'medication-card--stopped' : ''}`}
                        aria-label={`Medication: ${med.name}`}
                      >
                        <div className="medication-card-header">
                          <div className="medication-title-group">
                            <span className="icon-badge" aria-hidden="true">
                              <Pill size={22} />
                            </span>
                            <div>
                              <h3 className="medication-name">{med.name}</h3>
                              <div style={{ marginTop: '0.2rem' }}>
                                {isCurrent ? (
                                  <Badge variant="success">Currently taking</Badge>
                                ) : (
                                  <Badge variant="neutral">Stopped / Past</Badge>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="medication-actions">
                            <button
                              type="button"
                              className="icon-button"
                              onClick={() => handleOpenEditMed(med)}
                              title={`Edit ${med.name}`}
                              aria-label={`Edit ${med.name}`}
                            >
                              <Edit3 size={18} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="icon-button"
                              onClick={() => setDeleteMedTarget(med)}
                              title={`Delete ${med.name}`}
                              aria-label={`Delete ${med.name}`}
                              style={{ color: 'var(--color-error)' }}
                            >
                              <Trash2 size={18} aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <div className="medication-details-list">
                          {med.dosage && (
                            <div className="medication-detail-item">
                              <span className="medication-detail-label">Dosage:</span>
                              <span className="medication-detail-value">{med.dosage}</span>
                            </div>
                          )}

                          {med.frequency && (
                            <div className="medication-detail-item">
                              <span className="medication-detail-label">Frequency:</span>
                              <span className="medication-detail-value">{med.frequency}</span>
                            </div>
                          )}

                          {med.instructions && (
                            <div className="medication-detail-item">
                              <span className="medication-detail-label">Instructions:</span>
                              <span className="medication-detail-value">{med.instructions}</span>
                            </div>
                          )}

                          {(med.start_date || med.end_date) && (
                            <div className="medication-detail-item">
                              <span className="medication-detail-label">
                                <Calendar size={14} style={{ verticalAlign: 'text-bottom', marginRight: '4px' }} aria-hidden="true" />
                                Dates:
                              </span>
                              <span className="medication-detail-value">
                                {med.start_date ? formatDate(med.start_date) : 'Started date not set'}
                                {' → '}
                                {med.end_date ? formatDate(med.end_date) : isCurrent ? 'Present' : 'Ended'}
                              </span>
                            </div>
                          )}

                          {med.notes && (
                            <div>
                              <div className="medication-detail-label" style={{ marginBottom: '0.2rem' }}>
                                <FileText size={14} style={{ verticalAlign: 'text-bottom', marginRight: '4px' }} aria-hidden="true" />
                                Notes:
                              </div>
                              <div className="medication-notes-box">{med.notes}</div>
                            </div>
                          )}
                        </div>

                        <div className="medication-card-footer">
                          <span className="medication-updated-at">
                            {med.updated_at ? `Updated ${formatRelativeUpdated(med.updated_at)}` : ''}
                          </span>

                          <div style={{ display: 'flex', gap: '0.4rem' }}>
                            {isCurrent && (
                              <Button
                                variant="ghost"
                                icon={Bell}
                                onClick={() => handleOpenAddSchedule(med.id)}
                                style={{ minHeight: '38px', padding: '0.4rem 0.75rem', fontSize: '0.875rem' }}
                                title="Add reminder schedule for this medicine"
                              >
                                Set reminder
                              </Button>
                            )}

                            {isCurrent ? (
                              <Button
                                variant="secondary"
                                icon={PowerOff}
                                onClick={() => setStopTarget(med)}
                                style={{ minHeight: '38px', padding: '0.4rem 0.85rem', fontSize: '0.875rem' }}
                              >
                                Mark as stopped
                              </Button>
                            ) : (
                              <Button
                                variant="secondary"
                                icon={RotateCcw}
                                onClick={() => setResumeTarget(med)}
                                style={{ minHeight: '38px', padding: '0.4rem 0.85rem', fontSize: '0.875rem' }}
                              >
                                Resume taking
                              </Button>
                            )}
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* ════════════════════════════════════════════════════════════════════════
              TAB 3: REMINDER SCHEDULES
          ════════════════════════════════════════════════════════════════════════ */}
          {activeTab === 'schedules' && (
            <div>
              {/* Notification Preferences Card */}
              <div style={{ marginBottom: '1.5rem' }}>
                <Card title="Notification Settings" icon={Bell}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
                    <div>
                      <p style={{ margin: 0, fontWeight: 600, color: 'var(--color-text)' }}>
                        Browser Notifications Status:{' '}
                        <Badge variant={notifPermission === 'granted' ? 'success' : notifPermission === 'denied' ? 'error' : 'neutral'}>
                          {notifPermission === 'granted' ? 'Enabled' : notifPermission === 'denied' ? 'Blocked' : 'Not configured'}
                        </Badge>
                      </p>
                      <p style={{ margin: '0.25rem 0 0', fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
                        Default time zone: <strong>{DEFAULT_TIMEZONE}</strong> (India Standard Time, UTC+5:30).
                      </p>
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                      {notifPermission !== 'granted' && notifPermission !== 'denied' && (
                        <Button
                          variant="primary"
                          icon={Bell}
                          disabled={pushLoading}
                          onClick={handleEnableNotifications}
                        >
                          {pushLoading ? 'Enabling…' : 'Enable Notifications'}
                        </Button>
                      )}

                      {notifPermission === 'granted' && (
                        <>
                          {pushSubscribed ? (
                            <>
                              <Badge variant="success">Closed-App Push Active</Badge>
                              <Button
                                variant="secondary"
                                disabled={pushLoading}
                                onClick={handleDisablePush}
                                style={{ fontSize: '0.8125rem', padding: '0.35rem 0.75rem' }}
                              >
                                {pushLoading ? 'Updating…' : 'Disable Push on this device'}
                              </Button>
                            </>
                          ) : pushSupported ? (
                            <Button
                              variant="secondary"
                              icon={Bell}
                              disabled={pushLoading}
                              onClick={handleEnableNotifications}
                              style={{ fontSize: '0.8125rem', padding: '0.35rem 0.75rem' }}
                            >
                              {pushLoading ? 'Registering…' : 'Register for Closed-App Push'}
                            </Button>
                          ) : (
                            <Badge variant="neutral">Web Push Unsupported</Badge>
                          )}
                        </>
                      )}

                      {notifPermission === 'denied' && (
                        <Badge variant="warning">Notifications Blocked in Browser</Badge>
                      )}

                      <Button
                        variant="secondary"
                        icon={Volume2}
                        disabled={testingSound}
                        onClick={handleTestReminderSound}
                      >
                        {testingSound ? 'Playing sound…' : 'Test reminder sound'}
                      </Button>
                    </div>
                  </div>

                  {soundFeedback && (
                    <div style={{ marginTop: '0.875rem' }}>
                      <Notice variant={soundFeedback.variant} title="Reminder Sound Test">
                        {soundFeedback.message}
                      </Notice>
                    </div>
                  )}

                  <div style={{ marginTop: '0.75rem', fontSize: '0.8125rem', color: 'var(--color-text-muted)', lineHeight: '1.4' }}>
                    <div>
                      In-app reminder sounds play while HealBuddy is active in an open tab. Web sounds follow your system media volume and cannot bypass hardware mute switches.
                    </div>
                    <div style={{ marginTop: '0.25rem' }}>
                      <strong>Delivery Notice:</strong> Closed-app push reminders rely on your device network connection and browser push services. Reminders cannot be displayed if the device is powered off, offline, or set to Do Not Disturb.
                    </div>
                  </div>
                </Card>
              </div>

              {/* Zero Schedules State */}
              {schedules.length === 0 && (
                <EmptyState>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', padding: '1.5rem 0' }}>
                    <div
                      style={{
                        width: '52px',
                        height: '52px',
                        borderRadius: '50%',
                        background: 'var(--color-primary-soft)',
                        display: 'grid',
                        placeItems: 'center',
                        color: 'var(--color-primary)',
                      }}
                    >
                      <Bell size={26} aria-hidden="true" />
                    </div>
                    <h3 style={{ margin: 0, color: 'var(--color-text)', fontSize: '1.25rem' }}>
                      No reminder schedules created yet
                    </h3>
                    <p style={{ margin: 0, color: 'var(--color-text-muted)', maxWidth: '420px', textAlign: 'center' }}>
                      Create schedules to receive reminders for your medicines at your preferred times and days of the week.
                    </p>
                    <Button icon={Plus} onClick={() => handleOpenAddSchedule()} style={{ marginTop: '0.5rem' }}>
                      Add a reminder schedule
                    </Button>
                  </div>
                </EmptyState>
              )}

              {/* Schedules Grid */}
              {schedules.length > 0 && (
                <div className="medications-grid">
                  {schedules.map((sched) => {
                    const med = medications.find((m) => m.id === sched.medication_id)
                    const days = Array.isArray(sched.days_of_week) ? sched.days_of_week : []

                    return (
                      <article
                        key={sched.id}
                        className={`schedule-card ${!sched.enabled ? 'schedule-card--disabled' : ''}`}
                      >
                        <div className="schedule-card-header">
                          <div>
                            <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-primary)', textTransform: 'uppercase' }}>
                              Medication
                            </span>
                            <h3 style={{ margin: '0.1rem 0 0', fontSize: '1.2rem', fontWeight: 700, color: 'var(--color-text)' }}>
                              {med?.name || 'Unknown medication'}
                            </h3>
                            {med?.dosage && (
                              <span style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
                                {med.dosage}
                              </span>
                            )}
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                            <button
                              type="button"
                              className="icon-button"
                              onClick={() => handleOpenEditSchedule(sched)}
                              title="Edit schedule"
                              aria-label="Edit schedule"
                            >
                              <Edit3 size={18} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="icon-button"
                              onClick={() => setDeleteScheduleTarget(sched)}
                              title="Delete schedule"
                              aria-label="Delete schedule"
                              style={{ color: 'var(--color-error)' }}
                            >
                              <Trash2 size={18} aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <div style={{ margin: '0.75rem 0' }}>
                          <div className="schedule-time-display">
                            <Clock size={20} style={{ verticalAlign: 'text-bottom', marginRight: '6px', color: 'var(--color-primary)' }} aria-hidden="true" />
                            {formatTime12Hour(sched.reminder_time)}
                          </div>

                          <div style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '0.35rem' }}>
                            {formatDaysOfWeek(days)}
                          </div>

                          <div className="days-pills-row">
                            {DAYS_OF_WEEK.map((d) => (
                              <span key={d.id} className={`day-pill ${days.includes(d.id) ? 'active' : ''}`}>
                                {d.short}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div style={{ marginTop: 'auto', paddingTop: '0.75rem', borderTop: '1px solid var(--color-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                          <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                            Timezone: {sched.timezone || DEFAULT_TIMEZONE}
                          </span>

                          <Button
                            variant={sched.enabled ? 'secondary' : 'primary'}
                            onClick={() => handleToggleScheduleEnabled(sched)}
                            style={{ minHeight: '34px', padding: '0.3rem 0.75rem', fontSize: '0.8125rem' }}
                          >
                            {sched.enabled ? 'Disable' : 'Enable'}
                          </Button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* ════════════════════════════════════════════════════════════════════════
          MODAL: ADD / EDIT MEDICINE
      ════════════════════════════════════════════════════════════════════════ */}
      <Modal
        isOpen={medModalOpen}
        onClose={handleCloseMedModal}
        title={editingMed ? 'Edit medicine record' : 'Add a medicine'}
        footer={
          <>
            <Button variant="secondary" onClick={handleCloseMedModal} disabled={medSaving}>
              Cancel
            </Button>
            <Button
              icon={medSaving ? null : editingMed ? Check : Plus}
              onClick={handleSaveMedSubmit}
              disabled={medSaving}
            >
              {medSaving ? 'Saving…' : editingMed ? 'Save changes' : 'Add medicine'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveMedSubmit} className="form-stack" noValidate>
          {medSaveError && (
            <Notice variant="warning" role="alert">
              {medSaveError}
            </Notice>
          )}

          <Input
            label="Medicine name"
            id="medicine-name-input"
            required
            placeholder="e.g. Metformin, Lisinopril, Atorvastatin"
            value={medFormData.name}
            onChange={(e) => {
              setMedFormData((prev) => ({ ...prev, name: e.target.value }))
              if (medFormErrors.name) setMedFormErrors((prev) => ({ ...prev, name: null }))
            }}
            error={medFormErrors.name}
            hint="Enter the generic or brand name"
          />

          <div className="form-grid">
            <Input
              label="Dosage (optional)"
              id="medicine-dosage-input"
              placeholder="e.g. 500 mg, 1 tablet, 10 ml"
              value={medFormData.dosage}
              onChange={(e) => setMedFormData((prev) => ({ ...prev, dosage: e.target.value }))}
            />
            <Input
              label="Frequency (optional)"
              id="medicine-frequency-input"
              placeholder="e.g. Once daily, Twice a day with meals"
              value={medFormData.frequency}
              onChange={(e) => setMedFormData((prev) => ({ ...prev, frequency: e.target.value }))}
            />
          </div>

          <Input
            label="Instructions (optional)"
            id="medicine-instructions-input"
            placeholder="e.g. Take with a glass of water after breakfast"
            value={medFormData.instructions}
            onChange={(e) => setMedFormData((prev) => ({ ...prev, instructions: e.target.value }))}
          />

          <div className="form-grid">
            <Input
              label="Start date (optional)"
              id="medicine-start-date-input"
              type="date"
              value={medFormData.start_date}
              onChange={(e) => setMedFormData((prev) => ({ ...prev, start_date: e.target.value }))}
            />
            <Input
              label="End date (optional)"
              id="medicine-end-date-input"
              type="date"
              value={medFormData.end_date}
              onChange={(e) => {
                setMedFormData((prev) => ({ ...prev, end_date: e.target.value }))
                if (medFormErrors.end_date) setMedFormErrors((prev) => ({ ...prev, end_date: null }))
              }}
              error={medFormErrors.end_date}
              hint="Leave blank if currently ongoing"
            />
          </div>

          <div className="field">
            <span className="field-label">Status</span>
            <div className="choice-options">
              <label className="choice" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={medFormData.is_current}
                  onChange={(e) => setMedFormData((prev) => ({ ...prev, is_current: e.target.checked }))}
                />
                <div>
                  <strong>Currently taking this medicine</strong>
                  <small>Uncheck if this is a past or completed medication</small>
                </div>
              </label>
            </div>
          </div>

          <Input
            as="textarea"
            label="Notes (optional)"
            id="medicine-notes-input"
            placeholder="e.g. Prescribed by Dr. Sharma. Avoid taking with grapefruit juice."
            value={medFormData.notes}
            onChange={(e) => setMedFormData((prev) => ({ ...prev, notes: e.target.value }))}
            rows={3}
          />
        </form>
      </Modal>

      {/* ════════════════════════════════════════════════════════════════════════
          MODAL: ADD / EDIT REMINDER SCHEDULE
      ════════════════════════════════════════════════════════════════════════ */}
      <Modal
        isOpen={scheduleModalOpen}
        onClose={() => !scheduleSaving && setScheduleModalOpen(false)}
        title={editingSchedule ? 'Edit reminder schedule' : 'Add reminder schedule'}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setScheduleModalOpen(false)}
              disabled={scheduleSaving}
            >
              Cancel
            </Button>
            <Button
              icon={scheduleSaving ? null : editingSchedule ? Check : Plus}
              onClick={handleSaveScheduleSubmit}
              disabled={scheduleSaving}
            >
              {scheduleSaving ? 'Saving…' : editingSchedule ? 'Save schedule' : 'Create schedule'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveScheduleSubmit} className="form-stack" noValidate>
          {scheduleSaveError && (
            <Notice variant="warning" role="alert">
              {scheduleSaveError}
            </Notice>
          )}

          {/* Medication Selector (Only user's current medicines) */}
          <div className="field">
            <label htmlFor="schedule-med-select" className="field-label">
              Medicine (required)
            </label>
            <select
              id="schedule-med-select"
              className="field-control"
              value={scheduleFormData.medication_id}
              onChange={(e) => {
                setScheduleFormData((prev) => ({ ...prev, medication_id: e.target.value }))
                if (scheduleFormErrors.medication_id) {
                  setScheduleFormErrors((prev) => ({ ...prev, medication_id: null }))
                }
              }}
              aria-invalid={scheduleFormErrors.medication_id ? true : undefined}
            >
              <option value="">-- Choose one of your current medicines --</option>
              {currentMeds.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {m.dosage ? `(${m.dosage})` : ''}
                </option>
              ))}
            </select>
            {scheduleFormErrors.medication_id && (
              <p className="field-error" role="alert">
                {scheduleFormErrors.medication_id}
              </p>
            )}
            {currentMeds.length === 0 && (
              <p className="field-hint" style={{ color: 'var(--color-warning-text)' }}>
                You have no active medicines. Please add or resume a medicine first.
              </p>
            )}
          </div>

          {/* Reminder Time Picker */}
          <Input
            label="Reminder time"
            id="schedule-time-input"
            type="time"
            required
            value={scheduleFormData.reminder_time}
            onChange={(e) => {
              setScheduleFormData((prev) => ({ ...prev, reminder_time: e.target.value }))
              if (scheduleFormErrors.reminder_time) {
                setScheduleFormErrors((prev) => ({ ...prev, reminder_time: null }))
              }
            }}
            error={scheduleFormErrors.reminder_time}
            hint="Select the time you wish to be reminded each scheduled day."
          />

          {/* Days of the Week Selector */}
          <div className="field">
            <span className="field-label">Days of the week</span>
            <div className="days-selector-group">
              {DAYS_OF_WEEK.map((d) => {
                const isSelected = (scheduleFormData.days_of_week || []).includes(d.id)
                return (
                  <button
                    key={d.id}
                    type="button"
                    className={`day-select-btn ${isSelected ? 'selected' : ''}`}
                    onClick={() => handleToggleScheduleDay(d.id)}
                    title={d.name}
                    aria-pressed={isSelected}
                  >
                    {d.short}
                  </button>
                )
              })}
            </div>
            {scheduleFormErrors.days_of_week && (
              <p className="field-error" role="alert" style={{ marginTop: '0.35rem' }}>
                {scheduleFormErrors.days_of_week}
              </p>
            )}
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.4rem' }}>
              <button
                type="button"
                className="btn-ghost"
                style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', border: '1px solid var(--color-border)', borderRadius: '4px', cursor: 'pointer' }}
                onClick={() => setScheduleFormData((prev) => ({ ...prev, days_of_week: [0, 1, 2, 3, 4, 5, 6] }))}
              >
                Select Every Day
              </button>
              <button
                type="button"
                className="btn-ghost"
                style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', border: '1px solid var(--color-border)', borderRadius: '4px', cursor: 'pointer' }}
                onClick={() => setScheduleFormData((prev) => ({ ...prev, days_of_week: [1, 2, 3, 4, 5] }))}
              >
                Select Weekdays
              </button>
            </div>
          </div>

          {/* Time Zone Selection */}
          <div className="field">
            <label htmlFor="schedule-timezone-select" className="field-label">
              Time zone
            </label>
            <select
              id="schedule-timezone-select"
              className="field-control"
              value={scheduleFormData.timezone}
              onChange={(e) => setScheduleFormData((prev) => ({ ...prev, timezone: e.target.value }))}
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </select>
            <p className="field-hint">Defaults to India Standard Time (Asia/Kolkata).</p>
          </div>

          {/* Schedule Enabled Toggle */}
          <div className="field">
            <span className="field-label">Schedule status</span>
            <label className="choice" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={scheduleFormData.enabled}
                onChange={(e) => setScheduleFormData((prev) => ({ ...prev, enabled: e.target.checked }))}
              />
              <div>
                <strong>Enable this reminder schedule</strong>
                <small>Reminders will be generated according to this schedule.</small>
              </div>
            </label>
          </div>
        </form>
      </Modal>

      {/* ════════════════════════════════════════════════════════════════════════
          MODAL: STOP MEDICINE CONFIRMATION
      ════════════════════════════════════════════════════════════════════════ */}
      <Modal
        isOpen={Boolean(stopTarget)}
        onClose={() => !stopping && setStopTarget(null)}
        title="Mark medicine as stopped?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setStopTarget(null)} disabled={stopping}>
              Cancel
            </Button>
            <Button
              variant="primary"
              icon={stopping ? null : PowerOff}
              onClick={handleConfirmStop}
              disabled={stopping}
            >
              {stopping ? 'Updating…' : 'Mark as stopped'}
            </Button>
          </>
        }
      >
        <div className="form-stack">
          {stopError && (
            <Notice variant="warning" role="alert">
              {stopError}
            </Notice>
          )}
          <p style={{ margin: 0 }}>
            Are you sure you want to mark <strong style={{ wordBreak: 'break-word' }}>{stopTarget?.name}</strong> as stopped?
          </p>
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
            {stopTarget?.end_date ? (
              <>The recorded end date of <strong>{formatDate(stopTarget.end_date)}</strong> will be retained.</>
            ) : (
              <>An end date of today will be recorded for this medication.</>
            )}
          </p>
        </div>
      </Modal>

      {/* ════════════════════════════════════════════════════════════════════════
          MODAL: RESUME MEDICINE CONFIRMATION
      ════════════════════════════════════════════════════════════════════════ */}
      <Modal
        isOpen={Boolean(resumeTarget)}
        onClose={() => !resuming && setResumeTarget(null)}
        title="Resume this medicine?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setResumeTarget(null)} disabled={resuming}>
              Cancel
            </Button>
            <Button
              variant="primary"
              icon={resuming ? null : RotateCcw}
              onClick={handleConfirmResume}
              disabled={resuming}
            >
              {resuming ? 'Resuming…' : 'Resume medicine'}
            </Button>
          </>
        }
      >
        <div className="form-stack">
          {resumeError && (
            <Notice variant="warning" role="alert">
              {resumeError}
            </Notice>
          )}
          <p style={{ margin: 0 }}>
            Move <strong style={{ wordBreak: 'break-word' }}>{resumeTarget?.name}</strong> back to your currently taking list?
          </p>
          {resumeTarget?.end_date && (
            <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
              Note: The past completion date ({formatDate(resumeTarget.end_date)}) will be preserved in your medication notes so your history remains intact.
            </p>
          )}
        </div>
      </Modal>

      {/* ════════════════════════════════════════════════════════════════════════
          MODAL: DELETE MEDICINE CONFIRMATION
      ════════════════════════════════════════════════════════════════════════ */}
      <Modal
        isOpen={Boolean(deleteMedTarget)}
        onClose={() => !medDeleting && setDeleteMedTarget(null)}
        title="Delete medicine record?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteMedTarget(null)} disabled={medDeleting}>
              Cancel
            </Button>
            <Button
              variant="danger"
              icon={medDeleting ? null : Trash2}
              onClick={handleConfirmDeleteMed}
              disabled={medDeleting}
            >
              {medDeleting ? 'Deleting…' : 'Delete record'}
            </Button>
          </>
        }
      >
        <div className="form-stack">
          {medDeleteError && (
            <Notice variant="warning" role="alert">
              {medDeleteError}
            </Notice>
          )}
          <p style={{ margin: 0 }}>
            Are you sure you want to permanently delete{' '}
            <strong style={{ wordBreak: 'break-word' }}>{deleteMedTarget?.name}</strong>?
            This will also remove any reminder schedules associated with this medicine.
          </p>
        </div>
      </Modal>

      {/* ════════════════════════════════════════════════════════════════════════
          MODAL: DELETE SCHEDULE CONFIRMATION
      ════════════════════════════════════════════════════════════════════════ */}
      <Modal
        isOpen={Boolean(deleteScheduleTarget)}
        onClose={() => !scheduleDeleting && setDeleteScheduleTarget(null)}
        title="Delete reminder schedule?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteScheduleTarget(null)} disabled={scheduleDeleting}>
              Cancel
            </Button>
            <Button
              variant="danger"
              icon={scheduleDeleting ? null : Trash2}
              onClick={handleConfirmDeleteSchedule}
              disabled={scheduleDeleting}
            >
              {scheduleDeleting ? 'Deleting…' : 'Delete schedule'}
            </Button>
          </>
        }
      >
        <div className="form-stack">
          {scheduleDeleteError && (
            <Notice variant="warning" role="alert">
              {scheduleDeleteError}
            </Notice>
          )}
          <p style={{ margin: 0 }}>
            Are you sure you want to remove the reminder schedule for{' '}
            <strong>
              {medications.find((m) => m.id === deleteScheduleTarget?.medication_id)?.name || 'this medication'}
            </strong>{' '}
            at <strong>{formatTime12Hour(deleteScheduleTarget?.reminder_time)}</strong>?
          </p>
        </div>
      </Modal>
    </div>
  )
}
