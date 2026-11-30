import { supabase, isSupabaseConfigured } from './supabase.js'
import { fetchUserProfile, isProfileComplete } from './profile.js'
import {
  authenticateWithPassword,
  friendlyLoginError,
  getDemoCredentials,
} from './authHelpers.js'

/**
 * Authenticates the shared hackathon demo account using the existing
 * Supabase Auth client and returns { ok, redirectTo, error, user, session }.
 */
export async function signInToDemoAccount() {
  const demoCredentials = getDemoCredentials({
    VITE_DEMO_EMAIL: import.meta.env.VITE_DEMO_EMAIL,
    VITE_DEMO_PASSWORD: import.meta.env.VITE_DEMO_PASSWORD,
  })

  try {
    return await authenticateWithPassword({
      supabaseClient: supabase,
      fetchProfileFn: fetchUserProfile,
      isProfileCompleteFn: isProfileComplete,
      email: demoCredentials.email,
      password: demoCredentials.password,
      isDemo: true,
      supabaseConfigured: isSupabaseConfigured,
    })
  } catch (err) {
    return {
      ok: false,
      error: friendlyLoginError(err, {
        isDemo: true,
        supabaseConfigured: isSupabaseConfigured,
      }),
    }
  }
}
