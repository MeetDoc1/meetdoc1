import { useState, useEffect, useRef, useCallback } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import {
  fetchIceConfiguration,
  getFallbackIceResolution,
  withIceTransportPolicy,
} from '../lib/iceConfig'

function normalizeSignalingRoomId(roomId: string): string {
  return (roomId || '').trim().toLowerCase()
}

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
  const [forceRelay, setForceRelay] = useState(false)
  const [mediaVersion, setMediaVersion] = useState(0)

  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map())
  const pendingIceMapRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map())
  const iceRestartedSetRef = useRef<Set<string>>(new Set())
  const relayFallbackSetRef = useRef<Set<string>>(new Set())
  const offeringSetRef = useRef<Set<string>>(new Set())
  const iceCheckTimersRef = useRef<Map<string, number>>(new Map())
  const readyRetryTimerRef = useRef<number | null>(null)
  const forceRelayRef = useRef(false)
  const hasTurnRelayRef = useRef<boolean>(getFallbackIceResolution().hasTurn)
  const runGenerationRef = useRef(0)
  const localStreamRef = useRef<MediaStream | null>(null)
  const screenStreamRef = useRef<MediaStream | null>(null)
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const callSessionIdRef = useRef<string>('')
  const iceConfigRef = useRef<RTCConfiguration>(getFallbackIceResolution().rtcConfig)
  const mountedRef = useRef(true)
  const normalizedRoomId = normalizeSignalingRoomId(meetingRoomId)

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

  const clearIceCheckTimer = useCallback((peerSessionId?: string) => {
    if (peerSessionId) {
      const id = iceCheckTimersRef.current.get(peerSessionId)
      if (id !== undefined) {
        window.clearTimeout(id)
        iceCheckTimersRef.current.delete(peerSessionId)
      }
      return
    }
    for (const id of iceCheckTimersRef.current.values()) {
      window.clearTimeout(id)
    }
    iceCheckTimersRef.current.clear()
  }, [])

  const stopReadyRetryTimer = useCallback(() => {
    if (readyRetryTimerRef.current !== null) {
      window.clearInterval(readyRetryTimerRef.current)
      readyRetryTimerRef.current = null
    }
  }, [])

  const closePeerConnection = useCallback((peerSessionId?: string, clearPendingIce = true) => {
    if (peerSessionId) {
      clearIceCheckTimer(peerSessionId)
      if (clearPendingIce) {
        pendingIceMapRef.current.delete(peerSessionId)
        iceRestartedSetRef.current.delete(peerSessionId)
        relayFallbackSetRef.current.delete(peerSessionId)
      }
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
      if (mountedRef.current && clearPendingIce) {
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

    clearIceCheckTimer()
    pendingIceMapRef.current.clear()
    iceRestartedSetRef.current.clear()
    relayFallbackSetRef.current.clear()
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
  }, [clearIceCheckTimer])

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

  const resolveIceServers = useCallback(async (relayOverride?: boolean): Promise<RTCConfiguration> => {
    const resolved = await fetchIceConfiguration()
    const useRelay = relayOverride ?? forceRelayRef.current
    const finalConfig = withIceTransportPolicy(resolved.rtcConfig, useRelay && resolved.hasTurn)
    iceConfigRef.current = finalConfig
    if (mountedRef.current) {
      setIceProvider(resolved.provider)
      setHasTurnRelay(resolved.hasTurn)
    }
    hasTurnRelayRef.current = resolved.hasTurn
    return finalConfig
  }, [])

  const triggerRelayEscalation = useCallback(
    (peerSessionId: string, pc: RTCPeerConnection) => {
      if (!channelRef.current || !mountedRef.current) return
      const alreadyEscalated = relayFallbackSetRef.current.has(peerSessionId)
      if (alreadyEscalated && iceRestartedSetRef.current.has(peerSessionId)) return

      const shouldRelay = !alreadyEscalated && hasTurnRelayRef.current
      if (shouldRelay) {
        relayFallbackSetRef.current.add(peerSessionId)
        forceRelayRef.current = true
        setForceRelay(true)
      } else {
        iceRestartedSetRef.current.add(peerSessionId)
      }

      setCallState((cur) => (cur === 'connected' ? 'connected' : 'connecting'))
      const mine = callSessionIdRef.current
      if (mine && peerSessionId && mine < peerSessionId && typeof pc.createOffer === 'function') {
        void (async () => {
          try {
            const nextIce = await resolveIceServers(shouldRelay ? true : undefined)
            const activePc = shouldRelay && typeof pc.setConfiguration === 'function'
              ? (() => {
                  try {
                    pc.setConfiguration(nextIce)
                    return pc
                  } catch {
                    return pc
                  }
                })()
              : pc
            const restartOffer = await activePc.createOffer({
              iceRestart: true,
              offerToReceiveAudio: true,
              offerToReceiveVideo: true,
            })
            await activePc.setLocalDescription(restartOffer)
            await channelRef.current?.send({
              type: 'broadcast',
              event: 'rtc-offer',
              payload: {
                senderSessionId: callSessionIdRef.current,
                targetSessionId: peerSessionId,
                senderRole: localRole,
                senderName: localName,
                sdp: activePc.localDescription?.toJSON() || restartOffer,
              },
            })
          } catch {
            if (mountedRef.current) {
              setCallState((cur) => (cur === 'connected' ? 'connected' : 'waiting'))
            }
          }
        })()
      } else {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'rtc-ice-restart',
          payload: {
            senderSessionId: callSessionIdRef.current,
            targetSessionId: peerSessionId,
            forceRelay: shouldRelay,
          },
        })
      }
    },
    [localName, localRole, resolveIceServers]
  )

  const createPeerConnectionForPeer = useCallback(
    (
      peerSessionId: string,
      stream: MediaStream | null,
      config?: RTCConfiguration,
      options?: { isOfferer?: boolean }
    ): RTCPeerConnection | null => {
      if (typeof RTCPeerConnection === 'undefined') {
        setMediaWarning('WebRTC is not supported in this browser.')
        return null
      }

      // Preserve queued ICE candidates that may have arrived while resolving TURN/media
      closePeerConnection(peerSessionId, false)
      const pc = new RTCPeerConnection(config || iceConfigRef.current)
      pcsRef.current.set(peerSessionId, pc)

      const isOfferer = Boolean(options?.isOfferer)
      if (stream) {
        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream)
        }
      } else if (isOfferer) {
        // Unified Plan: only pre-add recvonly transceivers on the OFFERER side.
        // On the answerer side, setRemoteDescription(offer) creates matching m-lines automatically.
        try {
          pc.addTransceiver?.('audio', { direction: 'recvonly' })
          pc.addTransceiver?.('video', { direction: 'recvonly' })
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
        const refreshVideoFlag = () => {
          const hasLiveVideo = incoming
            .getVideoTracks()
            .some((t) => t.readyState === 'live' && t.enabled)
          upsertRemotePeer(peerSessionId, (prev) => ({
            ...prev,
            connected: true,
            stream: incoming,
            hasVideo: hasLiveVideo || event.track.kind === 'video',
          }))
          if (mountedRef.current) {
            setMediaVersion((v) => v + 1)
          }
        }
        event.track.onunmute = refreshVideoFlag
        event.track.onended = refreshVideoFlag
        if ('onaddtrack' in incoming) {
          incoming.onaddtrack = refreshVideoFlag
        }
        refreshVideoFlag()
        clearIceCheckTimer(peerSessionId)
        iceRestartedSetRef.current.delete(peerSessionId)
        setCallState('connected')
      }

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState
        if (state === 'connected' || state === 'completed') {
          clearIceCheckTimer(peerSessionId)
          iceRestartedSetRef.current.delete(peerSessionId)
          setCallState('connected')
          upsertRemotePeer(peerSessionId, (prev) => ({ ...prev, connected: true }))
        } else if (state === 'checking') {
          clearIceCheckTimer(peerSessionId)
          const timerId = window.setTimeout(() => {
            if (!mountedRef.current) return
            const curPc = pcsRef.current.get(peerSessionId)
            if (!curPc || curPc !== pc) return
            if (curPc.iceConnectionState === 'checking' || curPc.iceConnectionState === 'new') {
              triggerRelayEscalation(peerSessionId, curPc)
            }
          }, 8000)
          iceCheckTimersRef.current.set(peerSessionId, timerId)
        } else if (state === 'disconnected') {
          setCallState((cur) => (cur === 'connected' ? 'connecting' : cur))
          clearIceCheckTimer(peerSessionId)
          const timerId = window.setTimeout(() => {
            if (!mountedRef.current) return
            const curPc = pcsRef.current.get(peerSessionId)
            if (curPc && curPc === pc && curPc.iceConnectionState === 'disconnected') {
              triggerRelayEscalation(peerSessionId, curPc)
            }
          }, 4000)
          iceCheckTimersRef.current.set(peerSessionId, timerId)
        } else if (state === 'failed') {
          clearIceCheckTimer(peerSessionId)
          if (
            (!relayFallbackSetRef.current.has(peerSessionId) || !iceRestartedSetRef.current.has(peerSessionId)) &&
            channelRef.current
          ) {
            triggerRelayEscalation(peerSessionId, pc)
            return
          }
          upsertRemotePeer(peerSessionId, (prev) => ({ ...prev, connected: false }))
        } else if (state === 'closed') {
          clearIceCheckTimer(peerSessionId)
          upsertRemotePeer(peerSessionId, (prev) => ({ ...prev, connected: false }))
        }
      }

      return pc
    },
    [clearIceCheckTimer, closePeerConnection, triggerRelayEscalation, upsertRemotePeer]
  )

  const sendOfferToPeer = useCallback(
    async (
      peerSessionId: string,
      options?: { iceRestart?: boolean; forceRelay?: boolean }
    ) => {
      if (!channelRef.current || !peerSessionId || peerSessionId === callSessionIdRef.current) return
      if (offeringSetRef.current.has(peerSessionId) && !options?.iceRestart) return
      offeringSetRef.current.add(peerSessionId)
      try {
        const useRelay = options?.forceRelay ?? forceRelayRef.current
        const iceConfig = await resolveIceServers(useRelay ? true : undefined)
        const stream = await acquireLocalMedia()
        const existingPc = pcsRef.current.get(peerSessionId)
        const reuseExisting =
          Boolean(options?.iceRestart) &&
          !options?.forceRelay &&
          Boolean(existingPc) &&
          existingPc?.signalingState !== 'closed'

        const pc =
          reuseExisting && existingPc
            ? existingPc
            : createPeerConnectionForPeer(peerSessionId, stream, iceConfig, { isOfferer: true })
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
    if (!normalizedRoomId) return
    const runId = ++runGenerationRef.current
    const sessionKey = getCallSessionId()
    stopReadyRetryTimer()
    setCallState('initializing')
    const [stream] = await Promise.all([acquireLocalMedia(), resolveIceServers()])
    if (!mountedRef.current || runGenerationRef.current !== runId) return

    if (!isSupabaseConfigured) {
      setCallState('waiting')
      return
    }

    if (channelRef.current) {
      await supabase.removeChannel(channelRef.current)
      channelRef.current = null
    }
    if (!mountedRef.current || runGenerationRef.current !== runId) return

    const channel = supabase.channel(`meetdoc-rtc-${normalizedRoomId}`, {
      config: {
        broadcast: { self: false },
        presence: { key: sessionKey },
      },
    })
    channelRef.current = channel

    const isStalePc = (pc: RTCPeerConnection | undefined) =>
      !pc ||
      pc.iceConnectionState === 'failed' ||
      pc.iceConnectionState === 'closed' ||
      pc.signalingState === 'closed'

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{
          senderSessionId?: string
          userId: string
          role: CallParticipantRole
          name: string
        }>()
        for (const [peerKey, list] of Object.entries(state)) {
          if (!list?.length) continue
          const peer = list[0]
          const resolvedPeerId = peer.senderSessionId || peerKey
          if (!resolvedPeerId || resolvedPeerId === callSessionIdRef.current) continue
          upsertRemotePeer(resolvedPeerId, (prev) => ({
            ...prev,
            name: peer.name || prev.name,
            role: peer.role || prev.role,
          }))
          if (
            shouldInitiateOffer(resolvedPeerId) &&
            isStalePc(pcsRef.current.get(resolvedPeerId)) &&
            !offeringSetRef.current.has(resolvedPeerId)
          ) {
            void sendOfferToPeer(resolvedPeerId)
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
        const activePc = !isStalePc(existingPc)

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
        const payload = msg.payload as {
          senderSessionId?: string
          targetSessionId?: string
          forceRelay?: boolean
        }
        const peerId = payload?.senderSessionId
        if (!peerId || peerId === callSessionIdRef.current) return
        if (payload.targetSessionId && payload.targetSessionId !== callSessionIdRef.current) return
        if (payload.forceRelay) {
          relayFallbackSetRef.current.add(peerId)
          forceRelayRef.current = true
          setForceRelay(true)
        }
        if (shouldInitiateOffer(peerId)) {
          void sendOfferToPeer(peerId, { iceRestart: true, forceRelay: Boolean(payload.forceRelay) })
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
            : createPeerConnectionForPeer(peerId, media, iceConfig, { isOfferer: false })
        if (!pc) return

        try {
          if (pc.signalingState !== 'stable') {
            const isPolite = callSessionIdRef.current > peerId
            if (!isPolite) return
            if (typeof pc.setLocalDescription === 'function') {
              await pc.setLocalDescription({ type: 'rollback' }).catch(() => undefined)
            }
          }
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp))
          if (isObserver && typeof pc.getTransceivers === 'function') {
            for (const transceiver of pc.getTransceivers()) {
              try {
                if (transceiver.direction !== 'recvonly' && transceiver.direction !== 'stopped') {
                  transceiver.direction = 'recvonly'
                }
              } catch {
                // Ignore read-only direction in older browsers
              }
            }
          }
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
        if (status === 'SUBSCRIBED' && mountedRef.current && runGenerationRef.current === runId) {
          setCallState((cur) => (cur === 'initializing' ? 'waiting' : cur))
          const announceReady = () => {
            if (!channelRef.current || channelRef.current !== channel) return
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
          void channel.track({
            senderSessionId: callSessionIdRef.current,
            userId: localUserId,
            role: localRole,
            name: localName,
            joinedAt: new Date().toISOString(),
          })
          announceReady()
          // Retry peer-ready periodically while no peer is connected yet (handles flaky WiFi/mobile data)
          let retries = 0
          stopReadyRetryTimer()
          readyRetryTimerRef.current = window.setInterval(() => {
            if (!mountedRef.current || channelRef.current !== channel) {
              stopReadyRetryTimer()
              return
            }
            const hasConnectedPeer = Array.from(pcsRef.current.values()).some(
              (pc) => pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed'
            )
            // Observers keep discovering until both doctor and patient connect
            const done = isObserver
              ? Array.from(pcsRef.current.values()).filter(
                  (pc) => pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed'
                ).length >= 2
              : hasConnectedPeer
            if (done || retries >= 10) {
              stopReadyRetryTimer()
              return
            }
            retries += 1
            announceReady()
          }, 3500)
        }
      })
  }, [
    normalizedRoomId,
    getCallSessionId,
    stopReadyRetryTimer,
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
      runGenerationRef.current += 1
      stopReadyRetryTimer()
      clearIceCheckTimer()
      closePeerConnection()
      stopMediaTracks()
      if (channelRef.current) {
        void supabase.removeChannel(channelRef.current)
        channelRef.current = null
      }
    }
    // Intentionally scoped to room + autoJoin lifecycle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedRoomId, autoJoin])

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

  const toggleForceRelay = useCallback(async () => {
    const next = !forceRelayRef.current
    forceRelayRef.current = next
    setForceRelay(next)
    await resolveIceServers(next)
    if (channelRef.current) {
      for (const peerId of Array.from(pcsRef.current.keys())) {
        if (shouldInitiateOffer(peerId)) {
          await sendOfferToPeer(peerId, { iceRestart: true, forceRelay: next })
        } else {
          await channelRef.current.send({
            type: 'broadcast',
            event: 'rtc-ice-restart',
            payload: {
              senderSessionId: callSessionIdRef.current,
              targetSessionId: peerId,
              forceRelay: next,
            },
          })
        }
      }
    }
  }, [resolveIceServers, sendOfferToPeer, shouldInitiateOffer])

  const endCall = useCallback(async () => {
    stopReadyRetryTimer()
    clearIceCheckTimer()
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
  }, [clearIceCheckTimer, closePeerConnection, isObserver, localRole, stopMediaTracks, stopReadyRetryTimer])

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
    forceRelay,
    mediaVersion,
    localStream,
    remoteStream,
    remotePeer,
    remotePeers,
    chatMessages,
    toggleMic,
    toggleCam,
    toggleScreenShare,
    toggleForceRelay,
    retryMediaDevices,
    sendChatMessage,
    startOrRejoinCall,
    endCall,
  }
}
