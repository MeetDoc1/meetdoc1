import { formatFileSize } from '../lib/storage'

/**
 * Target voice bitrate: 16 kbps Opus mono (~120 KB/min, ~98.8% smaller than 16-bit 44.1kHz stereo WAV).
 */
export const COMPACT_AUDIO_BITRATE_BPS = 16000
export const MAX_CALL_AUDIO_BYTES = 10 * 1024 * 1024 // 10 MB hard cap (matches bucket limit)
const WAV_BYTES_PER_SECOND = 44100 * 2 * 2 // 176,400 bytes/sec (CD-quality uncompressed WAV)

export interface AudioCompressionStats {
  sizeBytes: number
  durationSeconds: number
  wavEquivalentBytes: number
  savingsPercent: number
  effectiveKbps: number
  compactLabel: string
  wavLabel: string
}

export interface CompactAudioResult {
  blob: Blob
  durationSeconds: number
  sizeBytes: number
  bitrateBps: number
  mimeType: string
  stats: AudioCompressionStats
}

export function pickCompactAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/webm'
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/ogg;codecs=opus',
    'audio/webm',
    'audio/mp4',
  ]
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime
  }
  return 'audio/webm'
}

export function normalizeStoredAudioMime(mime: string): string {
  const base = (mime || 'audio/webm').split(';')[0].trim().toLowerCase()
  if (base === 'audio/ogg' || base === 'audio/mp4' || base === 'audio/webm') {
    return base
  }
  return 'audio/webm'
}

export function computeAudioCompressionStats(
  sizeBytes: number,
  durationSeconds: number
): AudioCompressionStats {
  const safeSeconds = Math.max(1, Math.round(durationSeconds))
  const safeBytes = Math.max(1, Math.round(sizeBytes))
  const wavEquivalentBytes = safeSeconds * WAV_BYTES_PER_SECOND
  const rawSavings = ((wavEquivalentBytes - safeBytes) / wavEquivalentBytes) * 100
  const savingsPercent = Math.max(0, Math.min(99.9, Number(rawSavings.toFixed(1))))
  const effectiveKbps = Number(((safeBytes * 8) / safeSeconds / 1000).toFixed(1))

  return {
    sizeBytes: safeBytes,
    durationSeconds: safeSeconds,
    wavEquivalentBytes,
    savingsPercent,
    effectiveKbps,
    compactLabel: formatFileSize(safeBytes),
    wavLabel: formatFileSize(wavEquivalentBytes),
  }
}

export function isCompactAudioRecordingSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
  )
}

export class CompactAudioRecorder {
  private recorder: MediaRecorder | null = null
  private ownedStream: MediaStream | null = null
  private audioContext: AudioContext | null = null
  private chunks: Blob[] = []
  private startedAtMs = 0
  private accumulatedBytes = 0
  private tickTimer: number | null = null
  private activeMimeType = 'audio/webm'

  async start(options: {
    localStream?: MediaStream | null
    remoteStream?: MediaStream | null
    bitrateBps?: number
    onTick?: (elapsedSeconds: number, approxBytes: number) => void
  } = {}): Promise<void> {
    if (this.recorder && this.recorder.state === 'recording') return
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('Audio recording is not supported in this browser.')
    }

    const bitrateBps = options.bitrateBps ?? COMPACT_AUDIO_BITRATE_BPS
    this.chunks = []
    this.accumulatedBytes = 0
    this.activeMimeType = pickCompactAudioMimeType()

    const localAudioTracks = options.localStream?.getAudioTracks().filter((t) => t.readyState === 'live') ?? []
    const remoteAudioTracks = options.remoteStream?.getAudioTracks().filter((t) => t.readyState === 'live') ?? []

    let recordStream: MediaStream

    if ((localAudioTracks.length > 0 || remoteAudioTracks.length > 0) && typeof AudioContext !== 'undefined') {
      // Mix doctor & patient live WebRTC audio into one single ultra-compact mono channel
      const ctx = new AudioContext()
      this.audioContext = ctx
      const dest = ctx.createMediaStreamDestination()
      dest.channelCount = 1

      if (localAudioTracks.length > 0) {
        const src = ctx.createMediaStreamSource(new MediaStream(localAudioTracks))
        src.connect(dest)
      }
      if (remoteAudioTracks.length > 0) {
        const src = ctx.createMediaStreamSource(new MediaStream(remoteAudioTracks))
        src.connect(dest)
      }
      recordStream = dest.stream
    } else {
      // Standalone voice capture (mono 16 kHz voice-optimized constraints)
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      this.ownedStream = micStream
      recordStream = micStream
    }

    const recorderOpts: MediaRecorderOptions = {
      mimeType: this.activeMimeType,
      audioBitsPerSecond: bitrateBps,
    }

    let recorder: MediaRecorder
    try {
      recorder = new MediaRecorder(recordStream, recorderOpts)
    } catch {
      recorder = new MediaRecorder(recordStream, { audioBitsPerSecond: bitrateBps })
    }

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data)
        this.accumulatedBytes += ev.data.size
      }
    }

    this.recorder = recorder
    this.startedAtMs = Date.now()
    recorder.start(1000) // Emit 1-second chunks so UI shows live KB size while recording

    if (options.onTick) {
      this.tickTimer = window.setInterval(() => {
        const elapsed = Math.max(0, Math.floor((Date.now() - this.startedAtMs) / 1000))
        options.onTick?.(elapsed, this.accumulatedBytes)
      }, 1000)
    }
  }

  stop(): Promise<CompactAudioResult> {
    return new Promise((resolve, reject) => {
      const rec = this.recorder
      if (!rec || rec.state === 'inactive') {
        this.cleanup()
        reject(new Error('No active recording to stop.'))
        return
      }

      rec.onstop = () => {
        const durationSeconds = Math.max(1, Math.round((Date.now() - this.startedAtMs) / 1000))
        const normalizedMime = normalizeStoredAudioMime(this.activeMimeType)
        const blob = new Blob(this.chunks, { type: normalizedMime })
        this.cleanup()

        if (blob.size === 0) {
          reject(new Error('Recorded audio was empty.'))
          return
        }
        if (blob.size > MAX_CALL_AUDIO_BYTES) {
          reject(new Error('Audio recording exceeded the 10 MB safety cap.'))
          return
        }

        resolve({
          blob,
          durationSeconds,
          sizeBytes: blob.size,
          bitrateBps: COMPACT_AUDIO_BITRATE_BPS,
          mimeType: normalizedMime,
          stats: computeAudioCompressionStats(blob.size, durationSeconds),
        })
      }

      rec.onerror = () => {
        this.cleanup()
        reject(new Error('Audio recorder encountered an error.'))
      }

      try {
        rec.stop()
      } catch (err) {
        this.cleanup()
        reject(err instanceof Error ? err : new Error('Failed to stop recording.'))
      }
    })
  }

  cleanup(): void {
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer)
      this.tickTimer = null
    }
    if (this.ownedStream) {
      this.ownedStream.getTracks().forEach((t) => t.stop())
      this.ownedStream = null
    }
    if (this.audioContext) {
      void this.audioContext.close().catch(() => {})
      this.audioContext = null
    }
    this.recorder = null
    this.chunks = []
    this.accumulatedBytes = 0
  }
}
