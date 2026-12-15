/** Focused browser OAuth capability probe & intent persistence helpers. */

const OAUTH_INTENT_KEY = 'meetdoc_oauth_intent'
const LEGACY_OAUTH_ROLE_KEY = 'meetdoc_oauth_role'

export async function checkGoogleOAuthProviderEnabled(
  timeoutMs = 2500
): Promise<{ enabled: boolean; error?: string }> {
  const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '') || ''
  const rawKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || ''

  if (!rawUrl || !rawKey || typeof fetch !== 'function') {
    return { enabled: true }
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null

  try {
    const res = await fetch(`${rawUrl}/auth/v1/settings`, {
      headers: { apikey: rawKey },
      ...(controller ? { signal: controller.signal } : {}),
    })
    if (res.ok) {
      const settings = (await res.json()) as { external?: { google?: boolean } }
      if (settings?.external?.google === false) {
        return {
          enabled: false,
          error:
            'Google sign-in is not enabled on this Supabase project yet. Enable Google under Authentication -> Sign In / Providers in Supabase Dashboard, or sign in with email & password.',
        }
      }
    }
  } catch {
    // Allow standard OAuth redirect flow if settings probe is unreachable or slow
  } finally {
    if (timer) clearTimeout(timer)
  }

  return { enabled: true }
}

export function storeOAuthRegistrationIntent(registrationRole?: 'patient' | 'doctor'): void {
  try {
    window.sessionStorage.removeItem(LEGACY_OAUTH_ROLE_KEY)
    if (registrationRole === 'doctor' || registrationRole === 'patient') {
      window.sessionStorage.setItem(OAUTH_INTENT_KEY, registrationRole)
    } else {
      window.sessionStorage.removeItem(OAUTH_INTENT_KEY)
    }
  } catch {
    // sessionStorage unavailable
  }
}

export function consumeOAuthRegistrationIntent(): 'patient' | 'doctor' | null {
  try {
    const urlParams = new URLSearchParams(window.location.search)
    const qIntent = urlParams.get('oauth_intent')
    const sIntent =
      window.sessionStorage.getItem(OAUTH_INTENT_KEY) ||
      window.sessionStorage.getItem(LEGACY_OAUTH_ROLE_KEY)
    window.sessionStorage.removeItem(OAUTH_INTENT_KEY)
    window.sessionStorage.removeItem(LEGACY_OAUTH_ROLE_KEY)
    const rawIntent = qIntent || sIntent
    if (rawIntent === 'doctor' || rawIntent === 'patient') {
      return rawIntent
    }
  } catch {
    // sessionStorage unavailable
  }
  return null
}
