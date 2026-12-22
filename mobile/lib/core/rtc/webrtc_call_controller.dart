import 'dart:async';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../supabase/supabase_config.dart';

class MobileChatMessage {
  final String id;
  final String senderRole;
  final String senderName;
  final String text;
  final String time;

  const MobileChatMessage({
    required this.id,
    required this.senderRole,
    required this.senderName,
    required this.text,
    required this.time,
  });
}

class MobileRemotePeer {
  final String sessionId;
  String role;
  String name;
  bool connected;
  bool micMuted;
  bool camOff;
  bool hasVideo;
  MediaStream? stream;
  RTCVideoRenderer? renderer;
  RTCPeerConnection? pc;

  MobileRemotePeer({
    required this.sessionId,
    required this.role,
    required this.name,
    this.connected = false,
    this.micMuted = false,
    this.camOff = false,
    this.hasVideo = false,
    this.stream,
    this.renderer,
    this.pc,
  });
}

enum MobileCallConnectionState {
  idle,
  initializing,
  waiting,
  connecting,
  connected,
  ended,
  error,
}

class CapturedMobileFrames {
  final Uint8List? remoteFramePng;
  final Uint8List? secondaryRemoteFramePng;
  final Uint8List? localFramePng;

  const CapturedMobileFrames({
    this.remoteFramePng,
    this.secondaryRemoteFramePng,
    this.localFramePng,
  });
}

/// Multi-peer WebRTC consultation controller sharing the exact Supabase
/// Realtime signaling protocol (`meetdoc-rtc-<meetingRoomId>`) with Web so
/// Doctor, Patient, and Admin Audit connect across different networks via TURN.
class WebRtcCallController extends ChangeNotifier {
  static const List<Map<String, dynamic>> _iceServers = [
    {'urls': 'stun:stun.l.google.com:19302'},
    {'urls': 'stun:stun1.l.google.com:19302'},
    {'urls': 'stun:stun.cloudflare.com:3478'},
    {'urls': 'stun:stun.relay.metered.ca:80'},
    {
      'urls': 'turn:openrelay.metered.ca:80',
      'username': 'openrelayproject',
      'credential': 'openrelayproject',
    },
    {
      'urls': 'turn:openrelay.metered.ca:443',
      'username': 'openrelayproject',
      'credential': 'openrelayproject',
    },
    {
      'urls': 'turn:openrelay.metered.ca:443?transport=tcp',
      'username': 'openrelayproject',
      'credential': 'openrelayproject',
    },
    {
      'urls': 'turns:openrelay.metered.ca:443?transport=tcp',
      'username': 'openrelayproject',
      'credential': 'openrelayproject',
    },
  ];

  final String meetingRoomId;
  final String localUserId;
  final String localName;
  final String localRole; // 'doctor' | 'patient' | 'admin'
  final VoidCallback? onRemoteHangup;

  final RTCVideoRenderer localRenderer = RTCVideoRenderer();
  final Map<String, MobileRemotePeer> _peers = {};
  final Map<String, List<RTCIceCandidate>> _pendingIce = {};
  final Set<String> _offeringPeers = {};
  final Set<String> _iceRestartedPeers = {};
  final List<MobileChatMessage> _chatMessages = [];

  MediaStream? _localStream;
  RealtimeChannel? _channel;
  Timer? _durationTimer;
  String? _sessionId;
  bool _disposed = false;
  bool _renderersInitialized = false;

  MobileCallConnectionState _callState = MobileCallConnectionState.idle;
  int _elapsedSeconds = 0;
  bool _micMuted = false;
  bool _camOff = false;
  bool _usingFrontCamera = true;
  String? _mediaWarning;

  WebRtcCallController({
    required this.meetingRoomId,
    required this.localUserId,
    required this.localName,
    required this.localRole,
    this.onRemoteHangup,
  }) {
    if (localRole == 'admin') {
      _micMuted = true;
      _camOff = true;
    }
  }

  bool get isObserver => localRole == 'admin';
  MobileCallConnectionState get callState => _callState;
  int get elapsedSeconds => _elapsedSeconds;
  bool get micMuted => _micMuted;
  bool get camOff => _camOff;
  String? get mediaWarning => _mediaWarning;
  bool get renderersInitialized => _renderersInitialized;
  MediaStream? get localStream => _localStream;
  List<MobileChatMessage> get chatMessages => List.unmodifiable(_chatMessages);
  List<MobileRemotePeer> get remotePeers => _peers.values.toList(growable: false);
  bool get adminObserverActive => _peers.values.any((p) => p.role == 'admin');

  MobileRemotePeer? get primaryRemotePeer {
    for (final p in _peers.values) {
      if (p.role != 'admin') return p;
    }
    return _peers.values.firstOrNull;
  }

  MobileRemotePeer? getPeerByRole(String role) {
    for (final p in _peers.values) {
      if (p.role == role) return p;
    }
    return null;
  }

  String _getSessionId() {
    if (_sessionId != null) return _sessionId!;
    final rand = Random().nextInt(0xFFFFFF).toRadixString(16).padLeft(6, '0');
    final uid = localUserId.isNotEmpty ? localUserId : localRole;
    _sessionId = '$uid-$rand';
    return _sessionId!;
  }

  bool _shouldInitiateOffer(String remoteSessionId) {
    final mine = _getSessionId();
    return remoteSessionId.isNotEmpty && mine.compareTo(remoteSessionId) < 0;
  }

  Future<void> start() async {
    if (_disposed) return;
    _callState = MobileCallConnectionState.initializing;
    notifyListeners();

    await _ensureLocalRendererAndMedia();
    if (_disposed) return;

    if (!SupabaseConfig.isConfigured || !SupabaseConfig.isInitialized) {
      _callState = MobileCallConnectionState.waiting;
      notifyListeners();
      return;
    }

    await _connectSignalingChannel();
  }

  Future<void> _ensureLocalRendererAndMedia() async {
    try {
      if (!_renderersInitialized) {
        await localRenderer.initialize();
        _renderersInitialized = true;
      }
    } catch (_) {
      // Headless unit test runtime without FlutterTexture plugin
      return;
    }

    if (isObserver) {
      _micMuted = true;
      _camOff = true;
      return;
    }

    if (_localStream != null) return;
    try {
      final stream = await navigator.mediaDevices.getUserMedia({
        'audio': true,
        'video': {
          'facingMode': _usingFrontCamera ? 'user' : 'environment',
          'width': {'ideal': 960},
          'height': {'ideal': 720},
        },
      });
      if (_disposed) {
        for (final t in stream.getTracks()) {
          await t.stop();
        }
        await stream.dispose();
        return;
      }
      _localStream = stream;
      localRenderer.srcObject = stream;
      _micMuted = false;
      _camOff = false;
      _mediaWarning = null;
    } on MissingPluginException {
      _camOff = true;
      _micMuted = true;
    } catch (e) {
      // Fallback to audio-only if camera permission unavailable
      try {
        final audioOnly = await navigator.mediaDevices.getUserMedia({
          'audio': true,
          'video': false,
        });
        if (_disposed) {
          await audioOnly.dispose();
          return;
        }
        _localStream = audioOnly;
        _camOff = true;
        _micMuted = false;
        _mediaWarning = 'Camera unavailable — Audio-only mode ($e).';
      } catch (err) {
        _camOff = true;
        _micMuted = true;
        _mediaWarning = 'Camera/mic permission unavailable: $err';
      }
    }
    if (!_disposed) notifyListeners();
  }

  Future<MobileRemotePeer> _ensurePeerEntry(
    String sessionId, {
    String? role,
    String? name,
  }) async {
    final existing = _peers[sessionId];
    if (existing != null) {
      if (role != null && role.isNotEmpty) existing.role = role;
      if (name != null && name.isNotEmpty) existing.name = name;
      return existing;
    }
    RTCVideoRenderer? renderer;
    try {
      renderer = RTCVideoRenderer();
      await renderer.initialize();
    } catch (_) {
      renderer = null;
    }
    final fallbackRole = localRole == 'doctor' ? 'patient' : 'doctor';
    final entry = MobileRemotePeer(
      sessionId: sessionId,
      role: (role != null && role.isNotEmpty) ? role : fallbackRole,
      name: (name != null && name.isNotEmpty) ? name : 'Participant',
      renderer: renderer,
    );
    _peers[sessionId] = entry;
    return entry;
  }

  Future<RTCPeerConnection?> _createPeerConnectionFor(String peerSessionId) async {
    final entry = await _ensurePeerEntry(peerSessionId);
    await _closePeerConnectionOnly(peerSessionId);

    try {
      final pc = await createPeerConnection({
        'iceServers': _iceServers,
        'sdpSemantics': 'unified-plan',
        'iceCandidatePoolSize': 4,
      });
      entry.pc = pc;

      if (_localStream != null && !isObserver) {
        for (final track in _localStream!.getTracks()) {
          await pc.addTrack(track, _localStream!);
        }
      } else {
        try {
          await pc.addTransceiver(
            kind: RTCRtpMediaType.RTCRtpMediaTypeVideo,
            init: RTCRtpTransceiverInit(direction: TransceiverDirection.RecvOnly),
          );
          await pc.addTransceiver(
            kind: RTCRtpMediaType.RTCRtpMediaTypeAudio,
            init: RTCRtpTransceiverInit(direction: TransceiverDirection.RecvOnly),
          );
        } catch (_) {
          // Safe fallback if transceiver helper unsupported
        }
      }

      pc.onIceCandidate = (candidate) {
        if (_channel == null || candidate.candidate == null) return;
        unawaited(
          _channel!.sendBroadcastMessage(
            event: 'rtc-ice',
            payload: {
              'senderSessionId': _getSessionId(),
              'targetSessionId': peerSessionId,
              'candidate': {
                'candidate': candidate.candidate,
                'sdpMid': candidate.sdpMid,
                'sdpMLineIndex': candidate.sdpMLineIndex,
              },
            },
          ),
        );
      };

      pc.onTrack = (RTCTrackEvent event) async {
        final stream = event.streams.isNotEmpty ? event.streams.first : null;
        if (stream != null) {
          entry.stream = stream;
          if (entry.renderer != null) {
            entry.renderer!.srcObject = stream;
          }
          final vTracks = stream.getVideoTracks();
          entry.hasVideo = vTracks.isNotEmpty || event.track.kind == 'video';
        } else if (event.track.kind == 'video') {
          entry.hasVideo = true;
        }
        entry.connected = true;
        _iceRestartedPeers.remove(peerSessionId);
        _markConnected();
      };

      pc.onIceConnectionState = (state) {
        if (_disposed) return;
        if (state == RTCIceConnectionState.RTCIceConnectionStateConnected ||
            state == RTCIceConnectionState.RTCIceConnectionStateCompleted) {
          entry.connected = true;
          _iceRestartedPeers.remove(peerSessionId);
          _markConnected();
        } else if (state == RTCIceConnectionState.RTCIceConnectionStateDisconnected) {
          if (_callState == MobileCallConnectionState.connected) {
            _callState = MobileCallConnectionState.connecting;
            notifyListeners();
          }
        } else if (state == RTCIceConnectionState.RTCIceConnectionStateFailed) {
          if (!_iceRestartedPeers.contains(peerSessionId) && _channel != null) {
            _iceRestartedPeers.add(peerSessionId);
            if (_shouldInitiateOffer(peerSessionId)) {
              unawaited(_sendOfferToPeer(peerSessionId, iceRestart: true));
            } else {
              unawaited(
                _channel!.sendBroadcastMessage(
                  event: 'rtc-ice-restart',
                  payload: {
                    'senderSessionId': _getSessionId(),
                    'targetSessionId': peerSessionId,
                  },
                ),
              );
            }
          } else {
            entry.connected = false;
            notifyListeners();
          }
        } else if (state == RTCIceConnectionState.RTCIceConnectionStateClosed) {
          entry.connected = false;
          notifyListeners();
        }
      };

      return pc;
    } catch (_) {
      return null;
    }
  }

  void _markConnected() {
    _callState = MobileCallConnectionState.connected;
    _durationTimer ??= Timer.periodic(const Duration(seconds: 1), (_) {
      if (!_disposed && _callState == MobileCallConnectionState.connected) {
        _elapsedSeconds++;
        notifyListeners();
      }
    });
    if (!_disposed) notifyListeners();
  }

  Future<void> _sendOfferToPeer(
    String peerSessionId, {
    bool iceRestart = false,
  }) async {
    if (_channel == null ||
        peerSessionId.isEmpty ||
        peerSessionId == _getSessionId()) {
      return;
    }
    if (_offeringPeers.contains(peerSessionId) && !iceRestart) return;
    _offeringPeers.add(peerSessionId);
    try {
      final existing = _peers[peerSessionId]?.pc;
      final pc = (iceRestart && existing != null)
          ? existing
          : await _createPeerConnectionFor(peerSessionId);
      if (pc == null) return;

      if (_callState != MobileCallConnectionState.connected) {
        _callState = MobileCallConnectionState.connecting;
        notifyListeners();
      }

      final offer = await pc.createOffer({
        'offerToReceiveAudio': true,
        'offerToReceiveVideo': true,
        if (iceRestart) 'iceRestart': true,
      });
      await pc.setLocalDescription(offer);
      await _channel!.sendBroadcastMessage(
        event: 'rtc-offer',
        payload: {
          'senderSessionId': _getSessionId(),
          'targetSessionId': peerSessionId,
          'senderRole': localRole,
          'senderName': localName,
          'sdp': {'type': offer.type, 'sdp': offer.sdp},
        },
      );
    } catch (_) {
      if (!_disposed && _callState != MobileCallConnectionState.connected) {
        _callState = MobileCallConnectionState.waiting;
        notifyListeners();
      }
    } finally {
      _offeringPeers.remove(peerSessionId);
    }
  }

  Future<void> _connectSignalingChannel() async {
    if (_channel != null) {
      await SupabaseConfig.client.removeChannel(_channel!);
      _channel = null;
    }

    final sessionKey = _getSessionId();
    final channel = SupabaseConfig.client.channel(
      'meetdoc-rtc-$meetingRoomId',
      opts: const RealtimeChannelConfig(self: false),
    );
    _channel = channel;

    channel
        .onPresenceSync((payload) {
          final presenceStates = channel.presenceState();
          for (final state in presenceStates) {
            for (final presence in state.presences) {
              final data = presence.payload;
              final peerId = state.key.isNotEmpty
                  ? state.key
                  : (data['senderSessionId']?.toString() ?? '');
              if (peerId.isEmpty || peerId == sessionKey) continue;
              final role = data['role']?.toString();
              final name = data['name']?.toString();
              unawaited(
                _ensurePeerEntry(peerId, role: role, name: name).then((_) {
                  if (_shouldInitiateOffer(peerId) && _peers[peerId]?.pc == null) {
                    return _sendOfferToPeer(peerId);
                  }
                  return null;
                }),
              );
            }
          }
        })
        .onBroadcast(
          event: 'peer-ready',
          callback: (payload) async {
            final peerId = payload['senderSessionId']?.toString() ?? '';
            final targetId = payload['targetSessionId']?.toString();
            if (peerId.isEmpty || peerId == sessionKey) return;
            if (targetId != null && targetId.isNotEmpty && targetId != sessionKey) {
              return;
            }
            await _ensurePeerEntry(
              peerId,
              role: payload['senderRole']?.toString(),
              name: payload['senderName']?.toString(),
            );
            notifyListeners();

            if (targetId == null || targetId.isEmpty) {
              await channel.sendBroadcastMessage(
                event: 'peer-ready',
                payload: {
                  'senderSessionId': sessionKey,
                  'targetSessionId': peerId,
                  'senderRole': localRole,
                  'senderName': localName,
                },
              );
            }

            if (_shouldInitiateOffer(peerId) && _peers[peerId]?.pc == null) {
              await _sendOfferToPeer(peerId);
            }
          },
        )
        .onBroadcast(
          event: 'rtc-ice-restart',
          callback: (payload) async {
            final peerId = payload['senderSessionId']?.toString() ?? '';
            final targetId = payload['targetSessionId']?.toString();
            if (peerId.isEmpty || peerId == sessionKey) return;
            if (targetId != null && targetId.isNotEmpty && targetId != sessionKey) {
              return;
            }
            if (_shouldInitiateOffer(peerId)) {
              await _sendOfferToPeer(peerId, iceRestart: true);
            }
          },
        )
        .onBroadcast(
          event: 'rtc-offer',
          callback: (payload) async {
            final peerId = payload['senderSessionId']?.toString() ?? '';
            final targetId = payload['targetSessionId']?.toString();
            final sdpMap = payload['sdp'];
            if (peerId.isEmpty || peerId == sessionKey || sdpMap is! Map) return;
            if (targetId != null && targetId.isNotEmpty && targetId != sessionKey) {
              return;
            }

            await _ensurePeerEntry(
              peerId,
              role: payload['senderRole']?.toString(),
              name: payload['senderName']?.toString(),
            );
            if (_callState != MobileCallConnectionState.connected) {
              _callState = MobileCallConnectionState.connecting;
              notifyListeners();
            }

            final pc = _peers[peerId]?.pc ?? await _createPeerConnectionFor(peerId);
            if (pc == null) return;

            try {
              await pc.setRemoteDescription(
                RTCSessionDescription(
                  sdpMap['sdp']?.toString() ?? '',
                  sdpMap['type']?.toString() ?? 'offer',
                ),
              );
              final queued = _pendingIce[peerId] ?? [];
              while (queued.isNotEmpty) {
                await pc.addCandidate(queued.removeAt(0));
              }
              final answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await channel.sendBroadcastMessage(
                event: 'rtc-answer',
                payload: {
                  'senderSessionId': sessionKey,
                  'targetSessionId': peerId,
                  'senderName': localName,
                  'senderRole': localRole,
                  'sdp': {'type': answer.type, 'sdp': answer.sdp},
                },
              );
            } catch (_) {
              if (!_disposed && _callState != MobileCallConnectionState.connected) {
                _callState = MobileCallConnectionState.waiting;
                notifyListeners();
              }
            }
          },
        )
        .onBroadcast(
          event: 'rtc-answer',
          callback: (payload) async {
            final peerId = payload['senderSessionId']?.toString() ?? '';
            final targetId = payload['targetSessionId']?.toString();
            final sdpMap = payload['sdp'];
            if (peerId.isEmpty || peerId == sessionKey || sdpMap is! Map) return;
            if (targetId != null && targetId.isNotEmpty && targetId != sessionKey) {
              return;
            }
            final entry = await _ensurePeerEntry(
              peerId,
              role: payload['senderRole']?.toString(),
              name: payload['senderName']?.toString(),
            );
            final pc = entry.pc;
            if (pc == null) return;
            try {
              await pc.setRemoteDescription(
                RTCSessionDescription(
                  sdpMap['sdp']?.toString() ?? '',
                  sdpMap['type']?.toString() ?? 'answer',
                ),
              );
              final queued = _pendingIce[peerId] ?? [];
              while (queued.isNotEmpty) {
                await pc.addCandidate(queued.removeAt(0));
              }
            } catch (_) {
              // Ignore duplicate answer
            }
          },
        )
        .onBroadcast(
          event: 'rtc-ice',
          callback: (payload) async {
            final peerId = payload['senderSessionId']?.toString() ?? '';
            final targetId = payload['targetSessionId']?.toString();
            final candMap = payload['candidate'];
            if (peerId.isEmpty || peerId == sessionKey || candMap is! Map) return;
            if (targetId != null && targetId.isNotEmpty && targetId != sessionKey) {
              return;
            }
            final candidate = RTCIceCandidate(
              candMap['candidate']?.toString(),
              candMap['sdpMid']?.toString(),
              (candMap['sdpMLineIndex'] as num?)?.toInt(),
            );
            final pc = _peers[peerId]?.pc;
            if (pc == null) {
              _pendingIce.putIfAbsent(peerId, () => []).add(candidate);
              return;
            }
            try {
              await pc.addCandidate(candidate);
            } catch (_) {
              _pendingIce.putIfAbsent(peerId, () => []).add(candidate);
            }
          },
        )
        .onBroadcast(
          event: 'media-state',
          callback: (payload) async {
            final peerId = payload['senderSessionId']?.toString() ?? '';
            if (peerId.isEmpty || peerId == sessionKey) return;
            final entry = await _ensurePeerEntry(
              peerId,
              role: payload['senderRole']?.toString(),
              name: payload['senderName']?.toString(),
            );
            entry.micMuted = payload['micMuted'] == true;
            entry.camOff = payload['camOff'] == true;
            notifyListeners();
          },
        )
        .onBroadcast(
          event: 'chat-message',
          callback: (payload) {
            final senderId = payload['senderSessionId']?.toString() ?? '';
            final text = payload['text']?.toString() ?? '';
            if (senderId == sessionKey || text.isEmpty) return;
            _chatMessages.add(
              MobileChatMessage(
                id: payload['id']?.toString() ??
                    DateTime.now().millisecondsSinceEpoch.toString(),
                senderRole: payload['senderRole']?.toString() ?? 'patient',
                senderName: payload['senderName']?.toString() ?? 'Participant',
                text: text,
                time: payload['time']?.toString() ?? '',
              ),
            );
            notifyListeners();
          },
        )
        .onBroadcast(
          event: 'peer-left',
          callback: (payload) async {
            final peerId = payload['senderSessionId']?.toString() ?? '';
            if (peerId.isEmpty || peerId == sessionKey) return;
            await _disposePeer(peerId);
            notifyListeners();
          },
        )
        .onBroadcast(
          event: 'call-ended',
          callback: (payload) async {
            final peerId = payload['senderSessionId']?.toString() ?? '';
            final role = payload['senderRole']?.toString() ?? '';
            if (peerId == sessionKey) return;
            if (role == 'admin') {
              await _disposePeer(peerId);
              notifyListeners();
              return;
            }
            await _disposeAllPeers();
            _callState = MobileCallConnectionState.waiting;
            notifyListeners();
            onRemoteHangup?.call();
          },
        );

    channel.subscribe((status, [error]) {
      if (status == RealtimeSubscribeStatus.subscribed && !_disposed) {
        if (_callState == MobileCallConnectionState.initializing) {
          _callState = MobileCallConnectionState.waiting;
          notifyListeners();
        }
        unawaited(
          channel.track({
            'senderSessionId': sessionKey,
            'userId': localUserId,
            'role': localRole,
            'name': localName,
            'joinedAt': DateTime.now().toUtc().toIso8601String(),
          }),
        );
        unawaited(
          channel.sendBroadcastMessage(
            event: 'peer-ready',
            payload: {
              'senderSessionId': sessionKey,
              'senderRole': localRole,
              'senderName': localName,
            },
          ),
        );
        unawaited(_broadcastMediaState());
      }
    });
  }

  Future<void> _broadcastMediaState() async {
    if (_channel == null) return;
    await _channel!.sendBroadcastMessage(
      event: 'media-state',
      payload: {
        'senderSessionId': _getSessionId(),
        'senderRole': localRole,
        'senderName': localName,
        'micMuted': _micMuted,
        'camOff': _camOff,
      },
    );
  }

  void toggleMic() {
    if (isObserver) return;
    _micMuted = !_micMuted;
    final stream = _localStream;
    if (stream != null) {
      for (final track in stream.getAudioTracks()) {
        track.enabled = !_micMuted;
      }
    }
    unawaited(_broadcastMediaState());
    notifyListeners();
  }

  void toggleCam() {
    if (isObserver) return;
    _camOff = !_camOff;
    final stream = _localStream;
    if (stream != null) {
      for (final track in stream.getVideoTracks()) {
        track.enabled = !_camOff;
      }
    }
    unawaited(_broadcastMediaState());
    notifyListeners();
  }

  Future<void> switchCamera() async {
    final track = _localStream?.getVideoTracks().firstOrNull;
    if (track == null) return;
    try {
      await Helper.switchCamera(track);
      _usingFrontCamera = !_usingFrontCamera;
      notifyListeners();
    } catch (_) {
      // Ignore on unsupported camera hardware
    }
  }

  void sendChatMessage(String text) {
    final trimmed = text.trim();
    if (trimmed.isEmpty) return;
    final now = DateTime.now();
    final timeStr =
        '${now.hour.toString().padLeft(2, '0')}:${now.minute.toString().padLeft(2, '0')}';
    final msg = MobileChatMessage(
      id: '${now.millisecondsSinceEpoch}',
      senderRole: localRole,
      senderName: localName,
      text: trimmed,
      time: timeStr,
    );
    _chatMessages.add(msg);
    notifyListeners();
    if (_channel != null) {
      unawaited(
        _channel!.sendBroadcastMessage(
          event: 'chat-message',
          payload: {
            'id': msg.id,
            'senderSessionId': _getSessionId(),
            'senderRole': localRole,
            'senderName': localName,
            'text': trimmed,
            'time': timeStr,
          },
        ),
      );
    }
  }

  Future<Uint8List?> _safeCaptureTrackFrame(MediaStreamTrack? track) async {
    if (track == null || !track.enabled) return null;
    try {
      final buf = await track.captureFrame();
      final bytes = Uint8List.fromList(buf.asUint8List());
      return bytes.isEmpty ? null : bytes;
    } catch (_) {
      return null;
    }
  }

  /// Sequentially captures actual PNG frames from the live remote & local WebRTC
  /// video tracks (captureFrame writes to a shared temp file on flutter_webrtc).
  Future<CapturedMobileFrames> captureLiveVideoFrames() async {
    if (isObserver) {
      final docTrack = getPeerByRole('doctor')?.stream?.getVideoTracks().firstOrNull;
      final patTrack = getPeerByRole('patient')?.stream?.getVideoTracks().firstOrNull;
      final docBytes = await _safeCaptureTrackFrame(docTrack);
      final patBytes = await _safeCaptureTrackFrame(patTrack);
      return CapturedMobileFrames(
        remoteFramePng: docBytes,
        secondaryRemoteFramePng: patBytes,
      );
    }

    final remoteTrack = primaryRemotePeer?.stream?.getVideoTracks().firstOrNull;
    final localTrack =
        !_camOff ? _localStream?.getVideoTracks().firstOrNull : null;
    final remoteBytes = await _safeCaptureTrackFrame(remoteTrack);
    final localBytes = await _safeCaptureTrackFrame(localTrack);
    return CapturedMobileFrames(
      remoteFramePng: remoteBytes,
      localFramePng: localBytes,
    );
  }

  Future<void> _closePeerConnectionOnly(String peerSessionId) async {
    _pendingIce.remove(peerSessionId);
    _offeringPeers.remove(peerSessionId);
    _iceRestartedPeers.remove(peerSessionId);
    final entry = _peers[peerSessionId];
    if (entry?.pc != null) {
      try {
        await entry!.pc!.close();
      } catch (_) {}
      entry!.pc = null;
    }
  }

  Future<void> _disposePeer(String peerSessionId) async {
    await _closePeerConnectionOnly(peerSessionId);
    final entry = _peers.remove(peerSessionId);
    if (entry != null) {
      try {
        entry.renderer?.srcObject = null;
        await entry.renderer?.dispose();
      } catch (_) {}
    }
  }

  Future<void> _disposeAllPeers() async {
    final ids = _peers.keys.toList();
    for (final id in ids) {
      await _disposePeer(id);
    }
  }

  Future<void> endCall() async {
    _durationTimer?.cancel();
    _durationTimer = null;
    if (_channel != null) {
      try {
        await _channel!.sendBroadcastMessage(
          event: isObserver ? 'peer-left' : 'call-ended',
          payload: {
            'senderSessionId': _getSessionId(),
            'senderRole': localRole,
          },
        );
        await SupabaseConfig.client.removeChannel(_channel!);
      } catch (_) {}
      _channel = null;
    }
    await _disposeAllPeers();
    if (_localStream != null) {
      try {
        for (final t in _localStream!.getTracks()) {
          await t.stop();
        }
        await _localStream!.dispose();
      } catch (_) {}
      _localStream = null;
    }
    try {
      localRenderer.srcObject = null;
    } catch (_) {}
    _callState = MobileCallConnectionState.ended;
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _durationTimer?.cancel();
    unawaited(endCall());
    if (_renderersInitialized) {
      unawaited(localRenderer.dispose());
    }
    super.dispose();
  }
}
