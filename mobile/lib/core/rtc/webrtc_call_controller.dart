import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:http/http.dart' as http;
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
  static const _permissionsChannel = MethodChannel('meetdoc/permissions');

  static const List<Map<String, dynamic>> _fallbackIceServers = [
    {'urls': 'stun:stun.l.google.com:19302'},
    {'urls': 'stun:stun1.l.google.com:19302'},
    {'urls': 'stun:stun2.l.google.com:19302'},
    {'urls': 'stun:stun3.l.google.com:19302'},
    {'urls': 'stun:stun4.l.google.com:19302'},
    {'urls': 'stun:stun.cloudflare.com:3478'},
    {'urls': 'stun:stun.relay.metered.ca:80'},
    {
      'urls': 'turns:openrelay.metered.ca:443?transport=tcp',
      'username': 'openrelayproject',
      'credential': 'openrelayproject',
    },
    {
      'urls': 'turn:openrelay.metered.ca:443?transport=tcp',
      'username': 'openrelayproject',
      'credential': 'openrelayproject',
    },
    {
      'urls': 'turn:openrelay.metered.ca:443',
      'username': 'openrelayproject',
      'credential': 'openrelayproject',
    },
    {
      'urls': 'turn:openrelay.metered.ca:80',
      'username': 'openrelayproject',
      'credential': 'openrelayproject',
    },
  ];

  static List<Map<String, dynamic>>? _cachedIceServers;
  static String _cachedIceProvider = 'openrelay_fallback';
  static DateTime? _cachedIceExpiresAt;

  static String _normalizeRoomId(String roomId) => roomId.trim().toLowerCase();

  static bool _listHasTurn(List<Map<String, dynamic>> servers) {
    for (final entry in servers) {
      final raw = entry['urls'];
      final urls = raw is List ? raw : [raw];
      for (final u in urls) {
        final lower = (u?.toString() ?? '').trim().toLowerCase();
        if (lower.startsWith('turn:') || lower.startsWith('turns:')) {
          return true;
        }
      }
    }
    return false;
  }

  final String meetingRoomId;
  final String localUserId;
  final String localName;
  final String localRole; // 'doctor' | 'patient' | 'admin'
  final VoidCallback? onRemoteHangup;

  final RTCVideoRenderer localRenderer = RTCVideoRenderer();
  final Map<String, MobileRemotePeer> _peers = {};
  final Map<String, List<RTCIceCandidate>> _pendingIce = {};
  final Map<String, Timer> _iceCheckTimers = {};
  final Set<String> _offeringPeers = {};
  final Set<String> _iceRestartedPeers = {};
  final Set<String> _relayFallbackPeers = {};
  final Set<String> _hasRemoteDescPeers = {};
  final List<MobileChatMessage> _chatMessages = [];

  MediaStream? _localStream;
  RealtimeChannel? _channel;
  Timer? _durationTimer;
  Timer? _readyRetryTimer;
  String? _sessionId;
  bool _disposed = false;
  bool _renderersInitialized = false;
  int _runGeneration = 0;

  List<Map<String, dynamic>> _activeIceServers = _fallbackIceServers;
  String _iceProvider = 'openrelay_fallback';
  bool _hasTurnRelay = true;
  bool _forceRelay = false;

  MobileCallConnectionState _callState = MobileCallConnectionState.idle;
  int _elapsedSeconds = 0;
  bool _micMuted = false;
  bool _camOff = false;
  bool _usingFrontCamera = true;
  bool _permissionDenied = false;
  bool _permissionPermanentlyDenied = false;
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
  bool get permissionDenied => _permissionDenied;
  bool get permissionPermanentlyDenied => _permissionPermanentlyDenied;
  String? get mediaWarning => _mediaWarning;
  bool get renderersInitialized => _renderersInitialized;
  String get iceProvider => _iceProvider;
  bool get hasTurnRelay => _hasTurnRelay;
  bool get forceRelay => _forceRelay;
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

  Future<Map<String, bool>> _requestNativeCallPermissions() async {
    try {
      final raw = await _permissionsChannel
          .invokeMapMethod<String, dynamic>('requestCallPermissions');
      if (raw == null) {
        return {'camera': true, 'microphone': true, 'permanentlyDenied': false};
      }
      return {
        'camera': raw['camera'] == true,
        'microphone': raw['microphone'] == true,
        'permanentlyDenied': raw['permanentlyDenied'] == true,
      };
    } on MissingPluginException {
      return {'camera': true, 'microphone': true, 'permanentlyDenied': false};
    } catch (_) {
      return {'camera': true, 'microphone': true, 'permanentlyDenied': false};
    }
  }

  Future<void> openPermissionSettings() async {
    try {
      await _permissionsChannel.invokeMethod<bool>('openAppSettings');
    } on MissingPluginException {
      // Ignored outside Android runtime
    } catch (_) {}
  }

  Future<void> retryMedia() async {
    if (_disposed || isObserver) return;
    _localStream = null;
    await _ensureLocalRendererAndMedia();
    final stream = _localStream;
    if (stream == null) return;
    for (final entry in _peers.entries) {
      final pc = entry.value.pc;
      if (pc == null) continue;
      for (final track in stream.getTracks()) {
        try {
          final senders = await pc.getSenders();
          RTCRtpSender? existing;
          for (final s in senders) {
            if (s.track?.kind == track.kind) {
              existing = s;
              break;
            }
          }
          if (existing != null) {
            await existing.replaceTrack(track);
          } else {
            await pc.addTrack(track, stream);
          }
        } catch (_) {}
      }
      if (_shouldInitiateOffer(entry.key)) {
        await _sendOfferToPeer(entry.key, iceRestart: true);
      }
    }
    if (!_disposed) notifyListeners();
  }

  Future<void> _resolveIceServers() async {
    final now = DateTime.now().toUtc();
    if (_cachedIceServers != null &&
        _cachedIceExpiresAt != null &&
        now.isBefore(_cachedIceExpiresAt!)) {
      _activeIceServers = _cachedIceServers!;
      _iceProvider = _cachedIceProvider;
      _hasTurnRelay = _listHasTurn(_activeIceServers);
      return;
    }

    final base = SupabaseConfig.apiBaseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    if (base.isEmpty || !base.startsWith('http')) {
      _activeIceServers = _fallbackIceServers;
      _iceProvider = 'openrelay_fallback';
      _hasTurnRelay = _listHasTurn(_activeIceServers);
      return;
    }

    try {
      final resp = await http
          .get(Uri.parse('$base/webrtc/ice-servers'))
          .timeout(const Duration(seconds: 3));
      if (resp.statusCode >= 200 && resp.statusCode < 300) {
        final decoded = jsonDecode(resp.body);
        if (decoded is Map<String, dynamic> && decoded['iceServers'] is List) {
          final parsed = <Map<String, dynamic>>[];
          for (final item in decoded['iceServers'] as List) {
            if (item is Map && item['urls'] != null) {
              parsed.add(Map<String, dynamic>.from(item));
            }
          }
          if (parsed.isNotEmpty) {
            final ttl = (decoded['ttlSeconds'] as num?)?.toInt() ?? 3600;
            final cacheSecs = (ttl - 60).clamp(30, 1800);
            _cachedIceServers = parsed;
            _cachedIceProvider = decoded['provider']?.toString() ?? 'backend';
            _cachedIceExpiresAt = now.add(Duration(seconds: cacheSecs));
            _activeIceServers = parsed;
            _iceProvider = _cachedIceProvider;
            _hasTurnRelay = _listHasTurn(parsed);
            return;
          }
        }
      }
    } catch (_) {
      // Fallback to built-in STUN + OpenRelay TURN servers
    }
    _activeIceServers = _fallbackIceServers;
    _iceProvider = 'openrelay_fallback';
    _hasTurnRelay = _listHasTurn(_activeIceServers);
  }

  void _clearIceCheckTimer([String? peerSessionId]) {
    if (peerSessionId != null) {
      _iceCheckTimers.remove(peerSessionId)?.cancel();
      return;
    }
    for (final t in _iceCheckTimers.values) {
      t.cancel();
    }
    _iceCheckTimers.clear();
  }

  void _stopReadyRetryTimer() {
    _readyRetryTimer?.cancel();
    _readyRetryTimer = null;
  }

  bool _isStalePc(MobileRemotePeer? entry) {
    final pc = entry?.pc;
    if (pc == null) return true;
    return pc.iceConnectionState ==
            RTCIceConnectionState.RTCIceConnectionStateFailed ||
        pc.iceConnectionState ==
            RTCIceConnectionState.RTCIceConnectionStateClosed ||
        pc.signalingState == RTCSignalingState.RTCSignalingStateClosed;
  }

  Future<void> _triggerRelayEscalation(
    String peerSessionId,
    RTCPeerConnection pc,
  ) async {
    if (_disposed || _channel == null) return;
    final alreadyRelayed = _relayFallbackPeers.contains(peerSessionId);
    if (alreadyRelayed && _iceRestartedPeers.contains(peerSessionId)) return;

    final shouldRelay = !alreadyRelayed && _hasTurnRelay;
    if (shouldRelay) {
      _relayFallbackPeers.add(peerSessionId);
      _forceRelay = true;
    } else {
      _iceRestartedPeers.add(peerSessionId);
    }

    if (_callState != MobileCallConnectionState.connected) {
      _callState = MobileCallConnectionState.connecting;
      if (!_disposed) notifyListeners();
    }

    if (_shouldInitiateOffer(peerSessionId)) {
      await _sendOfferToPeer(
        peerSessionId,
        iceRestart: true,
        forceRelay: shouldRelay,
      );
    } else {
      try {
        await _channel!.sendBroadcastMessage(
          event: 'rtc-ice-restart',
          payload: {
            'senderSessionId': _getSessionId(),
            'targetSessionId': peerSessionId,
            'forceRelay': shouldRelay,
          },
        );
      } catch (_) {}
    }
  }

  Future<void> start() async {
    if (_disposed) return;
    final runId = ++_runGeneration;
    _stopReadyRetryTimer();
    _callState = MobileCallConnectionState.initializing;
    notifyListeners();

    await Future.wait([
      _ensureLocalRendererAndMedia(),
      _resolveIceServers(),
    ]);
    if (_disposed || runId != _runGeneration) return;

    if (!SupabaseConfig.isConfigured || !SupabaseConfig.isInitialized) {
      _callState = MobileCallConnectionState.waiting;
      notifyListeners();
      return;
    }

    await _connectSignalingChannel(runId);
  }

  Future<void> toggleForceRelay() async {
    _forceRelay = !_forceRelay;
    notifyListeners();
    await _resolveIceServers();
    if (_channel == null) return;
    final ids = _peers.keys.toList();
    for (final peerId in ids) {
      if (_shouldInitiateOffer(peerId)) {
        await _sendOfferToPeer(peerId, iceRestart: true, forceRelay: _forceRelay);
      } else {
        try {
          await _channel!.sendBroadcastMessage(
            event: 'rtc-ice-restart',
            payload: {
              'senderSessionId': _getSessionId(),
              'targetSessionId': peerId,
              'forceRelay': _forceRelay,
            },
          );
        } catch (_) {}
      }
    }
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

    final perms = await _requestNativeCallPermissions();
    final camAllowed = perms['camera'] ?? true;
    final micAllowed = perms['microphone'] ?? true;
    _permissionPermanentlyDenied = perms['permanentlyDenied'] ?? false;

    if (!camAllowed && !micAllowed) {
      _permissionDenied = true;
      _camOff = true;
      _micMuted = true;
      _mediaWarning =
          'Camera & microphone permission is disabled. Allow access to start video and audio.';
      if (!_disposed) notifyListeners();
      return;
    }

    _permissionDenied = !camAllowed || !micAllowed;

    try {
      final stream = await navigator.mediaDevices.getUserMedia({
        'audio': micAllowed,
        'video': camAllowed
            ? {
                'facingMode': _usingFrontCamera ? 'user' : 'environment',
                'width': {'ideal': 960},
                'height': {'ideal': 720},
              }
            : false,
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
      _micMuted = !micAllowed;
      _camOff = !camAllowed;
      _mediaWarning = _permissionDenied
          ? (!camAllowed
              ? 'Camera permission is disabled — Audio-only mode active.'
              : 'Microphone permission is disabled — Video-only mode active.')
          : null;
    } on MissingPluginException {
      _camOff = true;
      _micMuted = true;
    } catch (e) {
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
        _permissionDenied = true;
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

  Future<RTCPeerConnection?> _createPeerConnectionFor(
    String peerSessionId, {
    required bool isOfferer,
    bool? forceRelayOverride,
  }) async {
    final entry = await _ensurePeerEntry(peerSessionId);
    await _closePeerConnectionOnly(peerSessionId, clearPendingIce: false);
    final useRelay = (forceRelayOverride ?? _forceRelay) && _hasTurnRelay;

    try {
      final pc = await createPeerConnection({
        'iceServers': _activeIceServers,
        'sdpSemantics': 'unified-plan',
        'iceCandidatePoolSize': 4,
        'iceTransportPolicy': useRelay ? 'relay' : 'all',
      });
      entry.pc = pc;

      if (_localStream != null && !isObserver) {
        for (final track in _localStream!.getTracks()) {
          await pc.addTrack(track, _localStream!);
        }
      } else if (isOfferer) {
        try {
          await pc.addTransceiver(
            kind: RTCRtpMediaType.RTCRtpMediaTypeAudio,
            init: RTCRtpTransceiverInit(direction: TransceiverDirection.RecvOnly),
          );
          await pc.addTransceiver(
            kind: RTCRtpMediaType.RTCRtpMediaTypeVideo,
            init: RTCRtpTransceiverInit(direction: TransceiverDirection.RecvOnly),
          );
        } catch (_) {}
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
        MediaStream? stream =
            event.streams.isNotEmpty ? event.streams.first : entry.stream;
        if (stream == null) {
          try {
            stream = await createLocalMediaStream('remote-$peerSessionId');
            await stream.addTrack(event.track);
          } catch (_) {
            stream = null;
          }
        } else if (event.streams.isEmpty) {
          try {
            await stream.addTrack(event.track);
          } catch (_) {}
        }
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
        _clearIceCheckTimer(peerSessionId);
        _iceRestartedPeers.remove(peerSessionId);
        _markConnected();
      };

      pc.onIceConnectionState = (state) {
        if (_disposed) return;
        if (state == RTCIceConnectionState.RTCIceConnectionStateConnected ||
            state == RTCIceConnectionState.RTCIceConnectionStateCompleted) {
          _clearIceCheckTimer(peerSessionId);
          entry.connected = true;
          _iceRestartedPeers.remove(peerSessionId);
          _markConnected();
        } else if (state ==
            RTCIceConnectionState.RTCIceConnectionStateChecking) {
          _clearIceCheckTimer(peerSessionId);
          _iceCheckTimers[peerSessionId] = Timer(
            const Duration(seconds: 8),
            () {
              if (_disposed || _peers[peerSessionId]?.pc != pc) return;
              final cur = pc.iceConnectionState;
              if (cur ==
                      RTCIceConnectionState.RTCIceConnectionStateChecking ||
                  cur == RTCIceConnectionState.RTCIceConnectionStateNew) {
                unawaited(_triggerRelayEscalation(peerSessionId, pc));
              }
            },
          );
        } else if (state ==
            RTCIceConnectionState.RTCIceConnectionStateDisconnected) {
          if (_callState == MobileCallConnectionState.connected) {
            _callState = MobileCallConnectionState.connecting;
            notifyListeners();
          }
          _clearIceCheckTimer(peerSessionId);
          _iceCheckTimers[peerSessionId] = Timer(
            const Duration(seconds: 4),
            () {
              if (_disposed || _peers[peerSessionId]?.pc != pc) return;
              if (pc.iceConnectionState ==
                  RTCIceConnectionState.RTCIceConnectionStateDisconnected) {
                unawaited(_triggerRelayEscalation(peerSessionId, pc));
              }
            },
          );
        } else if (state ==
            RTCIceConnectionState.RTCIceConnectionStateFailed) {
          _clearIceCheckTimer(peerSessionId);
          if ((!_relayFallbackPeers.contains(peerSessionId) ||
                  !_iceRestartedPeers.contains(peerSessionId)) &&
              _channel != null) {
            unawaited(_triggerRelayEscalation(peerSessionId, pc));
          } else {
            entry.connected = false;
            notifyListeners();
          }
        } else if (state ==
            RTCIceConnectionState.RTCIceConnectionStateClosed) {
          _clearIceCheckTimer(peerSessionId);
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
    bool forceRelay = false,
  }) async {
    if (_channel == null ||
        peerSessionId.isEmpty ||
        peerSessionId == _getSessionId()) {
      return;
    }
    if (_offeringPeers.contains(peerSessionId) && !iceRestart) return;
    _offeringPeers.add(peerSessionId);
    try {
      await _resolveIceServers();
      final existing = _peers[peerSessionId]?.pc;
      final reuseExisting = iceRestart &&
          !forceRelay &&
          existing != null &&
          existing.signalingState != RTCSignalingState.RTCSignalingStateClosed;
      final pc = reuseExisting
          ? existing
          : await _createPeerConnectionFor(
              peerSessionId,
              isOfferer: true,
              forceRelayOverride: forceRelay ? true : null,
            );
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

  Future<void> _connectSignalingChannel(int runId) async {
    if (_channel != null) {
      await SupabaseConfig.client.removeChannel(_channel!);
      _channel = null;
    }
    if (_disposed || runId != _runGeneration) return;

    final sessionKey = _getSessionId();
    final roomId = _normalizeRoomId(meetingRoomId);
    final channel = SupabaseConfig.client.channel(
      'meetdoc-rtc-$roomId',
      opts: const RealtimeChannelConfig(self: false),
    );
    _channel = channel;

    Future<void> drainPendingIce(String peerId, RTCPeerConnection pc) async {
      final queued = _pendingIce.remove(peerId) ?? [];
      for (final cand in queued) {
        try {
          await pc.addCandidate(cand);
        } catch (_) {}
      }
    }

    channel
        .onPresenceSync((payload) {
          final presenceStates = channel.presenceState();
          for (final state in presenceStates) {
            for (final presence in state.presences) {
              final data = presence.payload;
              final payloadSessionId =
                  data['senderSessionId']?.toString().trim() ?? '';
              final peerId = payloadSessionId.isNotEmpty
                  ? payloadSessionId
                  : state.key;
              if (peerId.isEmpty || peerId == sessionKey) continue;
              final role = data['role']?.toString();
              final name = data['name']?.toString();
              unawaited(
                _ensurePeerEntry(peerId, role: role, name: name).then((entry) {
                  if (_shouldInitiateOffer(peerId) &&
                      _isStalePc(entry) &&
                      !_offeringPeers.contains(peerId)) {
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
            final entry = await _ensurePeerEntry(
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

            if (_shouldInitiateOffer(peerId) &&
                _isStalePc(entry) &&
                !_offeringPeers.contains(peerId)) {
              await _sendOfferToPeer(peerId);
            }
          },
        )
        .onBroadcast(
          event: 'rtc-ice-restart',
          callback: (payload) async {
            final peerId = payload['senderSessionId']?.toString() ?? '';
            final targetId = payload['targetSessionId']?.toString();
            final wantRelay = payload['forceRelay'] == true;
            if (peerId.isEmpty || peerId == sessionKey) return;
            if (targetId != null && targetId.isNotEmpty && targetId != sessionKey) {
              return;
            }
            if (wantRelay) {
              _relayFallbackPeers.add(peerId);
              _forceRelay = true;
              notifyListeners();
            }
            if (_shouldInitiateOffer(peerId)) {
              await _sendOfferToPeer(
                peerId,
                iceRestart: true,
                forceRelay: wantRelay,
              );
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

            await _resolveIceServers();
            final existingPc = _peers[peerId]?.pc;
            final canReuse = existingPc != null &&
                existingPc.signalingState !=
                    RTCSignalingState.RTCSignalingStateClosed;
            final pc = canReuse
                ? existingPc
                : await _createPeerConnectionFor(peerId, isOfferer: false);
            if (pc == null) return;

            try {
              if (pc.signalingState != null &&
                  pc.signalingState !=
                      RTCSignalingState.RTCSignalingStateStable) {
                final isPolite = sessionKey.compareTo(peerId) > 0;
                if (!isPolite) return;
                try {
                  await pc.setLocalDescription(
                    RTCSessionDescription('', 'rollback'),
                  );
                } catch (_) {}
              }
              await pc.setRemoteDescription(
                RTCSessionDescription(
                  sdpMap['sdp']?.toString() ?? '',
                  sdpMap['type']?.toString() ?? 'offer',
                ),
              );
              _hasRemoteDescPeers.add(peerId);
              if (isObserver) {
                try {
                  final transceivers = await pc.getTransceivers();
                  for (final t in transceivers) {
                    final dir = await t.getCurrentDirection();
                    if (dir != TransceiverDirection.RecvOnly) {
                      await t.setDirection(TransceiverDirection.RecvOnly);
                    }
                  }
                } catch (_) {}
              }
              await drainPendingIce(peerId, pc);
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
              _hasRemoteDescPeers.add(peerId);
              await drainPendingIce(peerId, pc);
            } catch (_) {}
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
            if (pc == null || !_hasRemoteDescPeers.contains(peerId)) {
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
      if (status == RealtimeSubscribeStatus.subscribed &&
          !_disposed &&
          runId == _runGeneration) {
        if (_callState == MobileCallConnectionState.initializing) {
          _callState = MobileCallConnectionState.waiting;
          notifyListeners();
        }
        void announceReady() {
          if (_disposed || _channel != channel) return;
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

        unawaited(
          channel.track({
            'senderSessionId': sessionKey,
            'userId': localUserId,
            'role': localRole,
            'name': localName,
            'joinedAt': DateTime.now().toUtc().toIso8601String(),
          }),
        );
        announceReady();
        var retries = 0;
        _stopReadyRetryTimer();
        _readyRetryTimer = Timer.periodic(
          const Duration(milliseconds: 3500),
          (_) {
            if (_disposed || _channel != channel) {
              _stopReadyRetryTimer();
              return;
            }
            final connectedCount =
                _peers.values.where((p) => p.connected).length;
            final done =
                isObserver ? connectedCount >= 2 : connectedCount >= 1;
            if (done || retries >= 10) {
              _stopReadyRetryTimer();
              return;
            }
            retries++;
            announceReady();
          },
        );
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
    } catch (_) {}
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

  // flutter_webrtc 1.8.0 writes EVERY captureFrame() call to ONE hardcoded
  // temp file (`${tempDir}/captureFrame.png`). Calling two tracks in parallel
  // corrupts the JPEG bytes and causes random capture failures. Serialize all
  // captureFrame() calls strictly one at a time.
  static Future<void>? _activeCaptureLock;

  Future<Uint8List?> _safeCaptureTrackFrame(MediaStreamTrack? track) async {
    if (track == null || !track.enabled) return null;
    while (_activeCaptureLock != null) {
      try {
        await _activeCaptureLock;
      } catch (_) {}
    }
    final completer = Completer<void>();
    _activeCaptureLock = completer.future;
    try {
      final buf = await track
          .captureFrame()
          .timeout(const Duration(seconds: 3));
      final bytes = Uint8List.fromList(buf.asUint8List());
      return bytes.length < 512 ? null : bytes;
    } catch (e) {
      debugPrint('[CallSnapshot] track.captureFrame notice: $e');
      return null;
    } finally {
      if (_activeCaptureLock == completer.future) {
        _activeCaptureLock = null;
      }
      if (!completer.isCompleted) completer.complete();
    }
  }

  /// Captures active video track frames **sequentially** (never concurrently)
  /// to avoid flutter_webrtc's single-file `captureFrame.png` race condition.
  /// Doctor track is always captured first.
  Future<CapturedMobileFrames> captureLiveVideoFrames() async {
    if (isObserver) {
      final docTrack =
          getPeerByRole('doctor')?.stream?.getVideoTracks().firstOrNull;
      final patTrack =
          getPeerByRole('patient')?.stream?.getVideoTracks().firstOrNull;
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

    if (localRole == 'doctor') {
      // Doctor device: capture doctor's own camera first, then patient remote.
      final localBytes = await _safeCaptureTrackFrame(localTrack);
      final remoteBytes = await _safeCaptureTrackFrame(remoteTrack);
      return CapturedMobileFrames(
        remoteFramePng: remoteBytes,
        localFramePng: localBytes,
      );
    }

    // Patient device: capture doctor (remote) first, then patient (local).
    final remoteBytes = await _safeCaptureTrackFrame(remoteTrack);
    final localBytes = await _safeCaptureTrackFrame(localTrack);
    return CapturedMobileFrames(
      remoteFramePng: remoteBytes,
      localFramePng: localBytes,
    );
  }

  Future<void> _closePeerConnectionOnly(
    String peerSessionId, {
    bool clearPendingIce = true,
  }) async {
    _clearIceCheckTimer(peerSessionId);
    _hasRemoteDescPeers.remove(peerSessionId);
    if (clearPendingIce) {
      _pendingIce.remove(peerSessionId);
      _iceRestartedPeers.remove(peerSessionId);
      _relayFallbackPeers.remove(peerSessionId);
    }
    _offeringPeers.remove(peerSessionId);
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
    _runGeneration++;
    _stopReadyRetryTimer();
    _clearIceCheckTimer();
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
