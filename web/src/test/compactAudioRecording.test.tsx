import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import {
  COMPACT_AUDIO_BITRATE_BPS,
  computeAudioCompressionStats,
  normalizeStoredAudioMime,
} from '../utils/compactAudioRecorder'
import { AdminCallRecords } from '../pages/admin/AdminCallRecords'
import * as AppContextModule from '../context/AppContext'

describe('Compact Opus Audio Compression Utility', () => {
  it('calculates dramatic space savings vs uncompressed WAV for 16 kbps Opus mono', () => {
    // 60 seconds at 16 kbps Opus = ~120 KB vs ~10.58 MB WAV (~98.9% smaller)
    const stats = computeAudioCompressionStats(120 * 1024, 60)
    expect(COMPACT_AUDIO_BITRATE_BPS).toBe(16000)
    expect(stats.savingsPercent).toBeGreaterThan(98)
    expect(stats.compactLabel).toBe('120 KB')
    expect(stats.effectiveKbps).toBeCloseTo(16.4, 0)
  })

  it('normalizes codec-qualified MIME types cleanly for Supabase Storage', () => {
    expect(normalizeStoredAudioMime('audio/webm;codecs=opus')).toBe('audio/webm')
    expect(normalizeStoredAudioMime('audio/ogg;codecs=opus')).toBe('audio/ogg')
    expect(normalizeStoredAudioMime('audio/mp4')).toBe('audio/mp4')
  })
})

describe('AdminCallRecords Compact Audio Playback UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(AppContextModule, 'useApp').mockReturnValue({
      callScreenshots: [],
      callAudioRecordings: [
        {
          id: 'aud-1',
          appointmentId: 'apt-1',
          meetingRoomId: 'meetdoc-apt-9101',
          appointmentCustomId: 'APT-9101',
          doctorName: 'Dr. Nadia Islam',
          patientName: 'Anisur Rahman',
          recordedByRole: 'doctor',
          durationSeconds: 90,
          sizeBytes: 184320, // 180 KB for 1.5 min consultation
          bitrateBps: 16000,
          mimeType: 'audio/webm',
          storagePath: 'meetdoc-apt-9101/2026-12-17/test.webm',
          recordedDate: '2026-12-17',
          recordedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
          localPreviewUrl: 'blob:http://localhost:5173/compact-audio-demo',
        },
      ],
      getCallScreenshotUrl: vi.fn().mockResolvedValue(null),
      getCallAudioUrl: vi.fn().mockResolvedValue('https://signed.example.com/test.webm'),
      purgeExpiredCallScreenshots: vi.fn().mockResolvedValue(0),
      purgeExpiredCallAudio: vi.fn().mockResolvedValue(0),
      refreshAllData: vi.fn().mockResolvedValue(undefined),
    } as unknown as ReturnType<typeof AppContextModule.useApp>)
  })

  it('renders compact consultation audio recording with compression savings and inline playback', () => {
    render(
      <MemoryRouter>
        <AdminCallRecords />
      </MemoryRouter>
    )

    expect(screen.getByText(/Compact Consultation Audio Recordings \(1\)/i)).toBeInTheDocument()
    expect(screen.getAllByText(/180 KB/i).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText(/98\.8% smaller than/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Download/i })).toHaveAttribute(
      'href',
      'blob:http://localhost:5173/compact-audio-demo'
    )
  })
})
