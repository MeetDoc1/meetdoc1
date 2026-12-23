import { createClient } from '@supabase/supabase-js'

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || ''
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || ''

const supabaseUrl = rawUrl || 'https://meetdoc1-placeholder.supabase.co'
const supabaseAnonKey = rawAnonKey || 'placeholder-anon-key'

/**
 * Checks whether Supabase has been configured with real project credentials.
 */
export const isSupabaseConfigured =
  Boolean(rawUrl) &&
  Boolean(rawAnonKey) &&
  !rawUrl.includes('your-project') &&
  !rawUrl.includes('placeholder') &&
  !rawAnonKey.includes('your-anon') &&
  !rawAnonKey.includes('placeholder')

/**
 * Central Supabase Client for React Web Application.
 * Uses ONLY the public anon key; Row Level Security enforces all authorization.
 */
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
  },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
})

/**
 * Standard MeetDoc clinic timezone (Asia/Dhaka, UTC+6) used across Web, Mobile, and PostgreSQL.
 */
export const CLINIC_TIMEZONE = 'Asia/Dhaka'

/**
 * Returns today's date as YYYY-MM-DD in Asia/Dhaka timezone so Web, Mobile, and SQL agree.
 */
export function getClinicDateIso(offsetDays = 0): string {
  const now = new Date()
  const target = new Date(now.getTime() + offsetDays * 24 * 60 * 60 * 1000)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CLINIC_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(target)
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026'
  const m = parts.find((p) => p.type === 'month')?.value ?? '01'
  const d = parts.find((p) => p.type === 'day')?.value ?? '01'
  return `${y}-${m}-${d}`
}

/**
 * Returns the English weekday name (Monday..Sunday) for a YYYY-MM-DD date string.
 */
export function getWeekdayName(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const utcDate = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0))
  return utcDate.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })
}
