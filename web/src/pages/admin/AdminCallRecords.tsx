import { useEffect, useMemo, useState } from 'react'
import {
  SearchIcon,
  ShieldCheckIcon,
  VideoIcon,
  CalendarIcon,
  RefreshCwIcon,
  CloseIcon,
  MicIcon,
  MicOffIcon,
  VolumeIcon,
} from '../../components/Icons'
import { useApp } from '../../context/AppContext'
import type { CallAudioRecord, CallScreenshotRecord } from '../../types/models'
import { formatElapsedSeconds } from '../../utils/callScreenshot'
import {
  CompactAudioRecorder,
  computeAudioCompressionStats,
  isCompactAudioRecordingSupported,
} from '../../utils/compactAudioRecorder'
import { formatFileSize } from '../../lib/storage'
import { formatDisplayId } from '../../utils/displayId'

function formatClinicDateTime(iso: string): string {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return iso
  const dhaka = new Date(ms + 6 * 60 * 60 * 1000)
  const y = dhaka.getUTCFullYear()
  const mo = String(dhaka.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dhaka.getUTCDate()).padStart(2, '0')
  const h = String(dhaka.getUTCHours()).padStart(2, '0')
  const mi = String(dhaka.getUTCMinutes()).padStart(2, '0')
  const s = String(dhaka.getUTCSeconds()).padStart(2, '0')
  return `${y}-${mo}-${d} ${h}:${mi}:${s} BST`
}

function getDaysRemaining(expiresIso: string): number {
  const expMs = Date.parse(expiresIso)
  if (Number.isNaN(expMs)) return 7
  return Math.max(0, Math.ceil((expMs - Date.now()) / (24 * 60 * 60 * 1000)))
}

export const AdminCallRecords = () => {
  const {
    callScreenshots = [],
    callAudioRecordings = [],
    getCallScreenshotUrl,
    getCallAudioUrl,
    purgeExpiredCallScreenshots,
    purgeExpiredCallAudio,
    refreshAllData,
  } = useApp()

  const [searchQuery, setSearchQuery] = useState('')
  const [selectedDate, setSelectedDate] = useState('')
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({})
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({})
  const [localDemoAudios, setLocalDemoAudios] = useState<CallAudioRecord[]>([])
  const [demoRecording, setDemoRecording] = useState(false)
  const [demoRecorder, setDemoRecorder] = useState<CompactAudioRecorder | null>(null)
  const [demoNotice, setDemoNotice] = useState<string | null>(null)
  const [previewShot, setPreviewShot] = useState<CallScreenshotRecord | null>(null)
  const [purging, setPurging] = useState(false)
  const [purgeBanner, setPurgeBanner] = useState<string | null>(null)

  // Automatically enforce 7-day retention cleanup whenever Records tab opens
  useEffect(() => {
    let active = true
    void (async () => {
      const deletedShots = (await purgeExpiredCallScreenshots?.()) ?? 0
      const deletedAudio = (await purgeExpiredCallAudio?.()) ?? 0
      const total = deletedShots + deletedAudio
      if (active && total > 0) {
        setPurgeBanner(
          `Auto-deleted ${deletedShots} expired screenshot(s) and ${deletedAudio} expired audio recording(s) older than 7 days.`
        )
      }
    })()
    return () => {
      active = false
    }
  }, [purgeExpiredCallAudio, purgeExpiredCallScreenshots])

  const allAudioRecordings = useMemo(
    () => [...localDemoAudios, ...callAudioRecordings],
    [callAudioRecordings, localDemoAudios]
  )

  const filteredAudioRecordings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return allAudioRecordings.filter((rec) => {
      if (selectedDate && rec.recordedDate !== selectedDate) return false
      if (!q) return true
      return (
        rec.meetingRoomId.toLowerCase().includes(q) ||
        rec.appointmentId.toLowerCase().includes(q) ||
        (rec.appointmentCustomId || '').toLowerCase().includes(q) ||
        rec.doctorName.toLowerCase().includes(q) ||
        rec.patientName.toLowerCase().includes(q)
      )
    })
  }, [allAudioRecordings, searchQuery, selectedDate])

  useEffect(() => {
    if (!getCallAudioUrl) return
    let cancelled = false
    const missing = filteredAudioRecordings
      .filter((r) => !r.localPreviewUrl && !audioUrls[r.storagePath])
      .slice(0, 25)
    if (missing.length === 0) return

    void Promise.all(
      missing.map(async (rec) => {
        const url = await getCallAudioUrl(rec.storagePath)
        return url ? ([rec.storagePath, url] as const) : null
      })
    ).then((pairs) => {
      if (cancelled) return
      const valid = pairs.filter((p): p is readonly [string, string] => Boolean(p))
      if (valid.length === 0) return
      setAudioUrls((prev) => {
        const next = { ...prev }
        for (const [path, url] of valid) {
          next[path] = url
        }
        return next
      })
    })
    return () => {
      cancelled = true
    }
  }, [audioUrls, filteredAudioRecordings, getCallAudioUrl])

  const audioStorageTotals = useMemo(() => {
    let totalBytes = 0
    let totalDuration = 0
    for (const rec of filteredAudioRecordings) {
      totalBytes += rec.sizeBytes
      totalDuration += rec.durationSeconds
    }
    if (filteredAudioRecordings.length === 0) {
      return { compact: '0 KB', wav: '0 KB', savings: 0 }
    }
    const stats = computeAudioCompressionStats(totalBytes, Math.max(1, totalDuration))
    return {
      compact: stats.compactLabel,
      wav: stats.wavLabel,
      savings: stats.savingsPercent,
    }
  }, [filteredAudioRecordings])

  const handleToggleDemoAudioRecorder = async () => {
    setDemoNotice(null)
    if (demoRecording && demoRecorder) {
      try {
        const result = await demoRecorder.stop()
        setDemoRecording(false)
        setDemoRecorder(null)
        const nowIso = new Date().toISOString()
        const localUrl = typeof URL !== 'undefined' ? URL.createObjectURL(result.blob) : undefined
        const newRec: CallAudioRecord = {
          id: `demo-audio-${Date.now()}`,
          appointmentId: 'demo-apt',
          meetingRoomId: 'meetdoc-audio-test',
          appointmentCustomId: 'DEMO-AUDIO',
          doctorName: 'Compact Recorder Test',
          patientName: 'Admin Compression Demo',
          recordedByRole: 'doctor',
          durationSeconds: result.durationSeconds,
          sizeBytes: result.sizeBytes,
          bitrateBps: result.bitrateBps,
          mimeType: result.mimeType,
          storagePath: `local/demo/${Date.now()}.webm`,
          recordedDate: nowIso.slice(0, 10),
          recordedAt: nowIso,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          localPreviewUrl: localUrl,
        }
        setLocalDemoAudios((prev) => [newRec, ...prev])
        setDemoNotice(
          `Saved ${result.durationSeconds}s Opus audio in just ${result.stats.compactLabel} (${result.stats.savingsPercent}% smaller than ${result.stats.wavLabel} WAV)!`
        )
      } catch (err) {
        setDemoRecording(false)
        setDemoRecorder(null)
        setDemoNotice(err instanceof Error ? err.message : 'Unable to stop audio test.')
      }
      return
    }

    try {
      const rec = new CompactAudioRecorder()
      await rec.start()
      setDemoRecorder(rec)
      setDemoRecording(true)
    } catch (err) {
      setDemoNotice(err instanceof Error ? err.message : 'Microphone permission required.')
    }
  }

  const availableDates = useMemo(() => {
    const set = new Set<string>()
    for (const s of callScreenshots) {
      if (s.capturedDate) set.add(s.capturedDate)
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a))
  }, [callScreenshots])

  const filteredScreenshots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return callScreenshots.filter((shot) => {
      if (selectedDate && shot.capturedDate !== selectedDate) return false
      if (!q) return true
      return (
        shot.meetingRoomId.toLowerCase().includes(q) ||
        shot.appointmentId.toLowerCase().includes(q) ||
        (shot.appointmentCustomId || '').toLowerCase().includes(q) ||
        shot.doctorName.toLowerCase().includes(q) ||
        shot.patientName.toLowerCase().includes(q)
      )
    })
  }, [callScreenshots, searchQuery, selectedDate])

  // Load signed URLs for filtered thumbnails
  useEffect(() => {
    if (!getCallScreenshotUrl) return
    let cancelled = false
    const missing = filteredScreenshots
      .filter((s) => !signedUrls[s.storagePath])
      .slice(0, 40)

    if (missing.length === 0) return

    void Promise.all(
      missing.map(async (shot) => {
        const url = await getCallScreenshotUrl(shot.storagePath)
        return url ? ([shot.storagePath, url] as const) : null
      })
    ).then((pairs) => {
      if (cancelled) return
      const valid = pairs.filter((p): p is readonly [string, string] => Boolean(p))
      if (valid.length === 0) return
      setSignedUrls((prev) => {
        const next = { ...prev }
        for (const [path, url] of valid) {
          next[path] = url
        }
        return next
      })
    })

    return () => {
      cancelled = true
    }
  }, [filteredScreenshots, getCallScreenshotUrl, signedUrls])

  const groupedByMeeting = useMemo(() => {
    const map = new Map<
      string,
      {
        meetingRoomId: string
        appointmentId: string
        appointmentCustomId?: string
        doctorName: string
        patientName: string
        capturedDate: string
        shots: CallScreenshotRecord[]
      }
    >()

    for (const shot of filteredScreenshots) {
      const key = `${shot.meetingRoomId}__${shot.appointmentId}`
      const existing = map.get(key)
      if (!existing) {
        map.set(key, {
          meetingRoomId: shot.meetingRoomId,
          appointmentId: shot.appointmentId,
          appointmentCustomId: shot.appointmentCustomId,
          doctorName: shot.doctorName,
          patientName: shot.patientName,
          capturedDate: shot.capturedDate,
          shots: [shot],
        })
      } else {
        existing.shots.push(shot)
      }
    }

    const groups = Array.from(map.values())
    for (const group of groups) {
      group.shots.sort((a, b) => a.elapsedSeconds - b.elapsedSeconds)
    }
    return groups
  }, [filteredScreenshots])

  const handleManualRefreshAndPurge = async () => {
    setPurging(true)
    try {
      const deleted = (await purgeExpiredCallScreenshots?.()) ?? 0
      await refreshAllData?.()
      setPurgeBanner(
        deleted > 0
          ? `Purged ${deleted} expired screenshot(s) older than 7 days and refreshed records.`
          : 'Records refreshed. All displayed screenshots are within the 7-day retention window.'
      )
    } finally {
      setPurging(false)
    }
  }

  return (
    <div>
      {/* Header & 7-Day Auto-Retention Policy */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '1.25rem',
        }}
      >
        <div>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0, color: 'var(--color-text-title)' }}>
            Video Call Records, Compact Audio &amp; Proof Screenshots
          </h2>
          <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
            Ultra-compressed Opus 16 kbps consultation audio (~120 KB/min) and randomized JPG snapshots with strict 7-day auto-expiry.
          </span>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          disabled={purging}
          onClick={() => void handleManualRefreshAndPurge()}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <RefreshCwIcon size={15} />
          <span>{purging ? 'Syncing...' : 'Refresh & Clean >7d'}</span>
        </button>
      </div>

      {/* 7-Day Auto-Delete Notice */}
      <div
        style={{
          padding: '10px 14px',
          backgroundColor: 'var(--color-sky-light)',
          border: '1px solid var(--color-primary-border)',
          borderRadius: '10px',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          fontSize: '0.82rem',
          color: 'var(--color-text-body)',
          marginBottom: '1rem',
        }}
      >
        <ShieldCheckIcon size={18} className="text-teal" />
        <span>
          <strong>7-Day Storage Retention:</strong> Consultation audio is compressed to Opus 16 kbps mono (~98% smaller than WAV) and screenshots are archived as JPG in Supabase — both auto-delete after 7 days to keep storage tiny.
        </span>
      </div>

      {/* Compact Consultation Audio Recordings Section (Opus 16 kbps) */}
      <div className="dashboard-card" style={{ marginBottom: '1.25rem' }}>
        <div
          className="dashboard-card-header"
          style={{ flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}
        >
          <div>
            <h3 className="dashboard-card-title" style={{ marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <VolumeIcon size={17} />
              <span>Compact Consultation Audio Recordings ({filteredAudioRecordings.length})</span>
            </h3>
            <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
              {filteredAudioRecordings.length > 0
                ? `Total stored: ${audioStorageTotals.compact} vs ${audioStorageTotals.wav} WAV (${audioStorageTotals.savings}% space saved)`
                : 'Opus mono @ 16 kbps (~120 KB/min). Tap "Record Audio (16kbps)" during any call or run a quick test below.'}
            </span>
          </div>

          {isCompactAudioRecordingSupported() && (
            <button
              type="button"
              className={`btn btn-sm ${demoRecording ? 'btn-danger' : 'btn-primary'}`}
              onClick={() => void handleToggleDemoAudioRecorder()}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              {demoRecording ? <MicOffIcon size={14} /> : <MicIcon size={14} />}
              <span>{demoRecording ? 'Stop & Measure Size' : 'Test 16kbps Audio Recorder'}</span>
            </button>
          )}
        </div>

        {demoNotice && (
          <div
            role="status"
            style={{
              padding: '8px 12px',
              marginBottom: '10px',
              borderRadius: '8px',
              backgroundColor: '#ecfdf5',
              border: '1px solid #6ee7b7',
              color: '#065f46',
              fontSize: '0.8rem',
              fontWeight: 600,
            }}
          >
            {demoNotice}
          </div>
        )}

        {filteredAudioRecordings.length === 0 ? (
          <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', margin: 0 }}>
            No consultation audio recordings archived in the past 7 days yet.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {filteredAudioRecordings.map((rec) => {
              const stats = computeAudioCompressionStats(rec.sizeBytes, rec.durationSeconds)
              const playbackUrl = rec.localPreviewUrl || audioUrls[rec.storagePath]
              const daysLeft = getDaysRemaining(rec.expiresAt)
              return (
                <div
                  key={rec.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: '12px',
                    border: '1px solid var(--color-border)',
                    backgroundColor: 'var(--color-bg-card-alt)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                  }}
                >
                  <div style={{ minWidth: '220px', flex: '1 1 260px' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--color-text-title)' }}>
                      {formatDisplayId(rec.appointmentCustomId, rec.appointmentId, 'Appointment')} · {rec.doctorName} &amp; {rec.patientName}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                      Room: <code>{rec.meetingRoomId}</code> · {formatElapsedSeconds(rec.durationSeconds)} ·{' '}
                      <strong style={{ color: '#0d9488' }}>{formatFileSize(rec.sizeBytes)}</strong>{' '}
                      ({stats.savingsPercent}% smaller than {stats.wavLabel} WAV) · {daysLeft}d left
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {playbackUrl ? (
                      <>
                        <audio controls preload="none" src={playbackUrl} style={{ height: '34px', maxWidth: '240px' }} />
                        <a
                          href={playbackUrl}
                          download={`${rec.meetingRoomId}_${rec.recordedDate}.webm`}
                          className="btn btn-secondary btn-sm"
                          style={{ textDecoration: 'none', fontSize: '0.74rem' }}
                        >
                          Download
                        </a>
                      </>
                    ) : (
                      <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                        Loading secure audio...
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {purgeBanner && (
        <div
          style={{
            padding: '8px 12px',
            marginBottom: '1rem',
            borderRadius: '8px',
            backgroundColor: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            fontSize: '0.82rem',
          }}
        >
          {purgeBanner}
        </div>
      )}

      {/* Search by Meeting ID & Date Filter Bar */}
      <div className="dashboard-card" style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 280px' }}>
            <SearchIcon
              size={16}
              style={{
                position: 'absolute',
                left: '12px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--color-text-muted)',
              }}
            />
            <input
              type="text"
              className="form-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Meeting ID, Appointment ID (APT-...), doctor, or patient..."
              style={{ paddingLeft: '36px', width: '100%' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CalendarIcon size={16} className="text-teal" />
            <input
              type="date"
              aria-label="Filter by date"
              className="form-input"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
            {selectedDate && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setSelectedDate('')}
                style={{ fontSize: '0.8rem' }}
              >
                All Dates
              </button>
            )}
          </div>
        </div>

        {availableDates.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '0.75rem' }}>
            <button
              type="button"
              className={`btn ${selectedDate === '' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ padding: '4px 10px', fontSize: '0.75rem' }}
              onClick={() => setSelectedDate('')}
            >
              All ({callScreenshots.length})
            </button>
            {availableDates.map((dateStr) => (
              <button
                key={dateStr}
                type="button"
                className={`btn ${selectedDate === dateStr ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                onClick={() => setSelectedDate(dateStr)}
              >
                {dateStr}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Grouped Meeting Screenshot History */}
      {groupedByMeeting.length === 0 ? (
        <div className="dashboard-card" style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
          <VideoIcon size={32} style={{ color: 'var(--color-text-muted)', marginBottom: '8px' }} />
          <h3 style={{ margin: '0 0 6px', fontSize: '1.05rem' }}>No Call Screenshots Found</h3>
          <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--color-text-muted)' }}>
            When doctors or patients are inside an active consultation call, random JPG proof snapshots appear here grouped by Meeting ID.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {groupedByMeeting.map((group) => (
            <div key={`${group.meetingRoomId}-${group.appointmentId}`} className="dashboard-card">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  flexWrap: 'wrap',
                  gap: '10px',
                  paddingBottom: '0.85rem',
                  marginBottom: '1rem',
                  borderBottom: '1px solid var(--color-border)',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '1rem', color: 'var(--color-text-title)' }}>
                      Meeting ID: {group.meetingRoomId}
                    </strong>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: '9999px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        backgroundColor: 'var(--color-sky-light)',
                        color: 'var(--color-primary)',
                      }}
                    >
                      {formatDisplayId(group.appointmentCustomId, group.appointmentId, 'Appointment')}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                    <strong>{group.doctorName}</strong> &amp; <strong>{group.patientName}</strong> · Date: {group.capturedDate}
                  </div>
                </div>

                <span
                  style={{
                    padding: '4px 10px',
                    borderRadius: '9999px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    backgroundColor: '#dcfce7',
                    color: '#166534',
                  }}
                >
                  {group.shots.length} JPG Snapshot{group.shots.length === 1 ? '' : 's'}
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
                  gap: '0.9rem',
                }}
              >
                {group.shots.map((shot) => {
                  const thumbUrl = signedUrls[shot.storagePath]
                  const elapsed = formatElapsedSeconds(shot.elapsedSeconds)
                  const daysLeft = getDaysRemaining(shot.expiresAt)
                  return (
                    <div
                      key={shot.id}
                      onClick={() => setPreviewShot(shot)}
                      style={{
                        cursor: 'pointer',
                        borderRadius: '12px',
                        border: '1px solid var(--color-border)',
                        overflow: 'hidden',
                        backgroundColor: 'var(--color-bg-card-alt)',
                        display: 'flex',
                        flexDirection: 'column',
                      }}
                    >
                      <div
                        style={{
                          position: 'relative',
                          aspectRatio: '16 / 9',
                          backgroundColor: '#0f172a',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={`Call snapshot at ${elapsed}`}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                            Loading JPG...
                          </span>
                        )}
                        <span
                          style={{
                            position: 'absolute',
                            top: '8px',
                            left: '8px',
                            padding: '2px 8px',
                            borderRadius: '6px',
                            backgroundColor: 'rgba(220, 38, 38, 0.9)',
                            color: '#ffffff',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            fontFamily: 'monospace',
                          }}
                        >
                          ● {elapsed}
                        </span>
                        <span
                          style={{
                            position: 'absolute',
                            top: '8px',
                            right: '8px',
                            padding: '2px 7px',
                            borderRadius: '6px',
                            backgroundColor: 'rgba(15, 23, 42, 0.8)',
                            color: '#e2e8f0',
                            fontSize: '0.68rem',
                            fontWeight: 600,
                          }}
                        >
                          {shot.capturedByRole.toUpperCase()}
                        </span>
                      </div>

                      <div style={{ padding: '10px 12px', fontSize: '0.78rem', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div style={{ fontWeight: 700, color: 'var(--color-text-title)' }}>
                          Present: {shot.presentParticipants}
                        </div>
                        <div style={{ color: 'var(--color-text-muted)' }}>
                          {formatClinicDateTime(shot.capturedAt)}
                        </div>
                        <div style={{ color: '#0284c7', fontWeight: 600 }}>
                          Elapsed: {elapsed} · Deletes in {daysLeft}d
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* High-Resolution Screenshot Lightbox Modal */}
      {previewShot && (
        <div className="modal-overlay" onClick={() => setPreviewShot(null)}>
          <div
            className="modal-dialog"
            style={{ maxWidth: '820px', width: '95%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h3 className="modal-title" style={{ margin: 0 }}>
                  Call Snapshot — {formatElapsedSeconds(previewShot.elapsedSeconds)} Elapsed
                </h3>
                <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                  Meeting ID: {previewShot.meetingRoomId} ·{' '}
                  {formatDisplayId(previewShot.appointmentCustomId, previewShot.appointmentId, 'Appointment')}
                </span>
              </div>
              <button type="button" className="btn btn-ghost" onClick={() => setPreviewShot(null)}>
                <CloseIcon size={20} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              {signedUrls[previewShot.storagePath] ? (
                <img
                  src={signedUrls[previewShot.storagePath]}
                  alt={`Call record ${previewShot.meetingRoomId}`}
                  style={{ width: '100%', borderRadius: '10px', border: '1px solid var(--color-border)' }}
                />
              ) : (
                <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
                  Generating signed JPG preview URL...
                </div>
              )}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '8px',
                  fontSize: '0.83rem',
                  backgroundColor: 'var(--color-bg-card-alt)',
                  padding: '12px',
                  borderRadius: '8px',
                }}
              >
                <div>Present: <strong>{previewShot.presentParticipants}</strong></div>
                <div>Elapsed Time: <strong>{formatElapsedSeconds(previewShot.elapsedSeconds)}</strong></div>
                <div>Captured At: <strong>{formatClinicDateTime(previewShot.capturedAt)}</strong></div>
                <div>Captured By: <strong>{previewShot.capturedByRole.toUpperCase()}</strong></div>
                <div>Format: <strong>JPEG ({previewShot.captureSource})</strong></div>
                <div>Auto-Delete In: <strong>{getDaysRemaining(previewShot.expiresAt)} day(s)</strong></div>
              </div>
            </div>
            <div className="modal-footer">
              {signedUrls[previewShot.storagePath] && (
                <a
                  href={signedUrls[previewShot.storagePath]}
                  download={`${previewShot.meetingRoomId}_${formatElapsedSeconds(previewShot.elapsedSeconds).replace(':', '-')}.jpg`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary"
                >
                  Open / Download JPG
                </a>
              )}
              <button type="button" className="btn btn-secondary" onClick={() => setPreviewShot(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
