import { useState, useEffect, useRef, useCallback } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { fetchIceConfiguration, getFallbackIceResolution } from '../lib/iceConfig'

export type CallParticipantRole = 'doctor' | 'patient'

export type CallConnectionState =
  | 'idle'
  | 'initializing'
  | 'waiting'
  | 'connecting'
  | 'connected'
  | 'ended'
  | 'error'

export interface ConsultationChatMessage {
  id: string
  senderRole: CallParticipantRole
  senderName: string
  text: string
  time: string
}

export interface RemotePeerState {
  connected: boolean
  name: string
  role: CallParticipantRole
  micMuted: boolean
  camOff: boolean
  hasVideo: boolean
}

interface UseConsultationCallOptions {
  meetingRoomId: string
  localUserId: string
  localName: string
  localRole: CallParticipantRole
  autoJoin?: boolean
  onRemoteHangup?: () => void
}

export function formatCallDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function useConsultationCall({
  meetingRoomId,
  localUserId,
  localName,
  localRole,
  autoJoin = true,
  onRemoteHangup,
}: UseConsultationCallOptions) {
  const [callState, setCallState] = useState<CallConnectionState>(
    autoJoin ? 'initializing' : 'idle'
  )
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [micMuted, setMicMuted] = useState(false)
  const [camOff, setCamOff] = useState(false)
  const [isScreenSharing, setIsScreenSharing] = useState(false)
  const [mediaWarning, setMediaWarning] = useState<string | null>(null)
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [chatMessages, setChatMessages] = useState<ConsultationChatMessage[]>([])
  const [iceProvider, setIceProvider] = useState<string>(() => getFallbackIceResolution().provider)
  const [hasTurnRelay, setHasTurnRelay] = useState<boolean>(() => getFallbackIceResolution().hasTurn)
  const [remotePeer, setRemotePeer] = useState<RemotePeerState>({
    connected: false,
    name: localRole === 'doctor' ? 'Patient' : 'Doctor',
    role: localRole === 'doctor' ? 'patient' : 'doctor',
    micMuted: false,
    camOff: false,
    hasVideo: false,
  })

  const pcRef = useRef<RTCPeerConnection | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const screenStreamRef = useRef<MediaStream | null>(null)
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([])
  const callSessionIdRef = useRef<string>('')
  const remoteSessionIdRef = useRef<string>('')
  const iceConfigRef = useRef<RTCConfiguration>(getFallbackIceResolution().rtcConfig)
  const iceRestartAttemptedRef = useRef(false)
  const mountedRef = useRef(true)

  const getCallSessionId = useCallback(() => {
    if (!callSessionIdRef.current) {
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().slice(0, 8)
          : Math.random().toString(36).slice(2, 10)
      callSessionIdRef.current = `${localUserId || localRole}-${rand}`
    }
    return callSessionIdRef.current
  }, [localUserId, localRole])

  const closePeerConnection = useCallback(() => {
    pendingIceRef.current = []
    remoteSessionIdRef.current = ''
    iceRestartAttemptedRef.current = false
    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null
        pcRef.current.ontrack = null
        pcRef.current.oniceconnectionstatechange = null
        pcRef.current.close()
      } catch {
        // Ignore close errors
      }
      pcRef.current = null
    }
    setRemoteStream(null)
    setRemotePeer((prev) => ({ ...prev, connected: false, hasVideo: false }))
  }, [])

  const stopMediaTracks = useCallback(() => {
    if (screenStreamRef.current) {
      for (const track of screenStreamRef.current.getTracks()) {
        track.stop()
      }
      screenStreamRef.current = null
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop()
      }
      localStreamRef.current = null
    }
    setLocalStream(null)
    setIsScreenSharing(false)
  }, [])

  const acquireLocalMedia = useCallback(async (): Promise<MediaStream | null> => {
    if (localStreamRef.current) {
      const hasLiveTracks = localStreamRef.current
        .getTracks()
        .some((t) => t.readyState === 'live')
      if (hasLiveTracks) {
        return localStreamRef.current
      }
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      const insecureHint =
        typeof window !== 'undefined' && window.isSecureContext === false
          ? 'Camera/microphone blocked on insecure HTTP URL. Use HTTPS (Vercel) or localhost, or switch to Jitsi Room.'
          : 'Camera and microphone are unavailable in this browser context. Connected in chat & receive-only mode.'
      setMediaWarning(insecureHint)
      setCamOff(true)
      setMicMuted(true)
      return null
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
        },
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop())
        return null
      }
      localStreamRef.current = stream
      setLocalStream(stream)
      setMediaWarning(null)
      setCamOff(false)
      setMicMuted(false)
      return stream
    } catch {
      // Fallback: try audio-only if camera hardware is missing or occupied
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({
          video: false,
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
          },
        })
        if (!mountedRef.current) {
          audioOnly.getTracks().forEach((t) => t.stop())
          return null
        }
        localStreamRef.current = audioOnly
        setLocalStream(audioOnly)
        setCamOff(true)
        setMicMuted(false)
        setMediaWarning('No camera detected — connected in Audio-Only mode.')
        return audioOnly
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Camera/microphone permission was denied. Allow access in your browser bar and click Retry Media.'
            : 'No camera or microphone found on this device. Live chat and remote stream remain active.'
        setMediaWarning(msg)
        setCamOff(true)
        setMicMuted(true)
        return null
      }
    }
  }, [])

  const resolveIceServers = useCallback(async (): Promise<RTCConfiguration> => {
    const resolved = await fetchIceConfiguration()
    iceConfigRef.current = resolved.rtcConfig
    if (mountedRef.current) {
      setIceProvider(resolved.provider)
      setHasTurnRelay(resolved.hasTurn)
    }
    return resolved.rtcConfig
  }, [])

  const createPeerConnection = useCallback(
    (stream: MediaStream | null, config?: RTCConfiguration): RTCPeerConnection | null => {
      if (typeof RTCPeerConnection === 'undefined') {
        setMediaWarning('WebRTC is not supported in this browser.')
        return null
      }

      closePeerConnection()
      const pc = new RTCPeerConnection(config || iceConfigRef.current)
      pcRef.current = pc

      if (stream) {
        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream)
        }
      } else {
        // Allow receiving remote audio/video even when local device has no webcam/mic
        try {
          pc.addTransceiver('video', { direction: 'recvonly' })
          pc.addTransceiver('audio', { direction: 'recvonly' })
        } catch {
          // Ignore unsupported transceiver in partial environments
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && channelRef.current) {
          void channelRef.current.send({
            type: 'broadcast',
            event: 'rtc-ice',
            payload: {
              senderSessionId: callSessionIdRef.current,
              candidate: event.candidate.toJSON(),
            },
          })
        }
      }

      pc.ontrack = (event) => {
        const incoming = event.streams?.[0] || new MediaStream([event.track])
        setRemoteStream(incoming)
        const hasVideoTrack = incoming
          .getVideoTracks()
          .some((t) => t.readyState === 'live' && t.enabled)
        setRemotePeer((prev) => ({
          ...prev,
          connected: true,
          hasVideo: hasVideoTrack || event.track.kind === 'video',
        }))
        iceRestartAttemptedRef.current = false
        setCallState('connected')
      }

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState
        if (state === 'connected' || state === 'completed') {
          iceRestartAttemptedRef.current = false
          setCallState('connected')
          setRemotePeer((prev) => ({ ...prev, connected: true }))
        } else if (state === 'disconnected') {
          setCallState('connecting')
        } else if (state === 'failed') {
          if (!iceRestartAttemptedRef.current && channelRef.current) {
            iceRestartAttemptedRef.current = true
            setCallState('connecting')
            if (localRole === 'doctor' && typeof pc.createOffer === 'function') {
              void pc
                .createOffer({ iceRestart: true, offerToReceiveAudio: true, offerToReceiveVideo: true })
                .then(async (restartOffer) => {
                  await pc.setLocalDescription(restartOffer)
                  await channelRef.current?.send({
                    type: 'broadcast',
                    event: 'rtc-offer',
                    payload: {
                      senderSessionId: callSessionIdRef.current,
                      senderRole: localRole,
                      senderName: localName,
                      sdp: pc.localDescription?.toJSON() || restartOffer,
                    },
                  })
                })
                .catch(() => {
                  if (mountedRef.current) setCallState('waiting')
                })
            } else {
              void channelRef.current.send({
                type: 'broadcast',
                event: 'rtc-ice-restart',
                payload: { senderSessionId: callSessionIdRef.current },
              })
            }
            return
          }
          setRemotePeer((prev) => ({ ...prev, connected: false }))
          if (mountedRef.current) {
            setCallState('waiting')
            setMediaWarning(
              'Cross-network connection was interrupted. Click Retry or switch to Jitsi Room above.'
            )
          }
        } else if (state === 'closed') {
          setRemotePeer((prev) => ({ ...prev, connected: false }))
          if (mountedRef.current) {
            setCallState('waiting')
          }
        }
      }

      return pc
    },
    [closePeerConnection, localName, localRole]
  )

  const sendOfferToRemote = useCallback(
    async (options?: { iceRestart?: boolean; remoteSessionId?: string }) => {
      if (!channelRef.current) return
      const iceConfig = await resolveIceServers()
      const stream = await acquireLocalMedia()
      const existingPc = pcRef.current
      const reuseExisting =
        Boolean(options?.iceRestart) &&
        Boolean(existingPc) &&
        existingPc?.signalingState !== 'closed'

      const pc = reuseExisting && existingPc ? existingPc : createPeerConnection(stream, iceConfig)
      if (!pc) return
      if (options?.remoteSessionId) {
        remoteSessionIdRef.current = options.remoteSessionId
      }
      try {
        setCallState('connecting')
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
          ...(options?.iceRestart ? { iceRestart: true } : {}),
        })
        await pc.setLocalDescription(offer)
        await channelRef.current.send({
          type: 'broadcast',
          event: 'rtc-offer',
          payload: {
            senderSessionId: callSessionIdRef.current,
            senderRole: localRole,
            senderName: localName,
            sdp: pc.localDescription?.toJSON() || offer,
          },
        })
      } catch {
        setCallState('waiting')
      }
    },
    [acquireLocalMedia, createPeerConnection, localName, localRole, resolveIceServers]
  )

  // Manage live call duration counter while connected or in progress
  useEffect(() => {
    if (callState !== 'connected') return
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1)
    }, 1000)
    return () => window.clearInterval(interval)
  }, [callState])

  // Start / join call signaling and acquire media when autoJoin is true
  const startOrRejoinCall = useCallback(async () => {
    if (!meetingRoomId) return
    const sessionKey = getCallSessionId()
    setCallState('initializing')
    const [stream] = await Promise.all([acquireLocalMedia(), resolveIceServers()])
    if (!mountedRef.current) return

    if (!isSupabaseConfigured) {
      setCallState('waiting')
      return
    }

    if (channelRef.current) {
      await supabase.removeChannel(channelRef.current)
      channelRef.current = null
    }

    const channel = supabase.channel(`meetdoc-rtc-${meetingRoomId}`, {
      config: {
        broadcast: { self: false },
        presence: { key: sessionKey },
      },
    })
    channelRef.current = channel

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{
          userId: string
          role: CallParticipantRole
          name: string
        }>()
        const entries = Object.entries(state)
          .filter(([key]) => key !== callSessionIdRef.current)
          .flatMap(([, list]) => list)

        if (entries.length > 0) {
          const peer = entries[0]
          setRemotePeer((prev) => ({
            ...prev,
            name: peer.name || prev.name,
            role: peer.role || prev.role,
          }))
          if (localRole === 'doctor' && !pcRef.current) {
            void sendOfferToRemote()
          }
        }
      })
      .on('broadcast', { event: 'peer-ready' }, (msg) => {
        const payload = msg.payload as {
          senderSessionId?: string
          senderRole?: CallParticipantRole
          senderName?: string
        }
        if (!payload || payload.senderSessionId === callSessionIdRef.current) return
        setRemotePeer((prev) => ({
          ...prev,
          name: payload.senderName || prev.name,
          role: payload.senderRole || prev.role,
        }))
        if (localRole === 'doctor') {
          const samePeerActive =
            Boolean(pcRef.current) &&
            remoteSessionIdRef.current === (payload.senderSessionId || '') &&
            pcRef.current?.iceConnectionState !== 'failed' &&
            pcRef.current?.iceConnectionState !== 'closed'
          if (!samePeerActive) {
            void sendOfferToRemote({ remoteSessionId: payload.senderSessionId })
          }
        }
      })
      .on('broadcast', { event: 'rtc-ice-restart' }, (msg) => {
        const payload = msg.payload as { senderSessionId?: string }
        if (!payload || payload.senderSessionId === callSessionIdRef.current) return
        if (localRole === 'doctor') {
          void sendOfferToRemote({
            iceRestart: true,
            remoteSessionId: payload.senderSessionId,
          })
        }
      })
      .on('broadcast', { event: 'rtc-offer' }, async (msg) => {
        const payload = msg.payload as {
          senderSessionId?: string
          senderName?: string
          senderRole?: CallParticipantRole
          sdp?: RTCSessionDescriptionInit
        }
        if (!payload?.sdp || payload.senderSessionId === callSessionIdRef.current) return

        setRemotePeer((prev) => ({
          ...prev,
          name: payload.senderName || prev.name,
          role: payload.senderRole || prev.role,
        }))
        setCallState('connecting')

        const iceConfig = await resolveIceServers()
        const media = localStreamRef.current || stream || (await acquireLocalMedia())
        const canReusePc =
          Boolean(pcRef.current) &&
          remoteSessionIdRef.current === (payload.senderSessionId || '') &&
          pcRef.current?.signalingState !== 'closed'
        const pc = canReusePc && pcRef.current ? pcRef.current : createPeerConnection(media, iceConfig)
        if (!pc) return
        remoteSessionIdRef.current = payload.senderSessionId || ''

        try {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp))
          while (pendingIceRef.current.length > 0) {
            const candidate = pendingIceRef.current.shift()
            if (candidate) {
              await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined)
            }
          }
          const answer = await pc.createAnswer()
          await pc.setLocalDescription(answer)
          await channel.send({
            type: 'broadcast',
            event: 'rtc-answer',
            payload: {
              senderSessionId: callSessionIdRef.current,
              senderName: localName,
              senderRole: localRole,
              sdp: pc.localDescription?.toJSON() || answer,
            },
          })
        } catch {
          setCallState('waiting')
        }
      })
      .on('broadcast', { event: 'rtc-answer' }, async (msg) => {
        const payload = msg.payload as {
          senderSessionId?: string
          senderName?: string
          senderRole?: CallParticipantRole
          sdp?: RTCSessionDescriptionInit
        }
        if (!payload?.sdp || payload.senderSessionId === callSessionIdRef.current) return
        const pc = pcRef.current
        if (!pc) return

        setRemotePeer((prev) => ({
          ...prev,
          name: payload.senderName || prev.name,
          role: payload.senderRole || prev.role,
        }))

        try {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp))
          while (pendingIceRef.current.length > 0) {
            const candidate = pendingIceRef.current.shift()
            if (candidate) {
              await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined)
            }
          }
        } catch {
          // Ignore duplicate answer
        }
      })
      .on('broadcast', { event: 'rtc-ice' }, async (msg) => {
        const payload = msg.payload as {
          senderSessionId?: string
          candidate?: RTCIceCandidateInit
        }
        if (!payload?.candidate || payload.senderSessionId === callSessionIdRef.current) return
        const pc = pcRef.current
        if (!pc || !pc.remoteDescription) {
          pendingIceRef.current.push(payload.candidate)
          return
        }
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => undefined)
      })
      .on('broadcast', { event: 'media-state' }, (msg) => {
        const payload = msg.payload as {
          senderSessionId?: string
          micMuted?: boolean
          camOff?: boolean
        }
        if (!payload || payload.senderSessionId === callSessionIdRef.current) return
        setRemotePeer((prev) => ({
          ...prev,
          micMuted: Boolean(payload.micMuted),
          camOff: Boolean(payload.camOff),
        }))
      })
      .on('broadcast', { event: 'chat-message' }, (msg) => {
        const payload = msg.payload as ConsultationChatMessage & { senderSessionId?: string }
        if (!payload?.text || payload.senderSessionId === callSessionIdRef.current) return
        setChatMessages((prev) => [
          ...prev,
          {
            id: payload.id || `${Date.now()}`,
            senderRole: payload.senderRole,
            senderName: payload.senderName,
            text: payload.text,
            time: payload.time,
          },
        ])
      })
      .on('broadcast', { event: 'call-ended' }, (msg) => {
        const payload = msg.payload as { senderSessionId?: string }
        if (payload?.senderSessionId === callSessionIdRef.current) return
        closePeerConnection()
        setCallState('waiting')
        onRemoteHangup?.()
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setCallState((cur) => (cur === 'initializing' ? 'waiting' : cur))
          void channel.track({
            userId: localUserId,
            role: localRole,
            name: localName,
            joinedAt: new Date().toISOString(),
          })
          void channel.send({
            type: 'broadcast',
            event: 'peer-ready',
            payload: {
              senderSessionId: callSessionIdRef.current,
              senderRole: localRole,
              senderName: localName,
            },
          })
          void channel.send({
            type: 'broadcast',
            event: 'media-state',
            payload: {
              senderSessionId: callSessionIdRef.current,
              micMuted,
              camOff,
            },
          })
        }
      })
  }, [
    meetingRoomId,
    getCallSessionId,
    acquireLocalMedia,
    localRole,
    localUserId,
    localName,
    micMuted,
    camOff,
    sendOfferToRemote,
    createPeerConnection,
    closePeerConnection,
    onRemoteHangup,
    resolveIceServers,
  ])

  useEffect(() => {
    mountedRef.current = true
    getCallSessionId()
    let cancelled = false
    if (autoJoin) {
      queueMicrotask(() => {
        if (!cancelled && mountedRef.current) {
          void startOrRejoinCall()
        }
      })
    }
    return () => {
      cancelled = true
      mountedRef.current = false
      closePeerConnection()
      stopMediaTracks()
      if (channelRef.current) {
        void supabase.removeChannel(channelRef.current)
        channelRef.current = null
      }
    }
    // Intentionally scoped to room + autoJoin lifecycle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetingRoomId, autoJoin])

  const broadcastMediaState = useCallback((nextMicMuted: boolean, nextCamOff: boolean) => {
    if (!channelRef.current) return
    void channelRef.current.send({
      type: 'broadcast',
      event: 'media-state',
      payload: {
        senderSessionId: callSessionIdRef.current,
        micMuted: nextMicMuted,
        camOff: nextCamOff,
      },
    })
  }, [])

  const toggleMic = useCallback(() => {
    const nextMuted = !micMuted
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getAudioTracks()) {
        track.enabled = !nextMuted
      }
    }
    setMicMuted(nextMuted)
    broadcastMediaState(nextMuted, camOff)
  }, [micMuted, camOff, broadcastMediaState])

  const toggleCam = useCallback(() => {
    const nextCamOff = !camOff
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getVideoTracks()) {
        track.enabled = !nextCamOff
      }
    }
    setCamOff(nextCamOff)
    broadcastMediaState(micMuted, nextCamOff)
  }, [camOff, micMuted, broadcastMediaState])

  const toggleScreenShare = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getDisplayMedia !== 'function'
    ) {
      setMediaWarning('Screen sharing is not supported in this browser.')
      return
    }

    if (isScreenSharing) {
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop())
        screenStreamRef.current = null
      }
      const camTrack = localStreamRef.current?.getVideoTracks()[0] || null
      if (pcRef.current && camTrack) {
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video')
        if (sender) {
          await sender.replaceTrack(camTrack).catch(() => undefined)
        }
      }
      setLocalStream(localStreamRef.current)
      setIsScreenSharing(false)
      return
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true })
      const screenTrack = displayStream.getVideoTracks()[0]
      if (!screenTrack) return

      screenStreamRef.current = displayStream
      setIsScreenSharing(true)

      if (pcRef.current) {
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video')
        if (sender) {
          await sender.replaceTrack(screenTrack).catch(() => undefined)
        }
      }

      const previewStream = new MediaStream([
        screenTrack,
        ...(localStreamRef.current?.getAudioTracks() || []),
      ])
      setLocalStream(previewStream)

      screenTrack.onended = () => {
        void (async () => {
          const camTrack = localStreamRef.current?.getVideoTracks()[0] || null
          if (pcRef.current && camTrack) {
            const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video')
            if (sender) {
              await sender.replaceTrack(camTrack).catch(() => undefined)
            }
          }
          setLocalStream(localStreamRef.current)
          setIsScreenSharing(false)
        })()
      }
    } catch {
      // User cancelled screen share prompt
    }
  }, [isScreenSharing])

  const retryMediaDevices = useCallback(async () => {
    stopMediaTracks()
    const stream = await acquireLocalMedia()
    if (stream && pcRef.current) {
      for (const track of stream.getTracks()) {
        const existingSender = pcRef.current
          .getSenders()
          .find((s) => s.track?.kind === track.kind)
        if (existingSender) {
          await existingSender.replaceTrack(track).catch(() => undefined)
        } else {
          pcRef.current.addTrack(track, stream)
        }
      }
    }
  }, [acquireLocalMedia, stopMediaTracks])

  const sendChatMessage = useCallback(
    (text: string) => {
      const trimmed = text.trim()
      if (!trimmed) return
      const nowTime = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
      const entry: ConsultationChatMessage = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        senderRole: localRole,
        senderName: localName,
        text: trimmed,
        time: nowTime,
      }
      setChatMessages((prev) => [...prev, entry])
      if (channelRef.current) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'chat-message',
          payload: {
            ...entry,
            senderSessionId: callSessionIdRef.current,
          },
        })
      }
    },
    [localName, localRole]
  )

  const endCall = useCallback(async () => {
    if (channelRef.current) {
      await channelRef.current
        .send({
          type: 'broadcast',
          event: 'call-ended',
          payload: { senderSessionId: callSessionIdRef.current },
        })
        .catch(() => undefined)
      await supabase.removeChannel(channelRef.current).catch(() => undefined)
      channelRef.current = null
    }
    closePeerConnection()
    stopMediaTracks()
    setCallState('ended')
  }, [closePeerConnection, stopMediaTracks])

  return {
    callState,
    elapsedSeconds,
    formattedDuration: formatCallDuration(elapsedSeconds),
    micMuted,
    camOff,
    isScreenSharing,
    mediaWarning,
    iceProvider,
    hasTurnRelay,
    localStream,
    remoteStream,
    remotePeer,
    chatMessages,
    toggleMic,
    toggleCam,
    toggleScreenShare,
    retryMediaDevices,
    sendChatMessage,
    startOrRejoinCall,
    endCall,
  }
}
