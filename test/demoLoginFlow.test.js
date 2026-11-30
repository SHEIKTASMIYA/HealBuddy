import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  DEFAULT_DEMO_EMAIL,
  DEFAULT_DEMO_PASSWORD,
  getDemoCredentials,
  isSupabaseClientConfigured,
  friendlyLoginError,
  authenticateWithPassword,
} from '../src/lib/authHelpers.js'

test('Demo & Standard Login Authentication Flow Test Suite', async (t) => {
  await t.test('1. Resolves default demo credentials and supports optional env overrides', () => {
    const defaults = getDemoCredentials()
    assert.equal(defaults.email, DEFAULT_DEMO_EMAIL)
    assert.equal(defaults.password, DEFAULT_DEMO_PASSWORD)
    assert.equal(defaults.email, 'sheiktasmiya9391@gmail.com')
    assert.equal(defaults.password, '12345678')

    const overridden = getDemoCredentials({
      VITE_DEMO_EMAIL: ' custom-demo@example.com ',
      VITE_DEMO_PASSWORD: 'custom-password',
    })
    assert.equal(overridden.email, 'custom-demo@example.com')
    assert.equal(overridden.password, 'custom-password')
  })

  await t.test('2. Detects placeholder vs real Supabase client configuration safely', () => {
    assert.equal(isSupabaseClientConfigured({}), false)
    assert.equal(
      isSupabaseClientConfigured({
        supabaseUrl: 'https://placeholder.supabase.co',
        supabaseKey: 'placeholder-key-not-configured',
      }),
      false
    )
    assert.equal(
      isSupabaseClientConfigured({
        supabaseUrl: 'https://demo-project.supabase.co',
        supabaseKey: 'placeholder-key-not-configured',
      }),
      false
    )
    assert.equal(
      isSupabaseClientConfigured({
        supabaseUrl: 'https://demo-project.supabase.co',
        supabaseKey: 'sb_publishable_example_public_key',
      }),
      true
    )
  })

  await t.test('3. Demo login calls Supabase Auth and redirects to /dashboard when profile is complete', async () => {
    let capturedArgs = null
    let fetchedUserId = null

    const mockSupabase = {
      auth: {
        async signInWithPassword(creds) {
          capturedArgs = creds
          return {
            data: {
              user: { id: 'demo-user-id', email: creds.email },
              session: { access_token: 'demo-jwt', refresh_token: 'demo-refresh' },
            },
            error: null,
          }
        },
      },
    }

    const result = await authenticateWithPassword({
      supabaseClient: mockSupabase,
      fetchProfileFn: async (userId) => {
        fetchedUserId = userId
        return { profile: { id: userId, full_name: 'Demo User' }, error: null }
      },
      isProfileCompleteFn: (profile) => Boolean(profile?.full_name),
      ...getDemoCredentials(),
      isDemo: true,
      supabaseConfigured: true,
    })

    assert.equal(capturedArgs.email, 'sheiktasmiya9391@gmail.com')
    assert.equal(capturedArgs.password, '12345678')
    assert.equal(fetchedUserId, 'demo-user-id')
    assert.equal(result.ok, true)
    assert.equal(result.redirectTo, '/dashboard')
    assert.ok(result.session)
  })

  await t.test('4. Redirects to /profile-setup when authenticated user has an incomplete profile', async () => {
    const mockSupabase = {
      auth: {
        async signInWithPassword(creds) {
          return {
            data: {
              user: { id: 'demo-user-id', email: creds.email },
              session: { access_token: 'demo-jwt' },
            },
            error: null,
          }
        },
      },
    }

    const result = await authenticateWithPassword({
      supabaseClient: mockSupabase,
      fetchProfileFn: async () => ({ profile: null, error: null }),
      isProfileCompleteFn: () => false,
      ...getDemoCredentials(),
      isDemo: true,
      supabaseConfigured: true,
    })

    assert.equal(result.ok, true)
    assert.equal(result.redirectTo, '/profile-setup')
  })

  await t.test('5. Never redirects when Supabase returns an auth error or missing session', async () => {
    const failedCredsSupabase = {
      auth: {
        async signInWithPassword() {
          return {
            data: { user: null, session: null },
            error: { message: 'Invalid login credentials' },
          }
        },
      },
    }

    const demoFailed = await authenticateWithPassword({
      supabaseClient: failedCredsSupabase,
      fetchProfileFn: async () => {
        throw new Error('Should not fetch profile after failed signIn')
      },
      isProfileCompleteFn: () => true,
      ...getDemoCredentials(),
      isDemo: true,
      supabaseConfigured: true,
    })

    assert.equal(demoFailed.ok, false)
    assert.equal(demoFailed.redirectTo, undefined)
    assert.match(demoFailed.error, /demo account could not be signed in/i)

    const missingSessionSupabase = {
      auth: {
        async signInWithPassword() {
          return {
            data: { user: { id: 'u1' }, session: null },
            error: null,
          }
        },
      },
    }

    const noSessionResult = await authenticateWithPassword({
      supabaseClient: missingSessionSupabase,
      fetchProfileFn: async () => ({ profile: null }),
      isProfileCompleteFn: () => true,
      ...getDemoCredentials(),
      isDemo: true,
      supabaseConfigured: true,
    })

    assert.equal(noSessionResult.ok, false)
    assert.equal(noSessionResult.redirectTo, undefined)
    assert.match(noSessionResult.error, /active session/i)
  })

  await t.test('6. Handles thrown network exceptions and unconfigured Supabase builds cleanly', async () => {
    const unconfiguredResult = await authenticateWithPassword({
      supabaseClient: {
        auth: {
          async signInWithPassword() {
            throw new Error('Should not call network when unconfigured')
          },
        },
      },
      fetchProfileFn: async () => ({ profile: null }),
      isProfileCompleteFn: () => true,
      ...getDemoCredentials(),
      isDemo: true,
      supabaseConfigured: false,
    })

    assert.equal(unconfiguredResult.ok, false)
    assert.match(unconfiguredResult.error, /supabase environment variables are not configured/i)

    const networkErrorSupabase = {
      auth: {
        async signInWithPassword() {
          throw new TypeError('Failed to fetch')
        },
      },
    }

    const networkResult = await authenticateWithPassword({
      supabaseClient: networkErrorSupabase,
      fetchProfileFn: async () => ({ profile: null }),
      isProfileCompleteFn: () => true,
      ...getDemoCredentials(),
      isDemo: true,
      supabaseConfigured: true,
    })

    assert.equal(networkResult.ok, false)
    assert.match(networkResult.error, /internet connection/i)

    // Standard login error messages remain clean and safe
    assert.match(
      friendlyLoginError('Invalid login credentials', { isDemo: false }),
      /incorrect email or password/i
    )
    assert.match(
      friendlyLoginError('Email not confirmed', { isDemo: false }),
      /not been confirmed/i
    )
  })

  await t.test('7. LoginPage and LandingPage share demoAuth flow, double-click guards, and safe public behavior', () => {
    const loginPagePath = path.join(process.cwd(), 'src', 'pages', 'LoginPage.jsx')
    const landingPagePath = path.join(process.cwd(), 'src', 'pages', 'LandingPage.jsx')
    const demoAuthPath = path.join(process.cwd(), 'src', 'lib', 'demoAuth.js')

    const loginSource = fs.readFileSync(loginPagePath, 'utf8')
    const landingSource = fs.readFileSync(landingPagePath, 'utf8')
    const demoAuthSource = fs.readFileSync(demoAuthPath, 'utf8')

    // LoginPage requirements
    assert.match(loginSource, /Try Demo Account/)
    assert.match(loginSource, /Explore HealBuddy using our demo account\. No registration required\./)
    assert.match(loginSource, /inFlightRef/)
    assert.match(loginSource, /signInToDemoAccount/)
    assert.match(loginSource, /type="submit"/)
    assert.match(loginSource, /to="\/signup"/)

    // LandingPage requirements
    assert.match(landingSource, /What you can do today/)
    assert.match(landingSource, /Demo login for the easy access/)
    assert.match(landingSource, /signInToDemoAccount/)
    assert.match(landingSource, /inFlightRef/)
    // LandingPage must stay public with zero automatic auth check/redirect on mount
    assert.doesNotMatch(landingSource, /getSession|Navigate\s+to=/)

    // Shared demoAuth delegates to real Supabase Auth helper
    assert.match(demoAuthSource, /authenticateWithPassword/)
    assert.match(demoAuthSource, /supabaseClient:\s*supabase/)
  })
})
