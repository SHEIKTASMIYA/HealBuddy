/**
 * HealBuddy Authentication Helpers
 *
 * Provides safe, user-friendly input validation, error mapping, and signup outcome
 * handling for Supabase Auth workflows. Never exposes internal tokens, passwords,
 * or raw server stack traces.
 */

/**
 * Validates signup form input on the client before network dispatch.
 *
 * @param {object} params
 * @param {string} [params.name]
 * @param {string} [params.email]
 * @param {string} [params.password]
 * @returns {{ isValid: boolean, error?: string }}
 */
export function validateSignupInput({ name = '', email = '', password = '' } = {}) {
  const trimmedName = typeof name === 'string' ? name.trim() : ''
  const trimmedEmail = typeof email === 'string' ? email.trim() : ''

  if (!trimmedName) {
    return { isValid: false, error: 'Please enter your full name.' }
  }

  if (!trimmedEmail) {
    return { isValid: false, error: 'Please enter your email address.' }
  }

  // Basic email pattern check
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!emailRegex.test(trimmedEmail)) {
    return { isValid: false, error: 'Please enter a valid email address.' }
  }

  if (!password || typeof password !== 'string' || password.length < 8) {
    return { isValid: false, error: 'Your password must be at least 8 characters long.' }
  }

  return { isValid: true }
}

/**
 * Maps Supabase Auth errors and network exceptions into clear, friendly messages.
 *
 * @param {string|Error} errorOrMessage
 * @returns {string}
 */
export function friendlyAuthError(errorOrMessage) {
  if (!errorOrMessage) {
    return 'Could not complete your request. Please check your details and try again.'
  }

  const message =
    typeof errorOrMessage === 'string'
      ? errorOrMessage
      : errorOrMessage?.message || ''

  const m = message.toLowerCase()

  // 1. Account already exists
  if (
    m.includes('already registered') ||
    m.includes('already exists') ||
    m.includes('user already exists') ||
    m.includes('duplicate key')
  ) {
    return 'An account with this email address already exists. Try logging in instead.'
  }

  // 2. Password complexity / length
  if (
    (m.includes('password') && (m.includes('characters') || m.includes('short') || m.includes('weak') || m.includes('least'))) ||
    m.includes('pwned')
  ) {
    return 'Your password must be at least 8 characters long.'
  }

  // 3. Email validation
  if (
    m.includes('invalid email') ||
    m.includes('unable to validate email') ||
    m.includes('email address is invalid') ||
    m.includes('invalid format')
  ) {
    return 'Please enter a valid email address.'
  }

  // 4. Rate limits & quotas
  if (
    m.includes('rate limit') ||
    m.includes('too many requests') ||
    m.includes('over_email_send_rate_limit') ||
    m.includes('quota')
  ) {
    return 'Too many signup attempts. Please wait a few minutes before trying again.'
  }

  // 5. Signups disabled on project
  if (
    m.includes('signups not allowed') ||
    m.includes('signup is disabled') ||
    m.includes('not authorized')
  ) {
    return 'Account registration is currently disabled. Please contact support or try again later.'
  }

  // 6. Database / trigger errors during user creation
  if (m.includes('database error') || m.includes('internal server error')) {
    return 'Unable to complete account registration due to a server error. Please try again later.'
  }

  // 7. Network / connection drop
  if (
    m.includes('network') ||
    m.includes('fetch') ||
    m.includes('failed to fetch') ||
    m.includes('offline') ||
    m.includes('connection')
  ) {
    return 'Could not reach the server. Check your internet connection and try again.'
  }

  // Safe default fallback that does not leak private internal details
  return 'Could not create your account. Please check your details and try again.'
}

/**
 * Evaluates the response of supabase.auth.signUp to determine the next application state.
 * Detects duplicate accounts masked by Supabase's anti-enumeration identity array.
 *
 * @param {object} params
 * @param {object} [params.signUpData] - The { data: { user, session } } returned by Supabase
 * @param {object} [params.signUpError] - The error returned by Supabase
 * @returns {{ outcome: 'error'|'duplicate'|'authenticated'|'confirmation_required', error?: string, user?: object, session?: object }}
 */
export function evaluateSignupResponse({ signUpData = null, signUpError = null } = {}) {
  if (signUpError) {
    return {
      outcome: 'error',
      error: friendlyAuthError(signUpError),
    }
  }

  const user = signUpData?.user
  const session = signUpData?.session

  // In Supabase Auth, when email confirmation is enabled, registering an already-registered
  // email returns an empty identities array to prevent user enumeration.
  if (user && Array.isArray(user.identities) && user.identities.length === 0) {
    return {
      outcome: 'duplicate',
      error: 'An account with this email address already exists. Try logging in instead.',
    }
  }

  // If a session is returned immediately (e.g. email confirmations disabled or auto-confirm enabled)
  if (session && user) {
    return {
      outcome: 'authenticated',
      user,
      session,
    }
  }

  // If user is returned without an active session, confirmation email was sent
  if (user) {
    return {
      outcome: 'confirmation_required',
      user,
    }
  }

  return {
    outcome: 'error',
    error: 'Could not complete registration. Please try again.',
  }
}

export const DEFAULT_DEMO_EMAIL = 'sheiktasmiya9391@gmail.com'
export const DEFAULT_DEMO_PASSWORD = '12345678'

/**
 * Resolves the demo account credentials, allowing build-time VITE_DEMO_* overrides
 * while defaulting to the pre-configured hackathon demo account.
 *
 * @param {object} [env]
 * @returns {{ email: string, password: string }}
 */
export function getDemoCredentials(env = {}) {
  const email =
    typeof env?.VITE_DEMO_EMAIL === 'string' && env.VITE_DEMO_EMAIL.trim()
      ? env.VITE_DEMO_EMAIL.trim()
      : DEFAULT_DEMO_EMAIL
  const password =
    typeof env?.VITE_DEMO_PASSWORD === 'string' && env.VITE_DEMO_PASSWORD
      ? env.VITE_DEMO_PASSWORD
      : DEFAULT_DEMO_PASSWORD

  return { email, password }
}

/**
 * Checks whether the Supabase client is configured with real (non-placeholder) values.
 *
 * @param {object} [params]
 * @param {string} [params.supabaseUrl]
 * @param {string} [params.supabaseKey]
 * @returns {boolean}
 */
export function isSupabaseClientConfigured({ supabaseUrl = '', supabaseKey = '' } = {}) {
  const url = typeof supabaseUrl === 'string' ? supabaseUrl.trim() : ''
  const key = typeof supabaseKey === 'string' ? supabaseKey.trim() : ''

  if (!url || !key) return false
  if (url.includes('placeholder.supabase.co')) return false
  if (key.includes('placeholder-')) return false

  return true
}

/**
 * Maps Supabase Auth login errors and network exceptions into clear, friendly messages.
 *
 * @param {string|Error|null} errorOrMessage
 * @param {object} [options]
 * @param {boolean} [options.isDemo]
 * @param {boolean} [options.supabaseConfigured]
 * @returns {string}
 */
export function friendlyLoginError(
  errorOrMessage,
  { isDemo = false, supabaseConfigured = true } = {}
) {
  if (!supabaseConfigured) {
    return isDemo
      ? 'Demo login is unavailable in this build because Supabase environment variables are not configured.'
      : 'Login is unavailable in this build because Supabase environment variables are not configured.'
  }

  if (!errorOrMessage) {
    return isDemo
      ? 'Unable to sign in to the demo account right now. Please try again or log in with your own account.'
      : 'Invalid email or password. Please try again.'
  }

  const message =
    typeof errorOrMessage === 'string'
      ? errorOrMessage
      : errorOrMessage?.message || ''

  const m = message.toLowerCase()

  if (m.includes('invalid login credentials') || m.includes('invalid credentials')) {
    return isDemo
      ? 'The demo account could not be signed in right now. Please try again later or create an account.'
      : 'Incorrect email or password. Please try again.'
  }

  if (m.includes('email not confirmed')) {
    return isDemo
      ? 'The demo account email is not confirmed yet. Please check the account status in Supabase.'
      : 'Your email address has not been confirmed yet. Please check your inbox for the confirmation link.'
  }

  if (m.includes('rate limit') || m.includes('too many requests')) {
    return 'Too many login attempts. Please wait a moment and try again.'
  }

  if (
    m.includes('network') ||
    m.includes('fetch') ||
    m.includes('failed to fetch') ||
    m.includes('load failed') ||
    m.includes('offline')
  ) {
    return 'Could not reach the server. Check your internet connection and try again.'
  }

  return isDemo
    ? 'Unable to sign in to the demo account right now. Please try again or log in with your own account.'
    : 'Invalid email or password. Please try again.'
}

/**
 * Authenticates a user via the existing Supabase Auth client and resolves
 * the post-login destination based on profile completeness.
 *
 * Redirects only after Supabase confirms both user and session.
 *
 * @param {object} params
 * @param {object} params.supabaseClient
 * @param {Function} params.fetchProfileFn
 * @param {Function} params.isProfileCompleteFn
 * @param {string} params.email
 * @param {string} params.password
 * @param {boolean} [params.isDemo]
 * @param {boolean} [params.supabaseConfigured]
 * @returns {Promise<{ ok: boolean, redirectTo?: string, error?: string, user?: object, session?: object }>}
 */
export async function authenticateWithPassword({
  supabaseClient,
  fetchProfileFn,
  isProfileCompleteFn,
  email,
  password,
  isDemo = false,
  supabaseConfigured = true,
}) {
  if (!supabaseConfigured) {
    return {
      ok: false,
      error: friendlyLoginError(null, { isDemo, supabaseConfigured: false }),
    }
  }

  const trimmedEmail = typeof email === 'string' ? email.trim() : ''
  if (!trimmedEmail || !password) {
    return {
      ok: false,
      error: isDemo
        ? 'Demo account credentials are not configured.'
        : 'Please enter both your email address and password.',
    }
  }

  try {
    const { data: signInData, error: signInError } = await supabaseClient.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    })

    if (signInError) {
      return {
        ok: false,
        error: friendlyLoginError(signInError, { isDemo, supabaseConfigured }),
      }
    }

    if (!signInData?.user || !signInData?.session) {
      return {
        ok: false,
        error: 'Authentication did not return an active session. Please try again.',
      }
    }

    let profile = null
    try {
      const profileResult = await fetchProfileFn(signInData.user.id)
      profile = profileResult?.profile ?? null
    } catch {
      profile = null
    }

    const redirectTo = isProfileCompleteFn(profile) ? '/dashboard' : '/profile-setup'

    return {
      ok: true,
      redirectTo,
      user: signInData.user,
      session: signInData.session,
    }
  } catch (err) {
    return {
      ok: false,
      error: friendlyLoginError(err, { isDemo, supabaseConfigured }),
    }
  }
}
