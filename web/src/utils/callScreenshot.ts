export type CallScreenshotCaptureSource =
  | 'WEBRTC_VIDEO_FRAME'
  | 'JITSI_CALL_SNAPSHOT'
  | 'CALL_ACTIVE_SNAPSHOT'

export const CALL_SCREENSHOT_FIRST_DELAY_MIN_MS = 10_000
export const CALL_SCREENSHOT_FIRST_DELAY_MAX_MS = 20_000
export const CALL_SCREENSHOT_INTERVAL_MIN_MS = 45_000
export const CALL_SCREENSHOT_INTERVAL_MAX_MS = 120_000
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
 * Returns randomized mid-call capture delays strictly between 45s and 120s (2 min)
 * (e.g. 55s, 1m20s, 1m21s, 1m45s) for compliance verification.
 */
export function getOrganicCallScreenshotDelayMs(
  rand: () => number = Math.random
): number {
  const r = Math.min(0.999999, Math.max(0, rand()))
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

function isPlayableVideo(el: HTMLVideoElement | null | undefined): el is HTMLVideoElement {
  return (
    Boolean(el) &&
    (el?.readyState ?? 0) >= 2 &&
    (el?.videoWidth ?? 0) > 0 &&
    (el?.videoHeight ?? 0) > 0
  )
}

function drawVideoCover(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const vw = video.videoWidth || dw
  const vh = video.videoHeight || dh
  const scale = Math.max(dw / vw, dh / vh)
  const sw = dw / scale
  const sh = dh / scale
  const sx = Math.max(0, (vw - sw) / 2)
  const sy = Math.max(0, (vh - sh) / 2)
  ctx.drawImage(video, sx, sy, sw, sh, dx, dy, dw, dh)
}

export interface CaptureCallScreenshotInput {
  remoteVideo: HTMLVideoElement | null
  localVideo: HTMLVideoElement | null
  secondaryRemoteVideo?: HTMLVideoElement | null
  remoteStream?: MediaStream | null
  secondaryRemoteStream?: MediaStream | null
  localStream?: MediaStream | null
  engine: 'webrtc' | 'jitsi'
  meetingRoomId: string
  appointmentRef?: string
  doctorName: string
  patientName: string
  doctorPresent: boolean
  patientPresent: boolean
  capturedByRole: 'doctor' | 'patient' | 'admin'
  elapsedSeconds: number
  nowMs?: number
}

type FrameSource = HTMLVideoElement | ImageBitmap

function drawFrameCover(
  ctx: CanvasRenderingContext2D,
  source: FrameSource,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const vw = source instanceof HTMLVideoElement ? (source.videoWidth || dw) : (source.width || dw)
  const vh = source instanceof HTMLVideoElement ? (source.videoHeight || dh) : (source.height || dh)
  const scale = Math.max(dw / vw, dh / vh)
  const sw = dw / scale
  const sh = dh / scale
  const sx = Math.max(0, (vw - sw) / 2)
  const sy = Math.max(0, (vh - sh) / 2)
  ctx.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh)
}

async function grabFrameFromStream(stream?: MediaStream | null): Promise<ImageBitmap | null> {
  if (!stream || typeof window === 'undefined') return null
  const track = stream.getVideoTracks().find((t) => t.readyState === 'live' && t.enabled)
  if (!track) return null
  const ImageCaptureCtor = (
    window as unknown as {
      ImageCapture?: new (t: MediaStreamTrack) => { grabFrame: () => Promise<ImageBitmap> }
    }
  ).ImageCapture
  if (!ImageCaptureCtor) return null
  try {
    const ic = new ImageCaptureCtor(track)
    return await ic.grabFrame()
  } catch {
    return null
  }
}

export interface CapturedCallScreenshotResult {
  blob: Blob
  captureSource: CallScreenshotCaptureSource
  presentParticipants: string
}

function isValidCanvasFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): boolean {
  try {
    const img = ctx.getImageData(0, 0, width, height)
    const data = img.data
    if (!data || data.length < 64) return true
    let sum = 0
    let sumSq = 0
    let samples = 0
    const stepX = Math.max(1, Math.floor(width / 16))
    const stepY = Math.max(1, Math.floor(height / 12))
    for (let y = Math.floor(stepY / 2); y < height; y += stepY) {
      for (let x = Math.floor(stepX / 2); x < width; x += stepX) {
        const idx = (y * width + x) * 4
        const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]
        sum += luma
        sumSq += luma * luma
        samples++
      }
    }
    if (samples === 0) return true
    const mean = sum / samples
    const variance = sumSq / samples - mean * mean
    return mean > 3 && variance > 6
  } catch {
    // Environments without full getImageData support (e.g. mocked test canvases)
    return true
  }
}

function drawTimeBadge(
  ctx: CanvasRenderingContext2D,
  elapsedLabel: string,
  clinicTs: string,
  width: number,
  height: number,
  doctorLabel?: string
) {
  const suffix = doctorLabel && doctorLabel.trim() ? ` · ${doctorLabel.trim()}` : ''
  const text = `${elapsedLabel} · ${clinicTs}${suffix}`
  ctx.save()
  ctx.font = 'bold 14px monospace'
  const maxW = Math.max(220, width - 36)
  const w = Math.min(maxW, Math.max(200, Math.ceil(ctx.measureText(`● ${text}`).width) + 28))
  const x = 18
  const y = height - 48
  drawRoundedPill(ctx, x, y, w, 30, 8, 'rgba(2, 6, 23, 0.72)', 'rgba(255,255,255,0.28)')
  ctx.fillStyle = '#ef4444'
  ctx.beginPath()
  ctx.arc(x + 14, y + 15, 4.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#f8fafc'
  ctx.fillText(text, x + 26, y + 20, w - 34)
  ctx.restore()
}

function drawPipSource(
  ctx: CanvasRenderingContext2D,
  source: FrameSource,
  canvasWidth: number
) {
  const pipW = 240
  const pipH = 148
  const pipX = canvasWidth - pipW - 18
  const pipY = 18
  drawRoundedPill(ctx, pipX - 2, pipY - 2, pipW + 4, pipH + 4, 14, '#0f172a', 'rgba(255,255,255,0.55)')
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(pipX, pipY, pipW, pipH, 12)
  ctx.clip()
  drawFrameCover(ctx, source, pipX, pipY, pipW, pipH)
  ctx.restore()
}

/**
 * Captures a real JPEG (image/jpeg) frame directly from the live video call
 * elements (or ImageCapture track fallback when a video tag isn't painted):
 * enlarged primary stream + smaller corner PiP rectangle (when both streams
 * are active), with ONLY a compact time pill overlay.
 * Returns null if no live video frame is playable yet (never uploads fake text cards).
 */
export async function captureCallScreenshotJpegBlob(
  input: CaptureCallScreenshotInput
): Promise<CapturedCallScreenshotResult | null> {
  if (typeof document === 'undefined') return null

  const nowMs = input.nowMs ?? Date.now()
  const closeBitmaps: ImageBitmap[] = []

  const resolveSource = async (
    el: HTMLVideoElement | null | undefined,
    stream: MediaStream | null | undefined
  ): Promise<FrameSource | null> => {
    if (isPlayableVideo(el)) return el
    const bmp = await grabFrameFromStream(stream)
    if (bmp) {
      closeBitmaps.push(bmp)
      return bmp
    }
    return null
  }

  try {
    const remoteSource = await resolveSource(input.remoteVideo, input.remoteStream)
    const secondaryRemoteSource = await resolveSource(
      input.secondaryRemoteVideo,
      input.secondaryRemoteStream
    )
    const localSource = await resolveSource(input.localVideo, input.localStream)

    // Prioritize the DOCTOR as the enlarged main stream whenever available:
    // - Doctor captures: Doctor (local) main + Patient (remote) PiP
    // - Patient captures: Doctor (remote) main + Patient (local) PiP
    // - Admin captures: Doctor (remote) main + Patient (secondary remote) PiP
    let mainSource: FrameSource | null = null
    let pipSource: FrameSource | null = null

    if (input.capturedByRole === 'admin') {
      if (remoteSource) {
        mainSource = remoteSource
        if (secondaryRemoteSource) pipSource = secondaryRemoteSource
      } else if (secondaryRemoteSource) {
        mainSource = secondaryRemoteSource
      }
    } else if (input.capturedByRole === 'doctor') {
      if (localSource) {
        mainSource = localSource
        if (remoteSource) pipSource = remoteSource
      } else if (remoteSource) {
        mainSource = remoteSource
      }
    } else if (remoteSource) {
      mainSource = remoteSource
      if (localSource) pipSource = localSource
    } else if (localSource) {
      mainSource = localSource
    }

    if (!mainSource) {
      return null
    }

    const canvas = document.createElement('canvas')
    canvas.width = 960
    canvas.height = 540
    const ctx = canvas.getContext('2d')
    if (!ctx) return null

    const width = canvas.width
    const height = canvas.height

    ctx.fillStyle = '#090f1d'
    ctx.fillRect(0, 0, width, height)
    drawFrameCover(ctx, mainSource, 0, 0, width, height)

    if (!isValidCanvasFrame(ctx, width, height)) {
      return null
    }

    if (pipSource) {
      drawPipSource(ctx, pipSource, width)
    }

    const presentParticipants = describePresentParticipants(
      input.doctorPresent,
      input.patientPresent,
      input.doctorName,
      input.patientName
    )
    const elapsedLabel = formatElapsedSeconds(input.elapsedSeconds)
    const clinicTs = formatClinicTimestamp(nowMs)
    drawTimeBadge(
      ctx,
      elapsedLabel,
      clinicTs,
      width,
      height,
      input.doctorPresent ? input.doctorName : undefined
    )

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((res) => resolve(res), 'image/jpeg', 0.85)
    )
    if (!blob) return null

    return {
      blob,
      captureSource: 'WEBRTC_VIDEO_FRAME',
      presentParticipants,
    }
  } finally {
    for (const bmp of closeBitmaps) {
      try {
        bmp.close()
      } catch {
        // ignore close errors
      }
    }
  }
}
