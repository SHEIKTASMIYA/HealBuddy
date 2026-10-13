import { supabase } from './supabase.js'

/**
 * Checks whether a user profile has all 8 required onboarding fields:
 * Personal details:
 * 1. full_name
 * 2. date_of_birth
 * 3. phone
 * 4. preferred_language
 * 5. account_for (who is this account for: myself / family)
 * Emergency contact:
 * 6. emergency_contact_name
 * 7. emergency_contact_relationship
 * 8. emergency_contact_phone
 */
export function isProfileComplete(profile) {
  if (!profile) return false

  return Boolean(
    profile.full_name?.trim() &&
    profile.date_of_birth &&
    profile.gender?.trim() &&
    profile.phone?.trim() &&
    profile.preferred_language?.trim() &&
    profile.account_for?.trim() &&
    profile.emergency_contact_name?.trim() &&
    profile.emergency_contact_relationship?.trim() &&
    profile.emergency_contact_phone?.trim()
  )
}

/**
 * Fetch profile row from public.profiles for a given user ID.
 */
export async function fetchUserProfile(userId) {
  if (!userId) return { profile: null, error: null }

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()

    return { profile: data, error }
  } catch (err) {
    return { profile: null, error: err }
  }
}

/**
 * Attempt to save onboarding / profile fields to public.profiles.
 */
export async function saveUserProfile(userId, data) {
  if (!userId) return { data: null, error: new Error('User ID is required') }

  try {
    const payload = {
      id: userId,
      full_name: data.full_name?.trim(),
      date_of_birth: data.date_of_birth,
      gender: data.gender?.trim() || null,
      phone: data.phone?.trim(),
      preferred_language: data.preferred_language || 'English',
      account_for: data.account_for,
      emergency_contact_name: data.emergency_contact_name?.trim(),
      emergency_contact_relationship: data.emergency_contact_relationship?.trim(),
      emergency_contact_phone: data.emergency_contact_phone?.trim(),
      updated_at: new Date().toISOString(),
    }

    const { data: saved, error } = await supabase
      .from('profiles')
      .upsert(payload)
      .select()
      .single()

    return { data: saved, error }
  } catch (err) {
    return { data: null, error: err }
  }
}
