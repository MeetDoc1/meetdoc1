import { useContext, useEffect, useRef, useState } from 'react'
import {
  VideoIcon,
  MicIcon,
  MicOffIcon,
  CameraOffIcon,
  PhoneOffIcon,
  SendIcon,
  ChatIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  ExternalLinkIcon,
  CloseIcon,
} from '../Icons'
import {
  useConsultationCall,
  type CallParticipantRole,
} from '../../hooks/useConsultationCall'
import { LanguageContext } from '../../context/useLanguage'
import {
  captureCallScreenshotJpegBlob,
  computeElapsedCallSeconds,
  CALL_SCREENSHOT_FIRST_DELAY_MIN_MS,
  CALL_SCREENSHOT_FIRST_DELAY_MAX_MS,
  CALL_SCREENSHOT_INTERVAL_MIN_MS,
  CALL_SCREENSHOT_INTERVAL_MAX_MS,
} from '../../utils/callScreenshot'
import { CallScreenshotScheduler } from '../../utils/callScreenshotScheduler'
import { DoctorCallPrivacyShield } from './DoctorCallPrivacyShield'
import {
  CompactAudioRecorder,
  isCompactAudioRecordingSupported,
  type CompactAudioResult,
} from '../../utils/compactAudioRecorder'
import { formatFileSize } from '../../lib/storage'
import {
  getDefaultVideoEngine,
  getJitsiDomain,
  getJitsiRoomUrl,
  isJitsiIframeBlocked,
  normalizeJitsiRoomName,
} from '../../lib/videoEngineConfig'

type CallController = ReturnType<typeof useConsultationCall>

export interface ConsultationVideoRoomProps {
  meetingRoomId: string
  appointmentRef?: string
  localUserId: string
  localName: string
  localRole: CallParticipantRole
  remoteDisplayName: string
  remoteSubtitle?: string
  doctorName?: string
  patientName?: string
  /** 'embedded' fits inside DoctorConsultation workspace; 'modal' opens full overlay with chat */
  variant?: 'embedded' | 'modal'
  /** Optional external controller so parent (e.g. DoctorConsultation) shares live chat/state */
  callController?: CallController
  showChatDrawer?: boolean
  doctorPresent?: boolean
  patientPresent?: boolean
  callStartedAt?: string
  onLeaveCall?: () => void
  onHeartbeatCall?: () => void
  onUnexpectedLeave?: () => void
  onCaptureScreenshot?: (payload: {
    blob: Blob
    elapsedSeconds: number
    doctorPresent: boolean
    patientPresent: boolean
    captureSource: string
  }) => Promise<unknown> | void
  onSaveAudioRecording?: (payload: CompactAudioResult) => Promise<{ success?: boolean; error?: string } | void>
  onStartOrResume?: () => void
}

function getInitials(name: string): string {
  const cleaned = name.replace(/^Dr\.\s*/i, '').trim()
  if (!cleaned) return 'MD'
  const parts = cleaned.split(/\s+/)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return cleaned.slice(0, 2).toUpperCase()
}

export const ConsultationVideoRoom = ({
  meetingRoomId,
  appointmentRef,
  localUserId,
  localName,
  localRole,
  remoteDisplayName,
  remoteSubtitle,
  doctorName,
  patientName,
  variant = 'modal',
  callController,
  showChatDrawer = true,
  doctorPresent,
  patientPresent,
  callStartedAt,
  onLeaveCall,
  onHeartbeatCall,
  onUnexpectedLeave,
  onCaptureScreenshot,
  onSaveAudioRecording,
  onStartOrResume,
}: ConsultationVideoRoomProps) => {
  const initialEngine = getDefaultVideoEngine()
  const langCtx = useContext(LanguageContext)
  const language = langCtx?.language ?? 'en'
  const isBn = language === 'bn'
  const internalCall = useConsultationCall({
    meetingRoomId,
    localUserId,
    localName,
    localRole,
    autoJoin: !callController && initialEngine !== 'jitsi',
  })
  const call = callController || internalCall

  const [engine, setEngine] = useState<'webrtc' | 'jitsi'>(initialEngine)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [chatOpen, setChatOpen] = useState(variant === 'modal' && showChatDrawer)
  const [chatInput, setChatInput] = useState('')
  const [audioRecording, setAudioRecording] = useState(false)
  const [audioSaving, setAudioSaving] = useState(false)
  const [audioElapsedSec, setAudioElapsedSec] = useState(0)
  const [audioApproxBytes, setAudioApproxBytes] = useState(0)
  const [audioNotice, setAudioNotice] = useState<string | null>(null)
  const audioRecorderRef = useRef<CompactAudioRecorder | null>(null)

  useEffect(() => {
    return () => {
      audioRecorderRef.current?.cleanup()
      audioRecorderRef.current = null
    }
  }, [])

  const handleToggleAudioRecording = async () => {
    if (audioSaving) return
    if (audioRecording && audioRecorderRef.current) {
      setAudioSaving(true)
      setAudioNotice(null)
      try {
        const result = await audioRecorderRef.current.stop()
        setAudioRecording(false)
        setAudioElapsedSec(0)
        setAudioApproxBytes(0)
        if (onSaveAudioRecording) {
          const saveRes = await onSaveAudioRecording(result)
          if (saveRes && saveRes.success === false && saveRes.error) {
            setAudioNotice(
              `Recorded ${result.stats.compactLabel} (${result.stats.savingsPercent}% smaller than ${result.stats.wavLabel} WAV). Storage notice: ${saveRes.error}`
            )
          } else {
            setAudioNotice(
              `Saved compact Opus audio: ${result.stats.compactLabel} (${result.stats.savingsPercent}% smaller than ${result.stats.wavLabel} WAV • 7-day retention).`
            )
          }
        } else {
          setAudioNotice(
            `Recorded compact Opus audio: ${result.stats.compactLabel} (${result.stats.savingsPercent}% smaller than ${result.stats.wavLabel} WAV).`
          )
        }
      } catch (err) {
        setAudioRecording(false)
        setAudioNotice(err instanceof Error ? err.message : 'Unable to save compact audio recording.')
      } finally {
        setAudioSaving(false)
      }
      return
    }

    try {
      setAudioNotice(null)
      const recorder = new CompactAudioRecorder()
      audioRecorderRef.current = recorder
      await recorder.start({
        localStream: call.localStream,
        remoteStream: call.remoteStream,
        onTick: (sec, bytes) => {
          setAudioElapsedSec(sec)
          setAudioApproxBytes(bytes)
        },
      })
      setAudioRecording(true)
    } catch (err) {
      setAudioRecording(false)
      setAudioNotice(err instanceof Error ? err.message : 'Microphone permission required for audio recording.')
    }
  }

  const localVideoRef = useRef<HTMLVideoElement | null>(null)
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null)
  const secondaryRemoteVideoRef = useRef<HTMLVideoElement | null>(null)
  const chatEndRef = useRef<HTMLDivElement | null>(null)
  const sessionMountedAtRef = useRef<number>(0)
  const autoOpenedJitsiRef = useRef<string | null>(null)
  const onHeartbeatCallRef = useRef(onHeartbeatCall)
  const onUnexpectedLeaveRef = useRef(onUnexpectedLeave)
  const screenshotSchedulerRef = useRef<CallScreenshotScheduler | null>(null)
  const adminDoctorPeer = call.remotePeers?.find((p) => p.role === 'doctor')
  const adminPatientPeer = call.remotePeers?.find((p) => p.role === 'patient')
  const adminObserverActive = Boolean(call.remotePeers?.some((p) => p.role === 'admin'))
  const captureStateRef = useRef({
    engine,
    doctorPresent,
    patientPresent,
    callStartedAt,
    localRole,
    localName,
    remoteDisplayName,
    doctorName,
    patientName,
    meetingRoomId,
    appointmentRef,
    onCaptureScreenshot,
    callState: call.callState,
    localStream: call.localStream,
    remoteStream: call.remoteStream,
    secondaryRemoteStream: localRole === 'admin' ? (adminPatientPeer?.stream ?? null) : null,
  })
  useEffect(() => {
    if (!sessionMountedAtRef.current) {
      sessionMountedAtRef.current = Date.now()
    }
    captureStateRef.current = {
      engine,
      doctorPresent,
      patientPresent,
      callStartedAt,
      localRole,
      localName,
      remoteDisplayName,
      doctorName,
      patientName,
      meetingRoomId,
      appointmentRef,
      onCaptureScreenshot,
      callState: call.callState,
      localStream: call.localStream,
      remoteStream: localRole === 'admin' ? (adminDoctorPeer?.stream ?? null) : call.remoteStream,
      secondaryRemoteStream: localRole === 'admin' ? (adminPatientPeer?.stream ?? null) : null,
    }
  })

  useEffect(() => {
    const el = localVideoRef.current
    if (!el) return
    if (el.srcObject !== call.localStream) {
      el.srcObject = call.localStream
    }
    if (call.localStream && typeof el.play === 'function') {
      void el.play()?.catch(() => undefined)
    }
  }, [call.localStream, engine, isFullscreen])

  useEffect(() => {
    const el = remoteVideoRef.current
    if (!el) return
    const stream = localRole === 'admin' ? (adminDoctorPeer?.stream ?? null) : call.remoteStream
    if (el.srcObject !== stream) {
      el.srcObject = stream
    }
    if (stream && typeof el.play === 'function') {
      void el.play()?.catch(() => undefined)
    }
  }, [call.remoteStream, call.mediaVersion, adminDoctorPeer?.stream, localRole, engine, isFullscreen])

  useEffect(() => {
    const el = secondaryRemoteVideoRef.current
    if (!el) return
    const stream = localRole === 'admin' ? (adminPatientPeer?.stream ?? null) : null
    if (el.srcObject !== stream) {
      el.srcObject = stream
    }
    if (stream && typeof el.play === 'function') {
      void el.play()?.catch(() => undefined)
    }
  }, [adminPatientPeer?.stream, call.mediaVersion, localRole, engine, isFullscreen])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [call.chatMessages.length])

  useEffect(() => {
    onHeartbeatCallRef.current = onHeartbeatCall
    onUnexpectedLeaveRef.current = onUnexpectedLeave
  })

  useEffect(() => {
    if (!onHeartbeatCallRef.current) return
    onHeartbeatCallRef.current()
    const id = window.setInterval(() => {
      onHeartbeatCallRef.current?.()
    }, 30_000)
    return () => window.clearInterval(id)
  }, [Boolean(onHeartbeatCall), meetingRoomId])

  useEffect(() => {
    if (!onUnexpectedLeaveRef.current) return
    const handlePageHide = () => {
      onUnexpectedLeaveRef.current?.()
    }
    window.addEventListener('pagehide', handlePageHide)
    return () => window.removeEventListener('pagehide', handlePageHide)
  }, [Boolean(onUnexpectedLeave), meetingRoomId])

  useEffect(() => {
    if (!onCaptureScreenshot) {
      screenshotSchedulerRef.current?.dispose()
      screenshotSchedulerRef.current = null
      return
    }
    let cancelled = false

    const runCaptureOnce = async (): Promise<boolean> => {
      if (cancelled) return false
      const snap = captureStateRef.current
      try {
        if (snap.engine === 'jitsi') {
          return false
        }
        const doctorNameResolved =
          snap.doctorName ||
          (snap.localRole === 'doctor' ? snap.localName : snap.remoteDisplayName)
        const patientNameResolved =
          snap.patientName ||
          (snap.localRole === 'patient' ? snap.localName : snap.remoteDisplayName)
        const docPresentResolved =
          snap.doctorPresent ??
          (snap.localRole === 'doctor' || snap.callState === 'connected')
        const patPresentResolved =
          snap.patientPresent ??
          (snap.localRole === 'patient' || snap.callState === 'connected')
        const elapsedSeconds = computeElapsedCallSeconds(
          snap.callStartedAt,
          sessionMountedAtRef.current
        )
        // Ensure video elements are actively decoding frames before canvas capture
        for (const el of [remoteVideoRef.current, secondaryRemoteVideoRef.current, localVideoRef.current]) {
          if (el?.srcObject && el.paused && typeof el.play === 'function') {
            void el.play()?.catch(() => undefined)
          }
        }
        const captured = await captureCallScreenshotJpegBlob({
          remoteVideo: remoteVideoRef.current,
          secondaryRemoteVideo: secondaryRemoteVideoRef.current,
          localVideo: localVideoRef.current,
          remoteStream: snap.remoteStream,
          secondaryRemoteStream: snap.secondaryRemoteStream,
          localStream: snap.localStream,
          engine: snap.engine,
          meetingRoomId: snap.meetingRoomId,
          appointmentRef: snap.appointmentRef,
          doctorName: doctorNameResolved,
          patientName: patientNameResolved,
          doctorPresent: docPresentResolved,
          patientPresent: patPresentResolved,
          capturedByRole: snap.localRole,
          elapsedSeconds,
        })
        if (!captured) {
          console.info('[CallSnapshot] Waiting for playable video frame', {
            remoteReady: remoteVideoRef.current?.readyState ?? -1,
            remoteW: remoteVideoRef.current?.videoWidth ?? 0,
            localReady: localVideoRef.current?.readyState ?? -1,
            localW: localVideoRef.current?.videoWidth ?? 0,
            engine: snap.engine,
            room: snap.meetingRoomId,
          })
          return false
        }
        if (cancelled) return false
        const res = (await snap.onCaptureScreenshot?.({
          blob: captured.blob,
          elapsedSeconds,
          doctorPresent: docPresentResolved,
          patientPresent: patPresentResolved,
          captureSource: captured.captureSource,
        })) as { success?: boolean; error?: string } | undefined
        if (res && res.success === false) {
          console.warn('[CallSnapshot] Upload failed:', res.error)
          return false
        }
        console.info('[CallSnapshot] Uploaded snapshot for', snap.meetingRoomId, captured.captureSource)
        return true
      } catch (err) {
        console.warn('[CallSnapshot] Capture error:', err)
        return false
      }
    }

    const scheduler = new CallScreenshotScheduler({
      firstDelayMinMs: CALL_SCREENSHOT_FIRST_DELAY_MIN_MS,
      firstDelayMaxMs: CALL_SCREENSHOT_FIRST_DELAY_MAX_MS,
      intervalMinMs: CALL_SCREENSHOT_INTERVAL_MIN_MS,
      intervalMaxMs: CALL_SCREENSHOT_INTERVAL_MAX_MS,
      onCapture: runCaptureOnce,
    })
    screenshotSchedulerRef.current = scheduler
    scheduler.start()

    return () => {
      cancelled = true
      scheduler.dispose()
      if (screenshotSchedulerRef.current === scheduler) {
        screenshotSchedulerRef.current = null
      }
    }
  }, [Boolean(onCaptureScreenshot), meetingRoomId])

  // Pull the first snapshot forward once WebRTC connects and video is live.
  useEffect(() => {
    if (!onCaptureScreenshot || engine !== 'webrtc' || call.callState !== 'connected') return
    screenshotSchedulerRef.current?.triggerSoonIfNoCaptureYet(2_500)
  }, [Boolean(onCaptureScreenshot), engine, call.callState, call.mediaVersion])

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault()
    if (!chatInput.trim()) return
    call.sendChatMessage(chatInput)
    setChatInput('')
  }

  const handleHangUp = async () => {
    await call.endCall()
    onLeaveCall?.()
  }

  const handleSwitchEngine = () => {
    const next = engine === 'webrtc' ? 'jitsi' : 'webrtc'
    if (next === 'jitsi') {
      // Release local WebRTC camera/mic so the Jitsi iframe can use them cleanly
      void call.endCall()
    } else {
      void call.startOrRejoinCall()
    }
    setEngine(next)
  }

  const remoteLiveHasVideo = Boolean(
    call.remoteStream &&
      call.remoteStream.getVideoTracks().some((t) => t.readyState === 'live') &&
      !call.remotePeer.camOff
  )
  const localHasVideo = Boolean(
    call.localStream &&
      call.localStream.getVideoTracks().some((t) => t.readyState === 'live') &&
      !call.camOff
  )

  const statusText =
    localRole === 'admin'
      ? call.callState === 'connected'
        ? `${isBn ? 'অডিট লাইভ' : 'Audit Live'} • ${call.formattedDuration}`
        : call.callState === 'connecting'
        ? (isBn ? 'কনসালটেশন স্ট্রিমে সংযুক্ত হচ্ছে...' : 'Connecting to Consultation Streams...')
        : call.callState === 'waiting'
        ? (isBn ? 'ডাক্তার / রোগীর যোগদানের অপেক্ষায়...' : 'Waiting for Doctor / Patient to join...')
        : call.callState === 'ended'
        ? (isBn ? 'অডিট সেশন সমাপ্ত' : 'Audit Session Ended')
        : (isBn ? 'লাইভ অডিট রুমে যুক্ত হচ্ছে...' : 'Joining Live Audit Room...')
      : call.callState === 'connected'
      ? `${isBn ? 'লাইভ' : 'Live'} • ${call.formattedDuration}`
      : call.callState === 'connecting'
      ? (isBn ? 'সংযুক্ত হচ্ছে...' : 'Connecting Peer...')
      : call.callState === 'initializing'
      ? (isBn ? 'ক্যামেরা ও অডিও চালু হচ্ছে...' : 'Starting Camera & Audio...')
      : call.callState === 'ended'
      ? (isBn ? 'কল সমাপ্ত' : 'Call Ended')
      : isBn
      ? `${localRole === 'doctor' ? 'রোগীর' : 'ডাক্তারের'} অপেক্ষায়...`
      : `Waiting for ${localRole === 'doctor' ? 'Patient' : 'Doctor'}...`

  const jitsiDomain = getJitsiDomain()
  const jitsiIframeBlocked = isJitsiIframeBlocked(jitsiDomain)
  const jitsiUrl = getJitsiRoomUrl(meetingRoomId, localName)
  const roomSlug = normalizeJitsiRoomName(meetingRoomId)

  // Auto-open Jitsi in a new tab immediately if user switches to Jitsi on a host
  // that blocks iframes (e.g. meet.ffmuc.net), avoiding an extra intermediate click.
  useEffect(() => {
    if (engine !== 'jitsi' || !jitsiIframeBlocked || !meetingRoomId) return
    if (autoOpenedJitsiRef.current === jitsiUrl) return
    autoOpenedJitsiRef.current = jitsiUrl
    try {
      window.open(jitsiUrl, '_blank', 'noopener,noreferrer')
    } catch {
      // Popup blockers fall back gracefully to the clickable link below
    }
  }, [engine, jitsiIframeBlocked, jitsiUrl, meetingRoomId])
  const canScreenShare =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function')

  const roomContent = (
    <div
      className={`rtc-room-shell ${variant === 'modal' || isFullscreen ? 'is-modal-shell' : 'is-embedded-shell'}`}
    >
      {/* Top Status Bar */}
      <div className="rtc-room-topbar">
        <div className="rtc-room-meta">
          <span
            className={`rtc-live-dot ${
              call.callState === 'connected'
                ? 'is-live'
                : call.callState === 'ended'
                ? 'is-ended'
                : 'is-waiting'
            }`}
          />
          <div style={{ minWidth: 0 }}>
            <div className="rtc-room-title">
              {remoteDisplayName}
              {appointmentRef ? ` · ${appointmentRef}` : ''}
            </div>
            <div className="rtc-room-sub">
              <span>{statusText}</span>
              {remoteSubtitle ? <span> · {remoteSubtitle}</span> : null}
              <span> · Room: {meetingRoomId}</span>
            </div>
          </div>
        </div>

        <div className="rtc-topbar-actions">
          <span
            className="rtc-e2ee-pill"
            title={
              call.hasTurnRelay
                ? `DTLS-SRTP Encrypted Media • Cross-network TURN relay ${call.forceRelay ? 'forced' : 'active'} (${call.iceProvider})`
                : 'DTLS-SRTP Encrypted Media'
            }
          >
            <ShieldCheckIcon size={12} />
            <span>
              {call.hasTurnRelay
                ? call.forceRelay
                  ? (isBn ? 'এনক্রিপ্টেড · রিলে চালু' : 'Encrypted · Relay Forced')
                  : (isBn ? 'এনক্রিপ্টেড · রিলে' : 'Encrypted · Relay')
                : (isBn ? 'এনক্রিপ্টেড' : 'Encrypted')}
            </span>
          </span>

          {engine === 'webrtc' && call.hasTurnRelay && (
            <button
              type="button"
              className={`rtc-pill-btn ${call.forceRelay ? 'is-active' : ''}`}
              onClick={() => void call.toggleForceRelay?.()}
              title="Force media through TURN relay (use when on different WiFi or mobile data)"
            >
              <span>{call.forceRelay ? (isBn ? 'রিলে চালু' : 'Relay On') : (isBn ? 'টার্ন রিলে' : 'Force Relay')}</span>
            </button>
          )}

          {engine === 'webrtc' && (
            <button
              type="button"
              className="rtc-pill-btn"
              onClick={() => void call.startOrRejoinCall()}
              title={isBn ? 'ভিডিও কল সিগন্যালিং ও মিডিয়া পুনঃসংযোগ করুন' : 'Reconnect video call signaling and media streams'}
            >
              <RefreshCwIcon size={12} />
              <span>{isBn ? 'পুনঃসংযোগ' : 'Reconnect'}</span>
            </button>
          )}

          {adminObserverActive && (
            <span className="rtc-e2ee-pill" style={{ backgroundColor: 'rgba(99, 102, 241, 0.2)', color: '#c7d2fe' }}>
              <span>{isBn ? 'অ্যাডমিন অডিট সক্রিয়' : 'Admin Audit Active'}</span>
            </span>
          )}

          {isCompactAudioRecordingSupported() && (
            <button
              type="button"
              className={`rtc-pill-btn ${audioRecording ? 'is-active' : ''}`}
              disabled={audioSaving}
              onClick={() => void handleToggleAudioRecording()}
              title="Record ultra-compressed consultation audio (Opus 16 kbps mono, ~120 KB/min)"
              style={
                audioRecording
                  ? { backgroundColor: '#dc2626', color: '#ffffff', borderColor: '#dc2626' }
                  : undefined
              }
            >
              {audioRecording ? <MicOffIcon size={12} /> : <MicIcon size={12} />}
              <span>
                {audioSaving
                  ? 'Saving...'
                  : audioRecording
                  ? `Stop Rec (${Math.floor(audioElapsedSec / 60)}:${String(audioElapsedSec % 60).padStart(2, '0')} · ${formatFileSize(audioApproxBytes)})`
                  : 'Record Audio (16kbps)'}
              </span>
            </button>
          )}
          {localRole === 'doctor' && (
            <span
              className="rtc-e2ee-pill"
              title={
                isBn
                  ? 'ডাক্তার প্রান্তে স্ক্রিনশট সুরক্ষা ও ওয়াটারমার্ক সক্রিয়'
                  : 'Doctor-side screenshot protection & forensic watermark active'
              }
              style={{ backgroundColor: 'rgba(22, 163, 74, 0.22)', color: '#bbf7d0' }}
            >
              <ShieldCheckIcon size={12} />
              <span>{isBn ? 'অ্যান্টি-স্ক্রিনশট সক্রিয়' : 'Anti-Screenshot Active'}</span>
            </span>
          )}
          <button
            type="button"
            className={`rtc-pill-btn ${engine === 'jitsi' ? 'is-active' : ''}`}
            onClick={handleSwitchEngine}
            title={isBn ? 'বিল্ট-ইন WebRTC ও Jitsi Meet রুমের মধ্যে পরিবর্তন করুন' : 'Switch between built-in WebRTC and embedded Jitsi Meet room'}
          >
            <ExternalLinkIcon size={12} />
            <span>{engine === 'jitsi' ? (isBn ? 'WebRTC ব্যবহার করুন' : 'Use WebRTC') : (isBn ? 'জিতসি রুম' : 'Jitsi Room')}</span>
          </button>

          {engine === 'jitsi' && (
            <a
              href={jitsiUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rtc-pill-btn"
              title={isBn ? 'নতুন ট্যাবে জিতসি রুম খুলুন' : 'Open Jitsi room in a separate browser tab'}
              style={{ textDecoration: 'none' }}
            >
              <ExternalLinkIcon size={12} />
              <span>{isBn ? 'ট্যাবে খুলুন' : 'Open Tab'}</span>
            </a>
          )}

          {variant === 'embedded' && (
            <button
              type="button"
              className="rtc-pill-btn"
              onClick={() => setIsFullscreen((prev) => !prev)}
            >
              <span>{isFullscreen ? (isBn ? 'ছোট করুন' : 'Minimize') : (isBn ? 'বড় করুন' : 'Expand')}</span>
            </button>
          )}

          {variant === 'modal' && showChatDrawer && (
            <button
              type="button"
              className={`rtc-pill-btn ${chatOpen ? 'is-active' : ''}`}
              onClick={() => setChatOpen((prev) => !prev)}
            >
              <ChatIcon size={13} />
              <span>{isBn ? `চ্যাট (${call.chatMessages.length})` : `Chat (${call.chatMessages.length})`}</span>
            </button>
          )}

          {variant === 'modal' && (
            <button
              type="button"
              className="rtc-pill-btn"
              onClick={() => void handleHangUp()}
              aria-label="Close consultation room"
            >
              <CloseIcon size={15} />
            </button>
          )}
        </div>
      </div>

      {audioNotice && (
        <div
          className="rtc-media-warning"
          role="status"
          style={{ backgroundColor: '#ecfdf5', color: '#065f46', borderBottom: '1px solid #a7f3d0' }}
        >
          <span>{audioNotice}</span>
          <button
            type="button"
            className="rtc-retry-media-btn"
            onClick={() => setAudioNotice(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {call.mediaWarning && engine === 'webrtc' && (
        <div className="rtc-media-warning" role="status">
          <span>{call.mediaWarning}</span>
          <button
            type="button"
            className="rtc-retry-media-btn"
            onClick={() => void call.retryMediaDevices()}
          >
            <RefreshCwIcon size={12} />
            <span>Retry Camera & Mic</span>
          </button>
        </div>
      )}

      {/* Main Video + Optional Live Chat Split */}
      <div className={`rtc-room-body ${chatOpen && variant === 'modal' ? 'has-chat' : ''}`}>
        <div className="rtc-stage-wrap">
          <DoctorCallPrivacyShield
            enabled={localRole === 'doctor'}
            doctorName={localName}
            roomLabel={roomSlug}
            isBn={isBn}
          >
            {engine === 'jitsi' ? (
            jitsiIframeBlocked ? (
              <div className="rtc-remote-stage">
                <div className="rtc-remote-placeholder" style={{ maxWidth: '460px', textAlign: 'center', padding: '1.5rem' }}>
                  <div className="rtc-avatar-circle is-remote">
                    {getInitials(remoteDisplayName)}
                  </div>
                  <strong style={{ fontSize: '1.08rem', color: '#f8fafc' }}>
                    Jitsi Room Ready · {roomSlug}
                  </strong>
                  <span style={{ fontSize: '0.84rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                    <code>{jitsiDomain}</code> does not allow embedding inside an iframe
                    (<code>X-Frame-Options: SAMEORIGIN</code>). Launch the video call in a new
                    browser tab to connect directly with {remoteDisplayName}.
                  </span>
                  <a
                    href={jitsiUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary"
                    style={{ marginTop: '10px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                  >
                    <ExternalLinkIcon size={16} />
                    <span>Open Live Jitsi Video Call</span>
                  </a>
                </div>
              </div>
            ) : (
              <iframe
                src={jitsiUrl}
                title={`Jitsi Consultation Room ${meetingRoomId}`}
                allow="camera; microphone; fullscreen; display-capture; autoplay"
                className="rtc-jitsi-frame"
              />
            )
          ) : localRole === 'admin' ? (
            <div
              className="rtc-remote-stage"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '10px',
                padding: '10px',
                alignItems: 'stretch',
              }}
            >
              {[
                {
                  key: 'doctor',
                  label: `${doctorName || adminDoctorPeer?.name || 'Doctor'} (Doctor)`,
                  peer: adminDoctorPeer,
                  refObj: remoteVideoRef,
                },
                {
                  key: 'patient',
                  label: `${patientName || adminPatientPeer?.name || 'Patient'} (Patient)`,
                  peer: adminPatientPeer,
                  refObj: secondaryRemoteVideoRef,
                },
              ].map((tile) => {
                const tileHasVideo = Boolean(
                  tile.peer?.stream &&
                    tile.peer.stream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled) &&
                    !tile.peer.camOff
                )
                return (
                  <div
                    key={tile.key}
                    style={{
                      position: 'relative',
                      backgroundColor: '#090f1d',
                      borderRadius: '12px',
                      overflow: 'hidden',
                      border: '1px solid rgba(148,163,184,0.25)',
                      minHeight: '220px',
                    }}
                  >
                    <video
                      ref={tile.refObj}
                      autoPlay
                      playsInline
                      className="rtc-remote-video"
                      style={{
                        opacity: tileHasVideo ? 1 : 0,
                        position: tileHasVideo ? 'relative' : 'absolute',
                        inset: 0,
                        pointerEvents: 'none',
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                      }}
                    />
                    {!tileHasVideo && (
                      <div className="rtc-remote-placeholder" style={{ height: '100%' }}>
                        <div className="rtc-avatar-circle is-remote">{getInitials(tile.label)}</div>
                        <strong style={{ fontSize: '0.95rem', color: '#f8fafc' }}>{tile.label}</strong>
                        <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                          {tile.peer?.connected ? 'Audio connected / Camera off' : 'Waiting for stream...'}
                        </span>
                      </div>
                    )}
                    <div className="rtc-remote-badge">
                      <span>{tile.label}</span>
                      {tile.peer?.micMuted && <span className="rtc-muted-chip">Muted</span>}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <>
              {/* Remote Participant Stream Stage */}
              <div className="rtc-remote-stage">
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  disablePictureInPicture={localRole === 'doctor'}
                  className="rtc-remote-video"
                  style={{
                    opacity: remoteLiveHasVideo ? 1 : 0,
                    position: remoteLiveHasVideo ? 'relative' : 'absolute',
                    inset: 0,
                    pointerEvents: 'none',
                  }}
                />

                {!remoteLiveHasVideo && (
                  <div className="rtc-remote-placeholder">
                    <div className="rtc-avatar-circle is-remote">
                      {getInitials(remoteDisplayName)}
                    </div>
                    <strong style={{ fontSize: '1.05rem', color: '#f8fafc' }}>
                      {remoteDisplayName}
                    </strong>
                    <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                      {call.remotePeer.connected
                        ? call.remotePeer.camOff
                          ? 'Camera turned off · Audio connected'
                          : 'Audio stream connected'
                        : call.callState === 'ended'
                        ? 'Consultation call has ended'
                        : `Waiting for ${localRole === 'doctor' ? 'patient' : 'doctor'} to join this room...`}
                    </span>
                    {call.callState === 'ended' && onStartOrResume && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={onStartOrResume}
                        style={{ marginTop: '8px', minHeight: '38px', fontSize: '0.82rem' }}
                      >
                        <VideoIcon size={15} />
                        <span>Reconnect Call</span>
                      </button>
                    )}
                  </div>
                )}

                <div className="rtc-remote-badge">
                  <span>{remoteDisplayName}</span>
                  {call.remotePeer.micMuted && (
                    <span className="rtc-muted-chip">Muted</span>
                  )}
                </div>

                {/* Picture-in-Picture Local Self-View */}
                <div className="rtc-local-pip">
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className={`rtc-local-video ${call.isScreenSharing ? 'is-screen' : ''}`}
                    style={{
                      opacity: localHasVideo ? 1 : 0,
                      position: localHasVideo ? 'relative' : 'absolute',
                      inset: 0,
                      pointerEvents: 'none',
                    }}
                  />
                  {!localHasVideo && (
                    <div className="rtc-local-fallback">
                      <div className="rtc-avatar-circle is-local">
                        {getInitials(localName)}
                      </div>
                    </div>
                  )}
                  <span className="rtc-pip-label">
                    {call.isScreenSharing
                      ? 'Sharing Screen'
                      : `You · ${localName}${call.micMuted ? ' (Muted)' : ''}`}
                  </span>
                </div>
              </div>
            </>
          )}
          </DoctorCallPrivacyShield>
        </div>

        {/* Slide-Over Live Chat inside Modal */}
        {chatOpen && variant === 'modal' && showChatDrawer && (
          <aside className="rtc-chat-drawer" aria-label={isBn ? 'কনসালটেশন লাইভ চ্যাট' : 'Consultation Live Chat'}>
            <div className="rtc-chat-header">
              <strong>{isBn ? 'লাইভ কনসালটেশন চ্যাট' : 'Live Consultation Chat'}</strong>
            </div>
            <div className="rtc-chat-messages">
              {call.chatMessages.length === 0 ? (
                <p className="rtc-chat-empty">
                  {isBn
                    ? `${remoteDisplayName} এর কাছে বার্তা পাঠান। বার্তাগুলো রিয়েল টাইমে সিঙ্ক হয়।`
                    : `Send a message to ${remoteDisplayName}. Messages sync in real time during the session.`}
                </p>
              ) : (
                call.chatMessages.map((m) => {
                  const isSelf = m.senderRole === localRole
                  return (
                    <div
                      key={m.id}
                      className={`rtc-chat-bubble ${isSelf ? 'is-self' : 'is-peer'}`}
                    >
                      <div className="rtc-chat-sender">{m.senderName}</div>
                      <div>{m.text}</div>
                      <div className="rtc-chat-time">{m.time}</div>
                    </div>
                  )
                })
              )}
              <div ref={chatEndRef} />
            </div>
            <form onSubmit={handleSendChat} className="rtc-chat-input-row">
              <input
                type="text"
                className="form-input"
                placeholder={isBn ? 'বার্তা লিখুন...' : 'Type message...'}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                style={{ fontSize: '0.82rem', padding: '7px 10px' }}
              />
              <button type="submit" className="btn btn-primary" aria-label={isBn ? 'বার্তা পাঠান' : 'Send message'} style={{ padding: '7px 11px' }}>
                <SendIcon size={14} />
              </button>
            </form>
          </aside>
        )}
      </div>

      {/* Bottom Media Controls Dock */}
      {engine === 'webrtc' && (
        <div className="rtc-controls-dock">
          {localRole !== 'admin' ? (
            <>
              <button
                type="button"
                className={`rtc-ctrl-btn ${call.micMuted ? 'is-off' : ''}`}
                onClick={call.toggleMic}
                aria-pressed={call.micMuted}
                title={call.micMuted ? 'Unmute microphone' : 'Mute microphone'}
                aria-label={call.micMuted ? 'Unmute microphone' : 'Mute microphone'}
              >
                {call.micMuted ? <MicOffIcon size={19} /> : <MicIcon size={19} />}
              </button>

              <button
                type="button"
                className={`rtc-ctrl-btn ${call.camOff ? 'is-off' : ''}`}
                onClick={call.toggleCam}
                aria-pressed={call.camOff}
                title={call.camOff ? 'Turn camera on' : 'Turn camera off'}
                aria-label={call.camOff ? 'Turn camera on' : 'Turn camera off'}
              >
                {call.camOff ? <CameraOffIcon size={19} /> : <VideoIcon size={19} />}
              </button>

              {canScreenShare && (
                <button
                  type="button"
                  className={`rtc-ctrl-btn ${call.isScreenSharing ? 'is-sharing' : ''}`}
                  onClick={() => void call.toggleScreenShare()}
                  aria-pressed={call.isScreenSharing}
                  title={call.isScreenSharing ? 'Stop sharing screen' : 'Share screen / report'}
                  aria-label={call.isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
                >
                  <span style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                    {call.isScreenSharing ? 'Stop Share' : 'Share'}
                  </span>
                </button>
              )}
            </>
          ) : (
            <span style={{ color: '#cbd5e1', fontSize: '0.8rem', fontWeight: 600, padding: '0 10px' }}>
              Admin Audit Observer Mode (Receive-Only)
            </span>
          )}

          <button
            type="button"
            className="rtc-ctrl-btn is-hangup"
            onClick={() => void handleHangUp()}
            title="End Consultation Call"
            aria-label="End Consultation Call"
          >
            <PhoneOffIcon size={19} />
          </button>
        </div>
      )}
    </div>
  )

  if (variant === 'modal' || isFullscreen) {
    return (
      <div
        className="modal-overlay"
        role="dialog"
        aria-modal="true"
        aria-label={`Video Consultation with ${remoteDisplayName}`}
        style={{ zIndex: 120, padding: '12px' }}
      >
        {roomContent}
      </div>
    )
  }

  return roomContent
}
