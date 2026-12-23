import { getApiBaseUrl } from './apiConfig'

export interface IceResolutionResult {
  rtcConfig: RTCConfiguration
  hasTurn: boolean
  provider: string
}

export const FALLBACK_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' },
  { urls: 'stun:stun4.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.relay.metered.ca:80' },
]

export const FALLBACK_OPENRELAY_TURN_SERVERS: RTCIceServer[] = [
  {
    urls: 'turns:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
]

export const DEFAULT_FALLBACK_ICE_SERVERS: RTCIceServer[] = [
  ...FALLBACK_STUN_SERVERS,
  ...FALLBACK_OPENRELAY_TURN_SERVERS,
]

export function withIceTransportPolicy(
  config: RTCConfiguration,
  forceRelay: boolean
): RTCConfiguration {
  return {
    ...config,
    iceCandidatePoolSize: config.iceCandidatePoolSize ?? 4,
    iceTransportPolicy: forceRelay ? 'relay' : 'all',
  }
}

let cachedIce: { expiresAt: number; value: IceResolutionResult } | null = null

export function clearIceConfigCache(): void {
  cachedIce = null
}

function hasTurnUrl(servers: RTCIceServer[]): boolean {
  return servers.some((entry) => {
    const raw = Array.isArray(entry.urls) ? entry.urls : [entry.urls]
    return raw.some((url) => /^turns?:/i.test(String(url || '').trim()))
  })
}

function parseClientEnvIceServers(): RTCIceServer[] | null {
  const raw = (import.meta.env.VITE_WEBRTC_ICE_SERVERS_JSON as string | undefined)?.trim()
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as unknown
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { iceServers?: unknown }).iceServers)
        ? (parsed as { iceServers: unknown[] }).iceServers
        : null
    if (!list) return null
    const valid = list.filter(
      (item): item is RTCIceServer =>
        Boolean(item) && typeof item === 'object' && 'urls' in item && Boolean((item as RTCIceServer).urls)
    )
    return valid.length > 0 ? valid : null
  } catch {
    return null
  }
}

export function getFallbackIceResolution(): IceResolutionResult {
  const envServers = parseClientEnvIceServers()
  const iceServers = envServers ? [...FALLBACK_STUN_SERVERS, ...envServers] : DEFAULT_FALLBACK_ICE_SERVERS
  return {
    rtcConfig: {
      iceServers,
      iceCandidatePoolSize: 4,
    },
    hasTurn: hasTurnUrl(iceServers),
    provider: envServers ? 'client_env' : 'openrelay_fallback',
  }
}

export async function fetchIceConfiguration(): Promise<IceResolutionResult> {
  if (cachedIce && Date.now() < cachedIce.expiresAt) {
    return cachedIce.value
  }

  const fallback = getFallbackIceResolution()
  const endpoint = `${getApiBaseUrl()}/webrtc/ice-servers`

  const isAbsoluteUrl = /^https?:\/\//i.test(endpoint)
  const hasHttpOrigin =
    typeof window !== 'undefined' &&
    Boolean(window.location?.protocol) &&
    /^https?:$/i.test(window.location.protocol)

  if (!isAbsoluteUrl && !hasHttpOrigin) {
    return fallback
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), 3000) : null

  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      signal: controller?.signal,
    })
    if (!res.ok) {
      return fallback
    }
    const data = (await res.json()) as {
      iceServers?: RTCIceServer[]
      provider?: string
      hasTurn?: boolean
      ttlSeconds?: number
    }
    const servers = Array.isArray(data?.iceServers) ? data.iceServers.filter((s) => Boolean(s?.urls)) : []
    if (servers.length === 0) {
      return fallback
    }

    const ttlMs = Math.max(30_000, Math.min(((data.ttlSeconds || 3600) - 60) * 1000, 1_800_000))
    const resolved: IceResolutionResult = {
      rtcConfig: {
        iceServers: servers,
        iceCandidatePoolSize: 4,
      },
      hasTurn: Boolean(data.hasTurn ?? hasTurnUrl(servers)),
      provider: data.provider || 'backend',
    }
    cachedIce = {
      expiresAt: Date.now() + ttlMs,
      value: resolved,
    }
    return resolved
  } catch {
    return fallback
  } finally {
    if (timer) clearTimeout(timer)
  }
}
