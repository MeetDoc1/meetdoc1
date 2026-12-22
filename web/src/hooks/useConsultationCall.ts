import { useState, useEffect, useRef, useCallback } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { fetchIceConfiguration, getFallbackIceResolution } from '../lib/iceConfig'

export type CallParticipantRole = 'doctor' | 'patient' | 'admin'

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

export interface RemotePeerEntry extends RemotePeerState {
  sessionId: string
  stream: MediaStream | null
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
  const isObserver = localRole === 'admin'
  const [callState, setCallState] = useState<CallConnectionState>(
    autoJoin ? 'initializing' : 'idle'
  )
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [micMuted, setMicMuted] = useState(isObserver)
  const [camOff, setCamOff] = useState(isObserver)
  const [isScreenSharing, setIsScreenSharing] = useState(false)
  const [mediaWarning, setMediaWarning] = useState<string | null>(null)
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remotePeers, setRemotePeers] = useState<RemotePeerEntry[]>([])
  const [chatMessages, setChatMessages] = useState<ConsultationChatMessage[]>([])
  const [iceProvider, setIceProvider] = useState<string>(() => getFallbackIceResolution().provider)
  const [hasTurnRelay, setHasTurnRelay] = useState<boolean>(() => getFallbackIceResolution().hasTurn)

  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map())
  const pendingIceMapRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map())
  const iceRestartedSetRef = useRef<Set<string>>(new Set())
  const offeringSetRef = useRef<Set<string>>(new Set())
  const localStreamRef = useRef<MediaStream | null>(null)
  const screenStreamRef = useRef<MediaStream | null>(null)
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const callSessionIdRef = useRef<string>('')
  const iceConfigRef = useRef<RTCConfiguration>(getFallbackIceResolution().rtcConfig)
  const mountedRef = useRef(true)

  const primaryPeer: RemotePeerEntry | undefined =
    remotePeers.find((p) => p.role !== 'admin') ?? remotePeers[0]

  const remoteStream: MediaStream | null = primaryPeer?.stream ?? null
  const remotePeer: RemotePeerState = primaryPeer
    ? {
        connected: primaryPeer.connected,
        name: primaryPeer.name,
        role: primaryPeer.role,
        micMuted: primaryPeer.micMuted,
        camOff: primaryPeer.camOff,
        hasVideo: primaryPeer.hasVideo,
      }
    : {
        connected: false,
        name: localRole === 'doctor' ? 'Patient' : 'Doctor',
        role: localRole === 'doctor' ? 'patient' : 'doctor',
        micMuted: false,
        camOff: false,
        hasVideo: false,
      }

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

  const upsertRemotePeer = useCallback(
    (sessionId: string, updater: (prev: RemotePeerEntry) => RemotePeerEntry) => {
      if (!mountedRef.current || !sessionId || sessionId === callSessionIdRef.current) return
      setRemotePeers((prev) => {
        const idx = prev.findIndex((p) => p.sessionId === sessionId)
        const base: RemotePeerEntry =
          idx >= 0
            ? prev[idx]
            : {
                sessionId,
                connected: false,
                name: 'Participant',
                role: localRole === 'doctor' ? 'patient' : 'doctor',
                micMuted: false,
                camOff: false,
                hasVideo: false,
                stream: null,
              }
        const nextEntry = updater(base)
        if (idx >= 0) {
          const copy = [...prev]
          copy[idx] = nextEntry
          return copy
        }
        return [...prev, nextEntry]
      })
    },
    [localRole]
  )

  const closePeerConnection = useCallback((peerSessionId?: string) => {
    if (peerSessionId) {
      pendingIceMapRef.current.delete(peerSessionId)
      iceRestartedSetRef.current.delete(peerSessionId)
      offeringSetRef.current.delete(peerSessionId)
      const pc = pcsRef.current.get(peerSessionId)
      if (pc) {
        try {
          pc.onicecandidate = null
          pc.ontrack = null
          pc.oniceconnectionstatechange = null
          pc.close()
        } catch {
          // Ignore close errors
        }
        pcsRef.current.delete(peerSessionId)
      }
      if (mountedRef.current) {
        setRemotePeers((prev) =>
          prev.map((p) =>
            p.sessionId === peerSessionId
              ? { ...p, connected: false, hasVideo: false, stream: null }
              : p
          )
        )
      }
      return
    }

    pendingIceMapRef.current.clear()
    iceRestartedSetRef.current.clear()
    offeringSetRef.current.clear()
    for (const pc of pcsRef.current.values()) {
      try {
        pc.onicecandidate = null
        pc.ontrack = null
        pc.oniceconnectionstatechange = null
        pc.close()
      } catch {
        // Ignore close errors
      }
    }
    pcsRef.current.clear()
    if (mountedRef.current) {
      setRemotePeers([])
    }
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
    if (isObserver) {
      setCamOff(true)
      setMicMuted(true)
      return null
    }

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
          ? 'Camera/microphone blocked on insecure HTTP URL. Use HTTPS or localhost, or switch to Jitsi Room.'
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
  }, [isObserver])

  const resolveIceServers = useCallback(async (): Promise<RTCConfiguration> => {
    const resolved = await fetchIceConfiguration()
    iceConfigRef.current = resolved.rtcConfig
    if (mountedRef.current) {
      setIceProvider(resolved.provider)
      setHasTurnRelay(resolved.hasTurn)
    }
    return resolved.rtcConfig
  }, [])

  const createPeerConnectionForPeer = useCallback(
    (
      peerSessionId: string,
      stream: MediaStream | null,
      config?: RTCConfiguration
    ): RTCPeerConnection | null => {
      if (typeof RTCPeerConnection === 'undefined') {
        setMediaWarning('WebRTC is not supported in this browser.')
        return null
      }

      closePeerConnection(peerSessionId)
      const pc = new RTCPeerConnection(config || iceConfigRef.current)
      pcsRef.current.set(peerSessionId, pc)

      if (stream) {
        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream)
        }
      } else {
        try {
          pc.addTransceiver?.('video', { direction: 'recvonly' })
          pc.addTransceiver?.('audio', { direction: 'recvonly' })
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
              targetSessionId: peerSessionId,
              candidate: event.candidate.toJSON(),
            },
          })
        }
      }

      pc.ontrack = (event) => {
        const incoming = event.streams?.[0] || new MediaStream([event.track])
        const hasVideoTrack = incoming
          .getVideoTracks()
          .some((t) => t.readyState === 'live' && t.enabled)
        upsertRemotePeer(peerSessionId, (prev) => ({
          ...prev,
          connected: true,
          stream: incoming,
          hasVideo: hasVideoTrack || event.track.kind === 'video',
        }))
        iceRestartedSetRef.current.delete(peerSessionId)
        setCallState('connected')
      }

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState
        if (state === 'connected' || state === 'completed') {
          iceRestartedSetRef.current.delete(peerSessionId)
          setCallState('connected')
          upsertRemotePeer(peerSessionId, (prev) => ({ ...prev, connected: true }))
        } else if (state === 'disconnected') {
          setCallState((cur) => (cur === 'connected' ? 'connecting' : cur))
        } else if (state === 'failed') {
          if (!iceRestartedSetRef.current.has(peerSessionId) && channelRef.current) {
            iceRestartedSetRef.current.add(peerSessionId)
            setCallState('connecting')
            if (
              callSessionIdRef.current < peerSessionId &&
              typeof pc.createOffer === 'function'
            ) {
              void pc
                .createOffer({ iceRestart: true, offerToReceiveAudio: true, offerToReceiveVideo: true })
                .then(async (restartOffer) => {
                  await pc.setLocalDescription(restartOffer)
                  await channelRef.current?.send({
                    type: 'broadcast',
                    event: 'rtc-offer',
                    payload: {
                      senderSessionId: callSessionIdRef.current,
                      targetSessionId: peerSessionId,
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
                payload: {
                  senderSessionId: callSessionIdRef.current,
                  targetSessionId: peerSessionId,
                },
              })
            }
            return
          }
          upsertRemotePeer(peerSessionId, (prev) => ({ ...prev, connected: false }))
        } else if (state === 'closed') {
          upsertRemotePeer(peerSessionId, (prev) => ({ ...prev, connected: false }))
        }
      }

      return pc
    },
    [closePeerConnection, localName, localRole, upsertRemotePeer]
  )

  const sendOfferToPeer = useCallback(
    async (
      peerSessionId: string,
      options?: { iceRestart?: boolean }
    ) => {
      if (!channelRef.current || !peerSessionId || peerSessionId === callSessionIdRef.current) return
      if (offeringSetRef.current.has(peerSessionId) && !options?.iceRestart) return
      offeringSetRef.current.add(peerSessionId)
      try {
        const iceConfig = await resolveIceServers()
        const stream = await acquireLocalMedia()
        const existingPc = pcsRef.current.get(peerSessionId)
        const reuseExisting =
          Boolean(options?.iceRestart) &&
          Boolean(existingPc) &&
          existingPc?.signalingState !== 'closed'

        const pc =
          reuseExisting && existingPc
            ? existingPc
            : createPeerConnectionForPeer(peerSessionId, stream, iceConfig)
        if (!pc) return
        setCallState((cur) => (cur === 'connected' ? 'connected' : 'connecting'))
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
            targetSessionId: peerSessionId,
            senderRole: localRole,
            senderName: localName,
            sdp: pc.localDescription?.toJSON() || offer,
          },
        })
      } catch {
        setCallState((cur) => (cur === 'connected' ? 'connected' : 'waiting'))
      } finally {
        offeringSetRef.current.delete(peerSessionId)
      }
    },
    [acquireLocalMedia, createPeerConnectionForPeer, localName, localRole, resolveIceServers]
  )

  const shouldInitiateOffer = useCallback((remoteSessionId: string) => {
    const mine = callSessionIdRef.current
    return Boolean(mine && remoteSessionId && mine < remoteSessionId)
  }, [])

  useEffect(() => {
    if (callState !== 'connected') return
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1)
    }, 1000)
    return () => window.clearInterval(interval)
  }, [callState])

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
        for (const [peerKey, list] of Object.entries(state)) {
          if (!peerKey || peerKey === callSessionIdRef.current || !list?.length) continue
          const peer = list[0]
          upsertRemotePeer(peerKey, (prev) => ({
            ...prev,
            name: peer.name || prev.name,
            role: peer.role || prev.role,
          }))
          if (shouldInitiateOffer(peerKey) && !pcsRef.current.has(peerKey)) {
            void sendOfferToPeer(peerKey)
          }
        }
      })
      .on('broadcast', { event: 'peer-ready' }, (msg) => {
        const payload = msg.payload as {
          senderSessionId?: string
          targetSessionId?: string
          senderRole?: CallParticipantRole
          senderName?: string
        }
        const peerId = payload?.senderSessionId
        if (!peerId || peerId === callSessionIdRef.current) return
        if (payload.targetSessionId && payload.targetSessionId !== callSessionIdRef.current) return

        upsertRemotePeer(peerId, (prev) => ({
          ...prev,
          name: payload.senderName || prev.name,
          role: payload.senderRole || prev.role,
        }))

        const existingPc = pcsRef.current.get(peerId)
        const activePc =
          Boolean(existingPc) &&
          existingPc?.iceConnectionState !== 'failed' &&
          existingPc?.iceConnectionState !== 'closed'

        if (!payload.targetSessionId) {
          // Respond directly so the newly arrived peer also learns our sessionId/role/name immediately
          void channel.send({
            type: 'broadcast',
            event: 'peer-ready',
            payload: {
              senderSessionId: callSessionIdRef.current,
              targetSessionId: peerId,
              senderRole: localRole,
              senderName: localName,
            },
          })
        }

        if (shouldInitiateOffer(peerId) && !activePc) {
          void sendOfferToPeer(peerId)
        }
      })
      .on('broadcast', { event: 'rtc-ice-restart' }, (msg) => {
        const payload = msg.payload as { senderSessionId?: string; targetSessionId?: string }
        const peerId = payload?.senderSessionId
        if (!peerId || peerId === callSessionIdRef.current) return
        if (payload.targetSessionId && payload.targetSessionId !== callSessionIdRef.current) return
        if (shouldInitiateOffer(peerId)) {
          void sendOfferToPeer(peerId, { iceRestart: true })
        }
      })
      .on('broadcast', { event: 'rtc-offer' }, async (msg) => {
        const payload = msg.payload as {
          senderSessionId?: string
          targetSessionId?: string
          senderName?: string
          senderRole?: CallParticipantRole
          sdp?: RTCSessionDescriptionInit
        }
        const peerId = payload?.senderSessionId
        if (!payload?.sdp || !peerId || peerId === callSessionIdRef.current) return
        if (payload.targetSessionId && payload.targetSessionId !== callSessionIdRef.current) return

        upsertRemotePeer(peerId, (prev) => ({
          ...prev,
          name: payload.senderName || prev.name,
          role: payload.senderRole || prev.role,
        }))
        setCallState((cur) => (cur === 'connected' ? 'connected' : 'connecting'))

        const iceConfig = await resolveIceServers()
        const media = isObserver
          ? null
          : localStreamRef.current || stream || (await acquireLocalMedia())
        const existingPc = pcsRef.current.get(peerId)
        const canReusePc = Boolean(existingPc) && existingPc?.signalingState !== 'closed'
        const pc =
          canReusePc && existingPc
            ? existingPc
            : createPeerConnectionForPeer(peerId, media, iceConfig)
        if (!pc) return

        try {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp))
          const queued = pendingIceMapRef.current.get(peerId) || []
          while (queued.length > 0) {
            const candidate = queued.shift()
            if (candidate) {
              await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined)
            }
          }
          pendingIceMapRef.current.set(peerId, queued)
          const answer = await pc.createAnswer()
          await pc.setLocalDescription(answer)
          await channel.send({
            type: 'broadcast',
            event: 'rtc-answer',
            payload: {
              senderSessionId: callSessionIdRef.current,
              targetSessionId: peerId,
              senderName: localName,
              senderRole: localRole,
              sdp: pc.localDescription?.toJSON() || answer,
            },
          })
        } catch {
          setCallState((cur) => (cur === 'connected' ? 'connected' : 'waiting'))
        }
      })
      .on('broadcast', { event: 'rtc-answer' }, async (msg) => {
        const payload = msg.payload as {
          senderSessionId?: string
          targetSessionId?: string
          senderName?: string
          senderRole?: CallParticipantRole
          sdp?: RTCSessionDescriptionInit
        }
        const peerId = payload?.senderSessionId
        if (!payload?.sdp || !peerId || peerId === callSessionIdRef.current) return
        if (payload.targetSessionId && payload.targetSessionId !== callSessionIdRef.current) return
        const pc = pcsRef.current.get(peerId)
        if (!pc) return

        upsertRemotePeer(peerId, (prev) => ({
          ...prev,
          name: payload.senderName || prev.name,
          role: payload.senderRole || prev.role,
        }))

        try {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp))
          const queued = pendingIceMapRef.current.get(peerId) || []
          while (queued.length > 0) {
            const candidate = queued.shift()
            if (candidate) {
              await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined)
            }
          }
          pendingIceMapRef.current.set(peerId, queued)
        } catch {
          // Ignore duplicate answer
        }
      })
      .on('broadcast', { event: 'rtc-ice' }, async (msg) => {
        const payload = msg.payload as {
          senderSessionId?: string
          targetSessionId?: string
          candidate?: RTCIceCandidateInit
        }
        const peerId = payload?.senderSessionId
        if (!payload?.candidate || !peerId || peerId === callSessionIdRef.current) return
        if (payload.targetSessionId && payload.targetSessionId !== callSessionIdRef.current) return
        const pc = pcsRef.current.get(peerId)
        if (!pc || !pc.remoteDescription) {
          const queue = pendingIceMapRef.current.get(peerId) || []
          queue.push(payload.candidate)
          pendingIceMapRef.current.set(peerId, queue)
          return
        }
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => undefined)
      })
      .on('broadcast', { event: 'media-state' }, (msg) => {
        const payload = msg.payload as {
          senderSessionId?: string
          senderRole?: CallParticipantRole
          senderName?: string
          micMuted?: boolean
          camOff?: boolean
        }
        const peerId = payload?.senderSessionId
        if (!payload || !peerId || peerId === callSessionIdRef.current) return
        upsertRemotePeer(peerId, (prev) => ({
          ...prev,
          name: payload.senderName || prev.name,
          role: payload.senderRole || prev.role,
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
      .on('broadcast', { event: 'peer-left' }, (msg) => {
        const payload = msg.payload as { senderSessionId?: string; senderRole?: CallParticipantRole }
        const peerId = payload?.senderSessionId
        if (!peerId || peerId === callSessionIdRef.current) return
        closePeerConnection(peerId)
        setRemotePeers((prev) => prev.filter((p) => p.sessionId !== peerId))
      })
      .on('broadcast', { event: 'call-ended' }, (msg) => {
        const payload = msg.payload as { senderSessionId?: string; senderRole?: CallParticipantRole }
        if (payload?.senderSessionId === callSessionIdRef.current) return
        if (payload?.senderRole === 'admin') {
          if (payload.senderSessionId) {
            closePeerConnection(payload.senderSessionId)
            setRemotePeers((prev) => prev.filter((p) => p.sessionId !== payload.senderSessionId))
          }
          return
        }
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
              senderRole: localRole,
              senderName: localName,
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
    isObserver,
    shouldInitiateOffer,
    sendOfferToPeer,
    createPeerConnectionForPeer,
    closePeerConnection,
    onRemoteHangup,
    resolveIceServers,
    upsertRemotePeer,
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

  const broadcastMediaState = useCallback(
    (nextMicMuted: boolean, nextCamOff: boolean) => {
      if (!channelRef.current) return
      void channelRef.current.send({
        type: 'broadcast',
        event: 'media-state',
        payload: {
          senderSessionId: callSessionIdRef.current,
          senderRole: localRole,
          senderName: localName,
          micMuted: nextMicMuted,
          camOff: nextCamOff,
        },
      })
    },
    [localName, localRole]
  )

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
      for (const pc of pcsRef.current.values()) {
        if (camTrack) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video')
          if (sender) await sender.replaceTrack(camTrack).catch(() => undefined)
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

      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video')
        if (sender) await sender.replaceTrack(screenTrack).catch(() => undefined)
      }

      const previewStream = new MediaStream([
        screenTrack,
        ...(localStreamRef.current?.getAudioTracks() || []),
      ])
      setLocalStream(previewStream)

      screenTrack.onended = () => {
        void (async () => {
          const camTrack = localStreamRef.current?.getVideoTracks()[0] || null
          for (const pc of pcsRef.current.values()) {
            if (camTrack) {
              const sender = pc.getSenders().find((s) => s.track?.kind === 'video')
              if (sender) await sender.replaceTrack(camTrack).catch(() => undefined)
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
    if (stream) {
      for (const pc of pcsRef.current.values()) {
        for (const track of stream.getTracks()) {
          const existingSender = pc.getSenders().find((s) => s.track?.kind === track.kind)
          if (existingSender) {
            await existingSender.replaceTrack(track).catch(() => undefined)
          } else {
            pc.addTrack(track, stream)
          }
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
          event: isObserver ? 'peer-left' : 'call-ended',
          payload: {
            senderSessionId: callSessionIdRef.current,
            senderRole: localRole,
          },
        })
        .catch(() => undefined)
      await supabase.removeChannel(channelRef.current).catch(() => undefined)
      channelRef.current = null
    }
    closePeerConnection()
    stopMediaTracks()
    setCallState('ended')
  }, [closePeerConnection, isObserver, localRole, stopMediaTracks])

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
    remotePeers,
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
