import { getApiBaseUrl } from './apiConfig'

export interface SecurityEventEntry {
  method: string
  path: string
  status: number
  time: string
  blocked: boolean
}

export interface BlockedIpEntry {
  ip: string
  reason: string
  blocked_by: string
  blocked_at: string
  expires_at: string | null
  remaining_minutes: number | null
  permanent: boolean
  blocked_hits: number
}

export interface TrackedIpRecord {
  ip: string
  platform: 'web' | 'mobile' | 'api'
  user_label: string
  user_role: string
  user_agent: string
  first_seen: string
  last_seen: string
  total_requests: number
  requests_last_min: number
  unauthorized_count: number
  rate_limit_hits: number
  blocked_hits: number
  risk_score: number
  risk_level: 'SAFE' | 'WATCH' | 'SUSPICIOUS' | 'BLOCKED'
  flags: string[]
  is_blocked: boolean
  is_self: boolean
  block_info: BlockedIpEntry | null
  recent_events: SecurityEventEntry[]
}

export interface SecurityOverviewSummary {
  total_tracked_ips: number
  active_ips_5m: number
  web_ips: number
  mobile_ips: number
  api_ips: number
  suspicious_count: number
  blocked_count: number
  total_blocked_hits: number
  caller_ip: string
  retention_days: number
}

export interface SecurityOverviewResponse {
  summary: SecurityOverviewSummary
  alerts: TrackedIpRecord[]
  ips: TrackedIpRecord[]
  blocked_ips: BlockedIpEntry[]
}

function adminHeaders(adminName?: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'X-Client-Platform': 'web',
    'X-MeetDoc-Role': 'admin',
    'X-MeetDoc-User': (adminName || 'MeetDoc Admin').trim(),
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `Security monitor returned HTTP ${res.status}`
    try {
      const json = (await res.json()) as { detail?: string }
      if (json?.detail) detail = json.detail
    } catch {
      // Preserve HTTP status fallback
    }
    throw new Error(detail)
  }
  return (await res.json()) as T
}

export async function fetchSecurityOverview(adminName?: string): Promise<SecurityOverviewResponse> {
  const res = await fetch(`${getApiBaseUrl()}/security/overview`, {
    method: 'GET',
    headers: adminHeaders(adminName),
  })
  return handleResponse<SecurityOverviewResponse>(res)
}

export async function blockIpAddress(payload: {
  ip: string
  reason: string
  duration_minutes: number | null
  adminName?: string
  force?: boolean
}): Promise<{ status: string; entry: BlockedIpEntry }> {
  const res = await fetch(`${getApiBaseUrl()}/security/block`, {
    method: 'POST',
    headers: adminHeaders(payload.adminName),
    body: JSON.stringify({
      ip: payload.ip,
      reason: payload.reason,
      duration_minutes: payload.duration_minutes,
      force: Boolean(payload.force),
    }),
  })
  return handleResponse<{ status: string; entry: BlockedIpEntry }>(res)
}

export async function unblockIpAddress(
  ip: string,
  adminName?: string
): Promise<{ status: string; ip: string }> {
  const res = await fetch(`${getApiBaseUrl()}/security/unblock`, {
    method: 'POST',
    headers: adminHeaders(adminName),
    body: JSON.stringify({ ip }),
  })
  return handleResponse<{ status: string; ip: string }>(res)
}

export async function simulateSuspiciousIp(
  payload: { ip?: string; platform?: 'web' | 'mobile' | 'api' } = {},
  adminName?: string
): Promise<{ status: string; record: TrackedIpRecord }> {
  const res = await fetch(`${getApiBaseUrl()}/security/simulate-threat`, {
    method: 'POST',
    headers: adminHeaders(adminName),
    body: JSON.stringify({
      ip: payload.ip || '185.220.101.42',
      platform: payload.platform || 'web',
    }),
  })
  return handleResponse<{ status: string; record: TrackedIpRecord }>(res)
}

const HEARTBEAT_COOLDOWN_MS = 60_000
const HEARTBEAT_MIN_GAP_MS = 5_000

let heartbeatCooldownUntil = 0
let lastHeartbeatKey = ''
let lastHeartbeatAt = 0

export function resetClientHeartbeatState(): void {
  heartbeatCooldownUntil = 0
  lastHeartbeatKey = ''
  lastHeartbeatAt = 0
}

export async function sendClientHeartbeat(payload: {
  role: 'public' | 'patient' | 'doctor' | 'admin'
  userLabel?: string
  route?: string
}): Promise<void> {
  const now = Date.now()
  if (now < heartbeatCooldownUntil) {
    return
  }

  const route = payload.route || '/'
  const dedupeKey = `${payload.role}:${route}`
  if (dedupeKey === lastHeartbeatKey && now - lastHeartbeatAt < HEARTBEAT_MIN_GAP_MS) {
    return
  }
  lastHeartbeatKey = dedupeKey
  lastHeartbeatAt = now

  try {
    const res = await fetch(`${getApiBaseUrl()}/security/heartbeat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Platform': 'web',
        'X-MeetDoc-Role': payload.role,
        'X-MeetDoc-User': payload.userLabel || 'Anonymous',
      },
      body: JSON.stringify({
        platform: 'web',
        role: payload.role,
        user_label: payload.userLabel || 'Anonymous',
        route,
      }),
    })
    if (!res.ok) {
      heartbeatCooldownUntil = Date.now() + HEARTBEAT_COOLDOWN_MS
    } else {
      heartbeatCooldownUntil = 0
    }
  } catch {
    heartbeatCooldownUntil = Date.now() + HEARTBEAT_COOLDOWN_MS
  }
}
