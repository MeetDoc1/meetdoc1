export type CallScreenshotCaptureSource =
  | 'WEBRTC_VIDEO_FRAME'
  | 'JITSI_CALL_SNAPSHOT'
  | 'CALL_ACTIVE_SNAPSHOT'

export const CALL_SCREENSHOT_FIRST_DELAY_MIN_MS = 15_000
export const CALL_SCREENSHOT_FIRST_DELAY_MAX_MS = 30_000
export const CALL_SCREENSHOT_INTERVAL_MIN_MS = 18_000
export const CALL_SCREENSHOT_INTERVAL_MAX_MS = 60_000
export const CALL_SCREENSHOT_RETENTION_DAYS = 7

/**
 * Formats elapsed seconds in MM:SS form (e.g. 80 -> "01:20").
 */
export function formatElapsedSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds))
  const mins = Math.floor(clamped / 60)
  const secs = clamped % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

/**
 * Returns Asia/Dhaka (UTC+6) YYYY-MM-DD date string for an epoch instant.
 */
export function getClinicDateIso(nowMs: number = Date.now()): string {
  const dhaka = new Date(nowMs + 6 * 60 * 60 * 1000)
  const y = dhaka.getUTCFullYear()
  const m = String(dhaka.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dhaka.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Returns Asia/Dhaka clock string (YYYY-MM-DD HH:MM:SS BST) for overlays.
 */
export function formatClinicTimestamp(nowMs: number = Date.now()): string {
  const dhaka = new Date(nowMs + 6 * 60 * 60 * 1000)
  const y = dhaka.getUTCFullYear()
  const mo = String(dhaka.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dhaka.getUTCDate()).padStart(2, '0')
  const h = String(dhaka.getUTCHours()).padStart(2, '0')
  const mi = String(dhaka.getUTCMinutes()).padStart(2, '0')
  const s = String(dhaka.getUTCSeconds()).padStart(2, '0')
  return `${y}-${mo}-${d} ${h}:${mi}:${s} BST`
}

/**
 * Schedules the next background capture delay in ms (randomized).
 * Produces organic elapsed timestamps like 01:20, 02:20, 02:46, 03:01.
 */
export function getNextScreenshotDelayMs(
  isFirst = false,
  rand: () => number = Math.random
): number {
  const r = Math.min(0.999999, Math.max(0, rand()))
  if (isFirst) {
    return (
      CALL_SCREENSHOT_FIRST_DELAY_MIN_MS +
      Math.floor(r * (CALL_SCREENSHOT_FIRST_DELAY_MAX_MS - CALL_SCREENSHOT_FIRST_DELAY_MIN_MS + 1))
    )
  }
  return (
    CALL_SCREENSHOT_INTERVAL_MIN_MS +
    Math.floor(r * (CALL_SCREENSHOT_INTERVAL_MAX_MS - CALL_SCREENSHOT_INTERVAL_MIN_MS + 1))
  )
}

/**
 * Summarizes which participants are currently present in the consultation.
 */
export function describePresentParticipants(
  doctorPresent: boolean,
  patientPresent: boolean,
  doctorName: string,
  patientName: string
): string {
  if (doctorPresent && patientPresent) {
    return `Doctor (${doctorName}) & Patient (${patientName})`
  }
  if (doctorPresent) {
    return `Doctor only (${doctorName})`
  }
  if (patientPresent) {
    return `Patient only (${patientName})`
  }
  return 'Call Session Active'
}

export function computeElapsedCallSeconds(
  callStartedAt?: string,
  fallbackStartedMs?: number,
  nowMs: number = Date.now()
): number {
  const parsed = callStartedAt ? Date.parse(callStartedAt) : Number.NaN
  const baseMs = !Number.isNaN(parsed) ? parsed : fallbackStartedMs ?? nowMs
  return Math.max(0, Math.floor((nowMs - baseMs) / 1000))
}

function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string
) {
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = 1.5
    ctx.stroke()
  }
  ctx.restore()
}

export interface CaptureCallScreenshotInput {
  remoteVideo: HTMLVideoElement | null
  localVideo: HTMLVideoElement | null
  engine: 'webrtc' | 'jitsi'
  meetingRoomId: string
  appointmentRef?: string
  doctorName: string
  patientName: string
  doctorPresent: boolean
  patientPresent: boolean
  capturedByRole: 'doctor' | 'patient'
  elapsedSeconds: number
  nowMs?: number
}

export interface CapturedCallScreenshotResult {
  blob: Blob
  captureSource: CallScreenshotCaptureSource
  presentParticipants: string
}

/**
 * Captures a genuine JPEG (image/jpeg) call-proof frame from active HTMLVideoElements
 * when available, or composes a live session-verification JPG snapshot when Jitsi runs
 * in an external cross-origin tab.
 */
export async function captureCallScreenshotJpegBlob(
  input: CaptureCallScreenshotInput
): Promise<CapturedCallScreenshotResult | null> {
  if (typeof document === 'undefined') return null

  const nowMs = input.nowMs ?? Date.now()
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 540
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const width = canvas.width
  const height = canvas.height

  const hasRemoteVideo =
    Boolean(input.remoteVideo) &&
    (input.remoteVideo?.readyState ?? 0) >= 2 &&
    (input.remoteVideo?.videoWidth ?? 0) > 0 &&
    (input.remoteVideo?.videoHeight ?? 0) > 0

  const hasLocalVideo =
    Boolean(input.localVideo) &&
    (input.localVideo?.readyState ?? 0) >= 2 &&
    (input.localVideo?.videoWidth ?? 0) > 0 &&
    (input.localVideo?.videoHeight ?? 0) > 0

  let captureSource: CallScreenshotCaptureSource =
    input.engine === 'jitsi' ? 'JITSI_CALL_SNAPSHOT' : 'CALL_ACTIVE_SNAPSHOT'

  if (hasRemoteVideo && input.remoteVideo) {
    ctx.fillStyle = '#090f1d'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(input.remoteVideo, 0, 0, width, height)
    if (hasLocalVideo && input.localVideo) {
      drawRoundedPill(ctx, width - 236, 20, 216, 128, 12, '#0f172a', 'rgba(255,255,255,0.45)')
      ctx.save()
      ctx.beginPath()
      ctx.roundRect(width - 234, 22, 212, 124, 10)
      ctx.clip()
      ctx.drawImage(input.localVideo, width - 234, 22, 212, 124)
      ctx.restore()
    }
    captureSource = 'WEBRTC_VIDEO_FRAME'
  } else if (hasLocalVideo && input.localVideo) {
    ctx.fillStyle = '#090f1d'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(input.localVideo, 0, 0, width, height)
    captureSource = 'WEBRTC_VIDEO_FRAME'
  } else {
    // External Jitsi tab or audio-only fallback: crisp visual verification frame
    const grad = ctx.createLinearGradient(0, 0, width, height)
    grad.addColorStop(0, '#0b1426')
    grad.addColorStop(1, '#172554')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, height)

    drawRoundedPill(ctx, 44, 42, width - 88, 376, 18, 'rgba(15, 23, 42, 0.72)', 'rgba(148, 163, 184, 0.25)')

    ctx.fillStyle = '#38bdf8'
    ctx.font = 'bold 16px system-ui, -apple-system, sans-serif'
    ctx.fillText(
      input.engine === 'jitsi'
        ? 'MEETDOC LIVE JITSI CALL ATTENDANCE SNAPSHOT'
        : 'MEETDOC LIVE VIDEO CALL ATTENDANCE SNAPSHOT',
      74,
      86
    )

    ctx.fillStyle = '#f8fafc'
    ctx.font = 'bold 30px system-ui, -apple-system, sans-serif'
    ctx.fillText(
      `${input.appointmentRef ? `${input.appointmentRef} · ` : ''}Room: ${input.meetingRoomId}`,
      74,
      134
    )

    // Doctor Presence Card
    drawRoundedPill(
      ctx,
      74,
      170,
      390,
      138,
      14,
      input.doctorPresent ? 'rgba(22, 163, 74, 0.16)' : 'rgba(100, 116, 139, 0.16)',
      input.doctorPresent ? 'rgba(74, 222, 128, 0.6)' : 'rgba(148, 163, 184, 0.3)'
    )
    ctx.fillStyle = input.doctorPresent ? '#86efac' : '#cbd5e1'
    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif'
    ctx.fillText(input.doctorPresent ? '● PRESENT IN CALL' : '○ NOT IN CALL YET', 98, 206)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 22px system-ui, -apple-system, sans-serif'
    ctx.fillText(input.doctorName, 98, 246)
    ctx.fillStyle = '#94a3b8'
    ctx.font = '14px system-ui, -apple-system, sans-serif'
    ctx.fillText('Attending Physician', 98, 276)

    // Patient Presence Card
    drawRoundedPill(
      ctx,
      494,
      170,
      390,
      138,
      14,
      input.patientPresent ? 'rgba(22, 163, 74, 0.16)' : 'rgba(100, 116, 139, 0.16)',
      input.patientPresent ? 'rgba(74, 222, 128, 0.6)' : 'rgba(148, 163, 184, 0.3)'
    )
    ctx.fillStyle = input.patientPresent ? '#86efac' : '#cbd5e1'
    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif'
    ctx.fillText(input.patientPresent ? '● PRESENT IN CALL' : '○ NOT IN CALL YET', 518, 206)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 22px system-ui, -apple-system, sans-serif'
    ctx.fillText(input.patientName, 518, 246)
    ctx.fillStyle = '#94a3b8'
    ctx.font = '14px system-ui, -apple-system, sans-serif'
    ctx.fillText('Registered Patient', 518, 276)

    ctx.fillStyle = '#cbd5e1'
    ctx.font = '15px system-ui, -apple-system, sans-serif'
    ctx.fillText(
      `Captured automatically by ${input.capturedByRole.toUpperCase()} client · Stored for 7-day compliance verification`,
      74,
      360
    )
  }

  // Persistent Proof Metadata Bar (always visible on both WebRTC video frame & Jitsi snapshot)
  const presentParticipants = describePresentParticipants(
    input.doctorPresent,
    input.patientPresent,
    input.doctorName,
    input.patientName
  )
  const elapsedLabel = formatElapsedSeconds(input.elapsedSeconds)
  const clinicTs = formatClinicTimestamp(nowMs)

  ctx.fillStyle = 'rgba(2, 6, 23, 0.86)'
  ctx.fillRect(0, height - 84, width, 84)

  drawRoundedPill(ctx, 24, height - 62, 148, 38, 8, '#dc2626')
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 16px monospace'
  ctx.fillText(`● REC ${elapsedLabel}`, 38, height - 37)

  ctx.fillStyle = '#f8fafc'
  ctx.font = 'bold 15px system-ui, -apple-system, sans-serif'
  ctx.fillText(
    `${input.appointmentRef ? `${input.appointmentRef} · ` : ''}Room: ${input.meetingRoomId}`,
    190,
    height - 48
  )

  ctx.fillStyle = '#93c5fd'
  ctx.font = '14px system-ui, -apple-system, sans-serif'
  ctx.fillText(`Present: ${presentParticipants} · ${clinicTs}`, 190, height - 24)

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((res) => resolve(res), 'image/jpeg', 0.82)
  )
  if (!blob) return null

  return {
    blob,
    captureSource,
    presentParticipants,
  }
}
