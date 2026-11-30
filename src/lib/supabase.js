import { createClient } from '@supabase/supabase-js'
import { isSupabaseClientConfigured } from './authHelpers.js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY

const resolvedUrl = supabaseUrl || 'https://placeholder.supabase.co'
const resolvedKey = supabaseAnonKey || 'placeholder-key-not-configured'

export const isSupabaseConfigured = isSupabaseClientConfigured({
  supabaseUrl: resolvedUrl,
  supabaseKey: resolvedKey,
})

export const supabase = createClient(resolvedUrl, resolvedKey)
