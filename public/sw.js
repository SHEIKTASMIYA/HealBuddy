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
    },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

// Handle notification click to navigate to the dose-tracking screen
self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const targetUrl = event.notification.data?.url || '/medicines?tab=doses'

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            client.focus()
            if ('navigate' in client) {
              client.navigate(targetUrl)
            }
            return
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl)
        }
      })
  )
})
