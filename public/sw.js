// Service Worker for HealBuddy Medication Reminders & PWA support
const CACHE_NAME = 'healbuddy-v1'

self.addEventListener('install', (event) => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

// Web Push event listener (for server-sent reminders)
self.addEventListener('push', (event) => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch (e) {
    payload = {
      title: 'HealBuddy Reminder',
      body: event.data ? event.data.text() : "It's time to check your medication reminder.",
    }
  }

  // Strictly preserve medical privacy - use generic message
  const title = payload.title || 'HealBuddy Reminder'
  const options = {
    body: payload.body || "It's time to check your medication reminder.",
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    tag: payload.tag || 'medication-reminder',
    renotify: true,
    data: {
      url: payload.url || '/medicines?tab=doses',
      dose: payload.dose || null,
    },
    // Add Taken / Not Taken notification action buttons where supported (e.g. Android Chrome PWA)
    actions: Array.isArray(payload.actions) && payload.actions.length > 0
      ? payload.actions
      : [
          { action: 'taken', title: 'Taken' },
          { action: 'not_taken', title: 'Not Taken' },
        ],
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

/**
 * Broadcasts dose status updates to all active PWA windows/tabs
 * so in-app dose history, today's schedule, and adherence stats update live.
 */
async function notifyClientsOfDoseUpdate(updatePayload) {
  // 1. BroadcastChannel for modern PWA browsers (Android Chrome, etc.)
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel('healbuddy_doses')
      channel.postMessage(updatePayload)
      channel.close()
    } catch {
      // Non-fatal if BroadcastChannel is unsupported or restricted
    }
  }

  // 2. postMessage to all open window clients
  try {
    const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of clientList) {
      client.postMessage(updatePayload)
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Opens or focuses the HealBuddy PWA window to a specific target URL.
 */
async function openOrFocusPwaWindow(targetUrl) {
  const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  for (const client of clientList) {
    if ('focus' in client) {
      await client.focus()
      if ('navigate' in client) {
        await client.navigate(targetUrl)
      }
      return client
    }
  }
  if (self.clients.openWindow) {
    return self.clients.openWindow(targetUrl)
  }
}

/**
 * Builds a deterministic recovery URL for offline or server-rejected actions.
 */
function buildRecoveryUrl(baseUrl, action, doseData, failureReason) {
  const origin = self.location ? self.location.origin : ''
  const url = new URL(baseUrl || '/medicines?tab=doses', origin || 'http://localhost')
  url.searchParams.set('tab', 'doses')
  url.searchParams.set('action', action)
  url.searchParams.set('recovery', '1')
  if (doseData?.schedule_id) {
    url.searchParams.set('schedule_id', doseData.schedule_id)
  }
  if (doseData?.scheduled_for) {
    url.searchParams.set('scheduled_for', doseData.scheduled_for)
  }
  if (failureReason) {
    url.searchParams.set('reason', failureReason)
  }
  return `${url.pathname}${url.search}`
}

/**
 * Handles background dose recording when user clicks "Taken" or "Not Taken" action buttons.
 */
async function handleBackgroundDoseAction(action, doseData, baseTargetUrl) {
  const endpoint = doseData?.endpoint
  const token = doseData?.token

  if (!endpoint || !token) {
    // Missing required action token or endpoint - cannot safely process in background.
    // Open recovery window with authenticated app context.
    const recoveryUrl = buildRecoveryUrl(baseTargetUrl, action, doseData, 'missing_action_token')
    await openOrFocusPwaWindow(recoveryUrl)
    return
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'record_dose',
        status: action,
        schedule_id: doseData.schedule_id,
        scheduled_for: doseData.scheduled_for,
        token: token,
      }),
    })

    if (!response.ok) {
      throw new Error(`HTTP_${response.status}`)
    }

    const data = await response.json()
    if (!data || data.ok !== true) {
      throw new Error(data?.error || 'dose_record_rejected')
    }

    // Success! Show a brief non-identifying confirmation notification
    const confirmBody = action === 'taken' ? 'Dose recorded as Taken.' : 'Dose recorded as Not Taken.'
    await self.registration.showNotification('HealBuddy', {
      body: confirmBody,
      icon: '/favicon.svg',
      badge: '/favicon.svg',
      tag: 'dose-action-confirmation',
      data: { url: '/medicines?tab=doses' },
    })

    // Notify all active PWA clients to refresh dose history and stats live
    await notifyClientsOfDoseUpdate({
      type: 'DOSE_STATUS_UPDATED',
      schedule_id: doseData.schedule_id,
      scheduled_for: doseData.scheduled_for,
      status: action,
    })
  } catch (err) {
    // CRITICAL RECOVERY PATH:
    // If the device is offline or the server rejects the request,
    // NEVER claim that it was saved. Instead, open/focus the PWA window with recovery params
    // so the active user session can record it safely.
    const recoveryUrl = buildRecoveryUrl(baseTargetUrl, action, doseData, 'offline_or_failed')
    await openOrFocusPwaWindow(recoveryUrl)
  }
}

// Handle notification click: either clicking notification body or action buttons
self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const action = event.action // 'taken' | 'not_taken' | '' (clicked body)
  const notifData = event.notification.data || {}
  const targetUrl = notifData.url || '/medicines?tab=doses'
  const doseData = notifData.dose

  // 1. If notification body or generic click (no action button pressed)
  if (!action || (action !== 'taken' && action !== 'not_taken')) {
    event.waitUntil(openOrFocusPwaWindow(targetUrl))
    return
  }

  // 2. Action button clicked ('taken' or 'not_taken')
  event.waitUntil(
    handleBackgroundDoseAction(action, doseData, targetUrl)
  )
})
