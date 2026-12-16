/** Pure video engine and Jitsi Meet room URL resolution helpers. */

export function getDefaultVideoEngine(): 'webrtc' | 'jitsi' {
  const raw = (import.meta.env.VITE_DEFAULT_VIDEO_ENGINE as string | undefined)?.trim().toLowerCase()
  return raw === 'webrtc' ? 'webrtc' : 'jitsi'
}

export function normalizeJitsiRoomName(meetingRoomId: string): string {
  const cleaned = meetingRoomId.replace(/[^a-zA-Z0-9_-]/g, '') || 'consultation'
  return cleaned.startsWith('meetdoc-') ? cleaned : `meetdoc-${cleaned}`
}

export function getJitsiDomain(): string {
  const rawDomain = (import.meta.env.VITE_JITSI_DOMAIN as string | undefined)?.trim()
  return rawDomain ? rawDomain.replace(/^https?:\/\//i, '').replace(/\/+$/, '') : 'meet.ffmuc.net'
}

export function isJitsiIframeBlocked(domain: string): boolean {
  const host = domain.toLowerCase().split(':')[0]
  return host === 'meet.ffmuc.net' || host.endsWith('.ffmuc.net')
}

export function getJitsiRoomUrl(meetingRoomId: string, displayName: string): string {
  const domain = getJitsiDomain()
  const safeRoom = encodeURIComponent(normalizeJitsiRoomName(meetingRoomId))
  const safeName = encodeURIComponent(displayName || 'MeetDoc User')
  // Disable 2-party direct P2P so media routes through the Jitsi Videobridge (JVB)
  // across different networks (e.g. WiFi <-> mobile data carrier NAT).
  const hashParams = [
    'config.prejoinPageEnabled=false',
    'config.disableDeepLinking=true',
    'config.p2p.enabled=false',
    'config.p2p.useStunTurn=true',
    'config.useStunTurn=true',
    'config.enableIceRestart=true',
    `userInfo.displayName="${safeName}"`,
  ].join('&')
  return `https://${domain}/${safeRoom}#${hashParams}`
}
