// Client-side Web Push subscription helper for HealBuddy.
// Communicates with Supabase using the secure register_push_subscription RPC.
// Never logs or exposes push credentials, auth secrets, or endpoints.

/**
 * Converts a URL-safe Base64 string to a Uint8Array for applicationServerKey.
 */
function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

/**
 * Converts an ArrayBuffer to a Base64 string.
 */
function arrayBufferToBase64(buffer) {
  if (!buffer) return null
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return window.btoa(binary)
}

/**
 * Checks whether Web Push and Service Workers are supported in the current browser.
 */
export function isPushNotificationSupported() {
  if (typeof window === 'undefined') return false
  return Boolean(
    'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window
  )
}

/**
 * Retrieves the current push subscription state for the browser.
 */
export async function getBrowserPushSubscription() {
  if (!isPushNotificationSupported()) {
    return { supported: false, subscribed: false, permission: 'unsupported' }
  }

  const permission = Notification.permission
  try {
    const reg = await navigator.serviceWorker.ready
    const subscription = await reg.pushManager.getSubscription()
    return {
      supported: true,
      subscribed: Boolean(subscription),
      permission,
    }
  } catch {
    return {
      supported: true,
      subscribed: false,
      permission,
    }
  }
}

/**
 * Subscribes the current browser to Web Push notifications and registers
 * the subscription with Supabase via the register_push_subscription RPC.
 *
 * NOTE: Never logs or exposes endpoint, p256dh, or auth values.
 */
export async function subscribeToPushNotifications(supabase, vapidPublicKey) {
  if (!isPushNotificationSupported()) {
    return {
      success: false,
      reason: 'unsupported',
      message: 'Web push notifications are not supported by this browser.',
    }
  }

  // Check or request notification permission
  let permission = Notification.permission
  if (permission === 'default') {
    try {
      permission = await Notification.requestPermission()
    } catch {
      permission = 'denied'
    }
  }

  if (permission !== 'granted') {
    return {
      success: false,
      reason: 'permission_denied',
      message: 'Notification permission was denied in your browser settings.',
    }
  }

  // Verify VAPID public key availability
  const publicKey = vapidPublicKey || import.meta.env.VITE_VAPID_PUBLIC_KEY
  if (!publicKey) {
    return {
      success: false,
      reason: 'vapid_key_missing',
      message: 'Server VAPID public key is not configured. In-app notifications remain active.',
    }
  }

  try {
    const reg = await navigator.serviceWorker.ready

    // Check if an existing subscription exists
    let subscription = await reg.pushManager.getSubscription()

    if (!subscription) {
      const convertedVapidKey = urlBase64ToUint8Array(publicKey)
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: convertedVapidKey,
      })
    }

    if (!subscription) {
      return {
        success: false,
        reason: 'subscription_failed',
        message: 'Could not create push subscription on this device.',
      }
    }

    // Extract encryption keys without exposing or logging them
    const p256dhKey = subscription.getKey ? subscription.getKey('p256dh') : null
    const authSecret = subscription.getKey ? subscription.getKey('auth') : null

    const p256dhBase64 = arrayBufferToBase64(p256dhKey)
    const authBase64 = arrayBufferToBase64(authSecret)

    // Register via RPC on Supabase (never direct INSERT)
    const { error: rpcError } = await supabase.rpc('register_push_subscription', {
      p_endpoint: subscription.endpoint,
      p_p256dh: p256dhBase64,
      p_auth: authBase64,
    })

    if (rpcError) {
      return {
        success: false,
        reason: 'rpc_error',
        message: 'Failed to register notification subscription with server.',
      }
    }

    return {
      success: true,
      message: 'Push notifications registered successfully.',
    }
  } catch (err) {
    return {
      success: false,
      reason: 'error',
      message: err?.message || 'An error occurred while enabling push notifications.',
    }
  }
}

/**
 * Unsubscribes the current device from Web Push notifications and
 * removes the subscription record from Supabase.
 */
export async function unsubscribeFromPushNotifications(supabase) {
  if (!isPushNotificationSupported()) {
    return { success: false, reason: 'unsupported' }
  }

  try {
    const reg = await navigator.serviceWorker.ready
    const subscription = await reg.pushManager.getSubscription()

    if (subscription) {
      const endpoint = subscription.endpoint
      await subscription.unsubscribe()

      // Clean up the subscription from Supabase for the authenticated user
      if (supabase && endpoint) {
        await supabase
          .from('push_subscriptions')
          .delete()
          .eq('endpoint', endpoint)
      }
    }

    return { success: true }
  } catch {
    return { success: false, reason: 'error' }
  }
}
