import 'dart:async';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/rtc/call_screenshot_scheduler.dart';
import '../../core/rtc/webrtc_call_controller.dart';
import '../../core/supabase/supabase_config.dart';
import '../../core/theme/app_theme.dart';
import '../../core/voice/voice_navigation_bus.dart';
import '../../models/models.dart';
import '../../state/app_state.dart';

/// Normalizes [meetingRoomId] identically to the web portal's
/// `normalizeJitsiRoomName` so browser fallback enters the exact same room.
String normalizeJitsiRoomName(String meetingRoomId) {
  final cleaned = meetingRoomId.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '');
  final safe = cleaned.isEmpty ? 'consultation' : cleaned;
  return safe.startsWith('meetdoc-') ? safe : 'meetdoc-$safe';
}

/// Builds the full Jitsi Meet room URL for external browser fallback.
Uri buildJitsiMeetingUri(
  String meetingRoomId, {
  String? displayName,
  String? serverUrl,
}) {
  final rawBase = (serverUrl ?? SupabaseConfig.jitsiServerUrl).trim();
  final base = rawBase.isEmpty
      ? 'https://meet.ffmuc.net'
      : (rawBase.startsWith('http://') || rawBase.startsWith('https://'))
          ? rawBase.replaceAll(RegExp(r'/+$'), '')
          : 'https://${rawBase.replaceAll(RegExp(r'/+$'), '')}';
  final room = Uri.encodeComponent(normalizeJitsiRoomName(meetingRoomId));
  final name = Uri.encodeComponent(
    (displayName ?? '').trim().isNotEmpty ? displayName!.trim() : 'MeetDoc User',
  );
  return Uri.parse(
    '$base/$room#config.prejoinPageEnabled=false&config.disableDeepLinking=true&config.p2p.enabled=false&config.p2p.useStunTurn=true&config.useStunTurn=true&config.enableIceRestart=true&userInfo.displayName="$name"',
  );
}

class ConsultationRoomView extends StatefulWidget {
  final Appointment appointment;
  final String role; // 'patient' | 'doctor' | 'admin'
  final AppState? state;
  final String? localDisplayName;
  final String? localEmail;
  final bool autoJoin;
  final bool embedded;

  const ConsultationRoomView({
    super.key,
    required this.appointment,
    required this.role,
    this.state,
    this.localDisplayName,
    this.localEmail,
    this.autoJoin = true,
    this.embedded = false,
  });

  @override
  State<ConsultationRoomView> createState() => _ConsultationRoomViewState();
}

class _ConsultationRoomViewState extends State<ConsultationRoomView>
    with AutomaticKeepAliveClientMixin {
  static const _snapshotChannel = MethodChannel('meetdoc/call_snapshot');

  late final WebRtcCallController _rtc;
  final TextEditingController _chatController = TextEditingController();
  final GlobalKey _videoStageKey = GlobalKey();

  Timer? _heartbeatTimer;
  CallScreenshotScheduler? _screenshotScheduler;
  DateTime? _enteredUtc;
  bool _enteredAttendance = false;
  bool _leftAttendance = false;
  int _uploadedSnapshotCount = 0;
  bool _chatOpen = false;
  String? _entryError;
  MobileCallConnectionState _lastRtcState = MobileCallConnectionState.idle;

  bool get _isBn => widget.state?.language == 'bn';

  @override
  bool get wantKeepAlive => widget.embedded;

  String get _roomSlug =>
      normalizeJitsiRoomName(widget.appointment.meetingRoomId);

  String get _serverUrl {
    final raw = SupabaseConfig.jitsiServerUrl.trim();
    if (raw.isEmpty) return 'https://meet.ffmuc.net';
    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      return raw.replaceAll(RegExp(r'/+$'), '');
    }
    return 'https://${raw.replaceAll(RegExp(r'/+$'), '')}';
  }

  String get _localName {
    final custom = widget.localDisplayName?.trim();
    if (custom != null && custom.isNotEmpty) return custom;
    if (widget.role == 'admin') return 'Platform Administrator';
    return widget.role == 'doctor'
        ? widget.appointment.doctorName
        : widget.appointment.patientName;
  }

  String get _localUserId {
    if (widget.role == 'admin') return widget.state?.authUserId ?? 'admin';
    if (widget.role == 'doctor') return widget.state?.currentDoctor.id ?? 'doc';
    return widget.state?.currentPatient.id ?? 'pat';
  }

  @override
  void initState() {
    super.initState();
    VoiceNavigationBus.instance.setLiveCallActive(true);
    if (widget.role == 'doctor') {
      unawaited(_setDoctorScreenProtection(true));
    }
    _rtc = WebRtcCallController(
      meetingRoomId: widget.appointment.meetingRoomId.isNotEmpty
          ? widget.appointment.meetingRoomId
          : 'meetdoc-${widget.appointment.id}',
      localUserId: _localUserId,
      localName: _localName,
      localRole: widget.role,
      onRemoteHangup: () {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              _isBn
                  ? 'অন্য অংশগ্রহণকারী কল ছেড়েছেন। পুনরায় সংযোগের অপেক্ষা...'
                  : 'Other participant left the call. Waiting to reconnect...',
            ),
          ),
        );
      },
    )..addListener(_onRtcChanged);

    if (widget.autoJoin) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          unawaited(_startLiveWebRtcCall());
        }
      });
    }
  }

  void _onRtcChanged() {
    final prev = _lastRtcState;
    _lastRtcState = _rtc.callState;
    if (prev != MobileCallConnectionState.connected &&
        _rtc.callState == MobileCallConnectionState.connected &&
        _enteredAttendance &&
        !_leftAttendance) {
      _screenshotScheduler?.triggerSoonIfNoCaptureYet(
        delay: const Duration(seconds: 3),
      );
    }
    if (mounted) setState(() {});
  }

  Future<void> _setDoctorScreenProtection(bool enabled) async {
    try {
      await _snapshotChannel.invokeMethod<bool>('setDoctorScreenProtection', {
        'enabled': enabled,
      });
    } catch (_) {
      // Safe no-op in widget tests or non-Android platforms
    }
  }

  @override
  void dispose() {
    if (widget.role == 'doctor') {
      unawaited(_setDoctorScreenProtection(false));
    }
    VoiceNavigationBus.instance.setLiveCallActive(false);
    _heartbeatTimer?.cancel();
    _screenshotScheduler?.dispose();
    _screenshotScheduler = null;
    _chatController.dispose();
    _rtc.removeListener(_onRtcChanged);
    _rtc.dispose();
    if (_enteredAttendance && !_leftAttendance) {
      _leftAttendance = true;
      unawaited(
        widget.state?.leaveConsultationCall(widget.appointment.id, widget.role) ??
            Future.value(),
      );
    }
    super.dispose();
  }

  Future<bool> _markEnteredAttendance() async {
    if (_enteredAttendance) return true;
    final state = widget.state;
    if (state == null) {
      _enteredAttendance = true;
      return true;
    }
    final res = await state.enterConsultationCall(
      widget.appointment.id,
      widget.role,
      refreshAfter: false,
    );
    if (!res.success) {
      final err = res.error ?? '';
      final isLegacyTimeGuard = RegExp(
        r'not arrived yet|has passed',
        caseSensitive: false,
      ).hasMatch(err);
      if (!isLegacyTimeGuard) {
        if (mounted) {
          setState(() {
            _entryError =
                err.isNotEmpty ? err : 'Unable to enter video consultation.';
          });
        }
        return false;
      }
    }
    _enteredAttendance = true;
    _leftAttendance = false;
    _enteredUtc ??= DateTime.now().toUtc();
    _startHeartbeat();
    _scheduleNextScreenshot(isFirst: true);
    return true;
  }

  Future<void> _startLiveWebRtcCall() async {
    final allowed = await _markEnteredAttendance();
    if (!allowed || !mounted) return;
    await _rtc.start();
  }

  void _startHeartbeat() {
    _heartbeatTimer?.cancel();
    if (widget.state == null) return;
    _heartbeatTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      unawaited(
        widget.state!.heartbeatConsultationCall(
          widget.appointment.id,
          widget.role,
        ),
      );
    });
  }

  void _stopHeartbeat() {
    _heartbeatTimer?.cancel();
    _heartbeatTimer = null;
  }

  void _scheduleNextScreenshot({bool isFirst = false}) {
    if (widget.state == null || !_enteredAttendance || _leftAttendance) return;
    _screenshotScheduler ??= CallScreenshotScheduler(
      firstDelayMinSeconds: callScreenshotFirstDelayMinSeconds,
      firstDelayMaxSeconds: callScreenshotFirstDelayMaxSeconds,
      intervalMinSeconds: callScreenshotIntervalMinSeconds,
      intervalMaxSeconds: callScreenshotIntervalMaxSeconds,
      onCapture: _captureAndUploadRandomScreenshot,
      onStatusChanged: (count, _) {
        if (mounted && count != _uploadedSnapshotCount) {
          setState(() => _uploadedSnapshotCount = count);
        }
      },
    );
    _screenshotScheduler!.start();
  }

  Future<Uint8List?> _captureRepaintBoundaryPng() async {
    if (!mounted) return null;
    try {
      final ctx = _videoStageKey.currentContext;
      if (ctx == null) return null;
      final ro = ctx.findRenderObject();
      if (ro is! RenderRepaintBoundary) return null;
      final image = await ro.toImage(pixelRatio: 1.0);
      try {
        final data = await image.toByteData(format: ui.ImageByteFormat.png);
        if (data == null) return null;
        final bytes = data.buffer.asUint8List();
        return bytes.length < 1024 ? null : bytes;
      } finally {
        image.dispose();
      }
    } catch (e) {
      debugPrint('[CallSnapshot] RepaintBoundary fallback notice: $e');
      return null;
    }
  }

  Future<bool> _captureAndUploadRandomScreenshot() async {
    final state = widget.state;
    if (state == null || !_enteredAttendance || _leftAttendance) {
      return false;
    }
    try {
      Appointment currentApt = widget.appointment;
      for (final a in state.appointments) {
        if (a.id == widget.appointment.id) {
          currentApt = a;
          break;
        }
      }

      String resolvedRoomId = currentApt.meetingRoomId.trim();
      DateTime? resolvedCallStartedAt = currentApt.callStartedAt;
      if (resolvedRoomId.isEmpty && SupabaseConfig.isConfigured) {
        try {
          final fresh = await SupabaseConfig.client
              .from('appointments')
              .select('meeting_room_id, call_started_at')
              .eq('id', currentApt.id)
              .maybeSingle();
          final room = fresh?['meeting_room_id']?.toString().trim() ?? '';
          if (room.isNotEmpty) {
            resolvedRoomId = room;
          }
          final startedRaw = fresh?['call_started_at']?.toString();
          if (startedRaw != null && startedRaw.isNotEmpty) {
            resolvedCallStartedAt = DateTime.tryParse(startedRaw)?.toUtc();
          }
        } catch (e) {
          debugPrint('[CallSnapshot] Room lookup fallback notice: $e');
        }
      }

      if (resolvedRoomId.isEmpty) {
        debugPrint('[CallSnapshot] Skipping capture — empty meetingRoomId.');
        return false;
      }

      final doctorPeer = _rtc.getPeerByRole('doctor');
      final patientPeer = _rtc.getPeerByRole('patient');
      final doctorPresent = widget.role == 'doctor' ||
          currentApt.doctorInCall ||
          (doctorPeer?.connected ?? false);
      final patientPresent = widget.role == 'patient' ||
          currentApt.patientInCall ||
          (patientPeer?.connected ?? false);

      final hasLiveVideoOnScreen =
          (widget.role == 'admin' &&
              ((doctorPeer?.stream?.getVideoTracks().isNotEmpty == true) ||
                  (patientPeer?.stream?.getVideoTracks().isNotEmpty == true) ||
                  _rtc.callState == MobileCallConnectionState.connected)) ||
          (widget.role != 'admin' &&
              ((_rtc.primaryRemotePeer?.stream?.getVideoTracks().isNotEmpty ==
                      true) ||
                  (_rtc.localStream?.getVideoTracks().isNotEmpty == true &&
                      !_rtc.camOff)));

      if (!hasLiveVideoOnScreen) {
        debugPrint('[CallSnapshot] Skipping capture — no active video track yet.');
        return false;
      }

      final baseUtc =
          resolvedCallStartedAt ?? _enteredUtc ?? DateTime.now().toUtc();
      final elapsedSeconds = DateTime.now()
          .toUtc()
          .difference(baseUtc)
          .inSeconds
          .clamp(0, 86400);
      final clinicTs = SupabaseConfig.clinicNow();
      final timestampLabel =
          '${clinicTs.year.toString().padLeft(4, '0')}-${clinicTs.month.toString().padLeft(2, '0')}-${clinicTs.day.toString().padLeft(2, '0')} '
          '${clinicTs.hour.toString().padLeft(2, '0')}:${clinicTs.minute.toString().padLeft(2, '0')}:${clinicTs.second.toString().padLeft(2, '0')} BST';
      final elapsedLabel = formatElapsedSeconds(elapsedSeconds);
      final doctorLabel = doctorPresent ? currentApt.doctorName : '';

      // Layer 1: Sequential real WebRTC video track frames (doctor prioritized
      // full-bleed, patient corner PiP; serialized to avoid captureFrame.png race).
      final frames = await _rtc.captureLiveVideoFrames();
      final hasTrackFrames =
          frames.remoteFramePng != null ||
          frames.secondaryRemoteFramePng != null ||
          frames.localFramePng != null;

      String captureSource = 'MOBILE_WEBRTC_VIDEO_FRAME';
      Uint8List? jpgBytes;
      if (hasTrackFrames) {
        try {
          jpgBytes = await _snapshotChannel
              .invokeMethod<Uint8List>(
                'renderJpgSnapshot',
                {
                  'elapsedLabel': elapsedLabel,
                  'timestampLabel': timestampLabel,
                  'capturedByRole': widget.role,
                  'doctorLabel': doctorLabel,
                  'remoteFramePng': frames.remoteFramePng,
                  'secondaryRemoteFramePng': frames.secondaryRemoteFramePng,
                  'localFramePng': frames.localFramePng,
                  'captureWindowFallback': false,
                  'preferWindowCapture': false,
                },
              )
              .timeout(const Duration(seconds: 6));
        } catch (e) {
          debugPrint('[CallSnapshot] Track frame render notice: $e');
        }
      }

      // Layer 2: Android async PixelCopy of the active call window.
      if (jpgBytes == null || jpgBytes.isEmpty) {
        try {
          jpgBytes = await _snapshotChannel
              .invokeMethod<Uint8List>(
                'renderJpgSnapshot',
                {
                  'elapsedLabel': elapsedLabel,
                  'timestampLabel': timestampLabel,
                  'capturedByRole': widget.role,
                  'doctorLabel': doctorLabel,
                  'captureWindowFallback': true,
                  'preferWindowCapture': true,
                },
              )
              .timeout(const Duration(seconds: 5));
          if (jpgBytes != null && jpgBytes.isNotEmpty) {
            captureSource = 'MOBILE_LIVE_WINDOW_SNAPSHOT';
          }
        } catch (e) {
          debugPrint('[CallSnapshot] PixelCopy fallback notice: $e');
        }
      }

      // Layer 3: Flutter RepaintBoundary snapshot of the live video stage.
      if (jpgBytes == null || jpgBytes.isEmpty) {
        final stagePng = await _captureRepaintBoundaryPng();
        if (stagePng != null) {
          try {
            jpgBytes = await _snapshotChannel
                .invokeMethod<Uint8List>(
                  'renderJpgSnapshot',
                  {
                    'elapsedLabel': elapsedLabel,
                    'timestampLabel': timestampLabel,
                    'capturedByRole': 'patient',
                    'doctorLabel': doctorLabel,
                    'remoteFramePng': stagePng,
                    'captureWindowFallback': false,
                    'preferWindowCapture': false,
                  },
                )
                .timeout(const Duration(seconds: 5));
            if (jpgBytes != null && jpgBytes.isNotEmpty) {
              captureSource = 'MOBILE_STAGE_SNAPSHOT';
            }
          } catch (e) {
            debugPrint('[CallSnapshot] Stage render notice: $e');
          }
        }
      }

      if (jpgBytes == null || jpgBytes.isEmpty || _leftAttendance || !mounted) {
        debugPrint('[CallSnapshot] Skipping — no valid non-black frame yet.');
        return false;
      }

      final uploadRes = await state
          .uploadCallScreenshot(
            appointment: currentApt,
            meetingRoomIdOverride: resolvedRoomId,
            capturedByRole: widget.role,
            doctorPresent: doctorPresent,
            patientPresent: patientPresent,
            elapsedSeconds: elapsedSeconds,
            captureSource: captureSource,
            jpgBytes: jpgBytes,
          )
          .timeout(const Duration(seconds: 15));
      if (!uploadRes.success) {
        debugPrint('[CallSnapshot] Upload failed: ${uploadRes.error}');
        return false;
      }
      debugPrint(
        '[CallSnapshot] Uploaded ${jpgBytes.length}B ($captureSource) for $resolvedRoomId',
      );
      return true;
    } on MissingPluginException {
      return false;
    } catch (e) {
      debugPrint('[CallSnapshot] Capture error: $e');
      return false;
    }
  }

  Future<void> _markLeftAttendance() async {
    _stopHeartbeat();
    _screenshotScheduler?.stop();
    if (!_enteredAttendance || _leftAttendance) return;
    _leftAttendance = true;
    await widget.state?.leaveConsultationCall(widget.appointment.id, widget.role);
  }

  Future<void> _openInExternalBrowser() async {
    final allowed = await _markEnteredAttendance();
    if (!allowed || !mounted) return;
    final uri = buildJitsiMeetingUri(
      widget.appointment.meetingRoomId,
      displayName: _localName,
      serverUrl: _serverUrl,
    );
    try {
      final launched = await launchUrl(
        uri,
        mode: LaunchMode.externalApplication,
      );
      if (!launched && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              _isBn
                  ? 'জিতসি ফলব্যাকের জন্য ব্রাউজার খোলা যায়নি।'
                  : 'Could not open browser for external Jitsi fallback.',
            ),
            backgroundColor: AppColors.danger,
          ),
        );
      }
    } on MissingPluginException {
      // Ignore missing url_launcher plugin in headless tests
    }
  }

  String _formatTimer(int totalSeconds) {
    final m = (totalSeconds ~/ 60).toString().padLeft(2, '0');
    final s = (totalSeconds % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  Widget _buildNameTag(String text, {bool active = true, bool muted = false}) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.72),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: Colors.white.withValues(alpha: 0.2)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 8,
            height: 8,
            decoration: BoxDecoration(
              color: active ? Colors.greenAccent : Colors.grey,
              shape: BoxShape.circle,
            ),
          ),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              text,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 12,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
          if (muted) ...[
            const SizedBox(width: 6),
            const Icon(Icons.mic_off, size: 13, color: Colors.redAccent),
          ],
        ],
      ),
    );
  }

  Widget _buildAdminVideoStage() {
    final docPeer = _rtc.getPeerByRole('doctor');
    final patPeer = _rtc.getPeerByRole('patient');
    final tiles = [
      (label: '${widget.appointment.doctorName} (Doctor)', peer: docPeer),
      (label: '${widget.appointment.patientName} (Patient)', peer: patPeer),
    ];

    return Column(
      children: tiles.map((t) {
        final peer = t.peer;
        final hasStream = peer?.renderer != null &&
            peer?.stream != null &&
            peer!.stream!.getVideoTracks().isNotEmpty &&
            !peer.camOff;
        return Expanded(
          child: Container(
            margin: const EdgeInsets.fromLTRB(12, 6, 12, 6),
            decoration: BoxDecoration(
              color: const Color(0xFF0B1426),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: Colors.white12),
            ),
            clipBehavior: Clip.antiAlias,
            child: Stack(
              fit: StackFit.expand,
              children: [
                if (hasStream)
                  RTCVideoView(
                    peer.renderer!,
                    objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
                  )
                else
                  Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        CircleAvatar(
                          radius: 32,
                          backgroundColor: AppColors.primary,
                          child: Text(
                            t.label.isNotEmpty ? t.label[0] : 'M',
                            style: const TextStyle(
                              fontSize: 26,
                              color: Colors.white,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                        const SizedBox(height: 10),
                        Text(
                          t.label,
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.bold,
                            fontSize: 15,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          peer?.connected == true
                              ? 'Connected (Audio / Camera Off)'
                              : 'Waiting for stream...',
                          style: const TextStyle(
                            color: Colors.white60,
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ),
                Positioned(
                  left: 10,
                  bottom: 10,
                  child: _buildNameTag(
                    t.label,
                    active: peer?.connected == true,
                    muted: peer?.micMuted == true,
                  ),
                ),
              ],
            ),
          ),
        );
      }).toList(),
    );
  }

  Widget _buildTwoPartyStage() {
    final isPatient = widget.role == 'patient';
    final otherName = isPatient
        ? widget.appointment.doctorName
        : widget.appointment.patientName;
    final otherRoleLabel = isPatient ? 'Doctor' : 'Patient';
    final remote = _rtc.primaryRemotePeer;
    final remoteHasVideo =
        remote?.renderer != null && remote?.stream != null && !(remote?.camOff ?? false);
    final localHasVideo =
        _rtc.renderersInitialized && _rtc.localStream != null && !_rtc.camOff;

    return Stack(
      fit: StackFit.expand,
      children: [
        if (remoteHasVideo)
          RTCVideoView(
            remote!.renderer!,
            objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
          )
        else
          Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Container(
                    width: widget.embedded ? 78 : 104,
                    height: widget.embedded ? 78 : 104,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: AppColors.brandGradient,
                    ),
                    child: Center(
                      child: Text(
                        otherName.isNotEmpty ? otherName[0] : 'M',
                        style: TextStyle(
                          fontSize: widget.embedded ? 32 : 42,
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ),
                  SizedBox(height: widget.embedded ? 10 : 16),
                  Text(
                    otherName,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: widget.embedded ? 17 : 20,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    remote?.connected == true
                        ? (remote!.camOff
                            ? 'Camera turned off · Audio connected'
                            : 'Audio connected')
                        : 'Waiting for $otherRoleLabel to connect...',
                    style: const TextStyle(color: Colors.white70, fontSize: 13),
                  ),
                ],
              ),
            ),
          ),

        Positioned(
          left: 14,
          bottom: 14,
          child: _buildNameTag(
            '$otherName ($otherRoleLabel)',
            active: remote?.connected == true,
            muted: remote?.micMuted == true,
          ),
        ),

        Positioned(
          right: 14,
          top: 12,
          child: Container(
            width: widget.embedded ? 94 : 118,
            height: widget.embedded ? 128 : 162,
            decoration: BoxDecoration(
              color: const Color(0xFF1E293B),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: Colors.white.withValues(alpha: 0.35),
                width: 1.5,
              ),
              boxShadow: const [
                BoxShadow(color: Colors.black54, blurRadius: 12),
              ],
            ),
            clipBehavior: Clip.antiAlias,
            child: Stack(
              fit: StackFit.expand,
              children: [
                if (localHasVideo)
                  RTCVideoView(
                    _rtc.localRenderer,
                    mirror: true,
                    objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
                  )
                else
                  Center(
                    child: CircleAvatar(
                      radius: 24,
                      backgroundColor: AppColors.primary,
                      child: Text(
                        _localName.isNotEmpty ? _localName[0] : 'Y',
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ),
                Positioned(
                  left: 6,
                  right: 6,
                  bottom: 6,
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 6,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.black.withValues(alpha: 0.72),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      'You · $_localName',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 10,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final statusColor = switch (_rtc.callState) {
      MobileCallConnectionState.connected => Colors.greenAccent,
      MobileCallConnectionState.connecting => Colors.amberAccent,
      MobileCallConnectionState.error => Colors.redAccent,
      MobileCallConnectionState.ended => Colors.white70,
      _ => Colors.cyanAccent,
    };

    final isBn = _isBn;
    final statusLabel = switch (_rtc.callState) {
      MobileCallConnectionState.connected =>
        '${widget.role == 'admin' ? (isBn ? 'অডিট লাইভ' : 'Audit Live') : (isBn ? 'লাইভ' : 'Live')} • ${_formatTimer(_rtc.elapsedSeconds)}',
      MobileCallConnectionState.connecting =>
        widget.role == 'admin'
            ? (isBn ? 'কনসালটেশন স্ট্রিমে সংযুক্ত হচ্ছে...' : 'Connecting to Consultation Streams...')
            : (isBn ? 'সংযুক্ত হচ্ছে...' : 'Connecting Peer...'),
      MobileCallConnectionState.initializing =>
        widget.role == 'admin'
            ? (isBn ? 'লাইভ অডিট রুমে যুক্ত হচ্ছে...' : 'Joining Live Audit Room...')
            : (isBn ? 'ক্যামেরা ও অডিও চালু হচ্ছে...' : 'Starting Camera & Audio...'),
      MobileCallConnectionState.ended =>
        widget.role == 'admin'
            ? (isBn ? 'অডিট সেশন সমাপ্ত' : 'Audit Session Ended')
            : (isBn ? 'কল সমাপ্ত' : 'Call Ended'),
      MobileCallConnectionState.error => isBn ? 'সংযোগ বিজ্ঞপ্তি' : 'Connection Notice',
      MobileCallConnectionState.waiting =>
        widget.role == 'admin'
            ? (isBn ? 'ডাক্তার / রোগীর অপেক্ষায়...' : 'Waiting for Doctor / Patient...')
            : (isBn ? 'অন্য পক্ষের অপেক্ষায়...' : 'Waiting for Peer...'),
      MobileCallConnectionState.idle => isBn ? 'সংযোগের জন্য প্রস্তুত' : 'Ready to Connect',
    };

    final roomContent = Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 10, 10, 6),
          child: Row(
            children: [
              Expanded(
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: 0.45),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 8,
                        height: 8,
                        decoration: BoxDecoration(
                          color: statusColor,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              statusLabel,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 12,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            Text(
                              'E2EE WebRTC${_rtc.hasTurnRelay ? (_rtc.forceRelay ? ' · Relay Forced' : ' · Relay') : ''} • $_roomSlug${widget.role == 'doctor' ? ' • Anti-Screenshot Active' : ''}${_rtc.adminObserverActive ? ' • Admin Audit' : ''}${_uploadedSnapshotCount > 0 ? ' • $_uploadedSnapshotCount snaps' : ''}',
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: Colors.white60,
                                fontSize: 10,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 4),
              IconButton(
                icon: Icon(
                  Icons.swap_horiz_rounded,
                  color: _rtc.forceRelay ? Colors.greenAccent : Colors.white70,
                  size: 20,
                ),
                tooltip: _rtc.forceRelay
                    ? (isBn ? 'টার্ন রিলে চালু (ক্রস-নেটওয়ার্ক)' : 'TURN Relay Forced (Cross-Network)')
                    : (isBn ? 'টার্ন রিলে চালু করুন (ভিন্ন ওয়াইফাই/ডেটা)' : 'Force TURN Relay (Different WiFi / Data)'),
                onPressed: () => unawaited(_rtc.toggleForceRelay()),
              ),
              IconButton(
                icon: const Icon(Icons.refresh_rounded, color: Colors.white70, size: 20),
                tooltip: isBn ? 'কল স্ট্রিম পুনঃসংযোগ করুন' : 'Reconnect Call Streams',
                onPressed: () => unawaited(_rtc.start()),
              ),
              IconButton(
                icon: const Icon(Icons.chat_bubble_outline_rounded, color: Colors.white, size: 20),
                tooltip: isBn ? 'লাইভ চ্যাট' : 'Live Chat',
                onPressed: () => setState(() => _chatOpen = !_chatOpen),
              ),
              IconButton(
                icon: const Icon(Icons.open_in_new_rounded, color: Colors.white70),
                tooltip: isBn ? 'ব্রাউজারে জিতসি খুলুন' : 'Open Jitsi Browser Fallback',
                onPressed: _openInExternalBrowser,
              ),
              if (!widget.embedded)
                IconButton(
                  icon: const Icon(Icons.close_rounded, color: Colors.white),
                  tooltip: isBn ? 'রুম ত্যাগ করুন' : 'Leave Room',
                  onPressed: () => Navigator.pop(context),
                ),
            ],
          ),
        ),

        if (_entryError != null || _rtc.mediaWarning != null)
          Container(
            margin: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: Colors.amber.withValues(alpha: 0.18),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    _entryError ?? _rtc.mediaWarning!,
                    style: const TextStyle(color: Colors.amberAccent, fontSize: 11),
                  ),
                ),
                if (_entryError == null && _rtc.permissionDenied) ...[
                  const SizedBox(width: 8),
                  TextButton(
                    style: TextButton.styleFrom(
                      foregroundColor: Colors.white,
                      backgroundColor: AppColors.primary,
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      minimumSize: Size.zero,
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    onPressed: () async {
                      if (_rtc.permissionPermanentlyDenied) {
                        await _rtc.openPermissionSettings();
                      } else {
                        await _rtc.retryMedia();
                      }
                    },
                    child: Text(
                      _rtc.permissionPermanentlyDenied
                          ? (isBn ? 'সেটিংস' : 'Settings')
                          : (isBn ? 'অনুমতি দিন' : 'Allow'),
                      style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold),
                    ),
                  ),
                  const SizedBox(width: 4),
                  IconButton(
                    icon: const Icon(Icons.refresh_rounded, color: Colors.amberAccent, size: 18),
                    tooltip: isBn ? 'ক্যামেরা ও মাইক পুনরায় চেষ্টা করুন' : 'Retry Camera & Mic',
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(),
                    onPressed: () => unawaited(_rtc.retryMedia()),
                  ),
                ],
              ],
            ),
          ),

        Expanded(
          child: RepaintBoundary(
            key: _videoStageKey,
            child: widget.role == 'admin'
                ? _buildAdminVideoStage()
                : _buildTwoPartyStage(),
          ),
        ),

        if (_chatOpen)
          Container(
            height: 190,
            margin: const EdgeInsets.fromLTRB(14, 6, 14, 0),
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: const Color(0xFF1E293B),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: Colors.white12),
            ),
            child: Column(
              children: [
                Expanded(
                  child: _rtc.chatMessages.isEmpty
                      ? Center(
                          child: Text(
                            isBn
                                ? 'এখনও কোনো বার্তা নেই। চ্যাট রিয়েল টাইমে সিঙ্ক হয়।'
                                : 'No messages yet. Chat syncs in real time.',
                            style: const TextStyle(color: Colors.white54, fontSize: 12),
                          ),
                        )
                      : ListView.builder(
                          itemCount: _rtc.chatMessages.length,
                          itemBuilder: (_, idx) {
                            final m = _rtc.chatMessages[idx];
                            return Padding(
                              padding: const EdgeInsets.only(bottom: 4),
                              child: Text(
                                '${m.senderName}: ${m.text}',
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 12,
                                ),
                              ),
                            );
                          },
                        ),
                ),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _chatController,
                        style: const TextStyle(color: Colors.white, fontSize: 13),
                        decoration: InputDecoration(
                          hintText: isBn ? 'বার্তা লিখুন...' : 'Type message...',
                          hintStyle: const TextStyle(color: Colors.white38),
                          isDense: true,
                          border: const OutlineInputBorder(),
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    IconButton(
                      icon: const Icon(Icons.send_rounded, color: AppColors.primary),
                      onPressed: () {
                        _rtc.sendChatMessage(_chatController.text);
                        _chatController.clear();
                      },
                    ),
                  ],
                ),
              ],
            ),
          ),

        Padding(
          padding: const EdgeInsets.fromLTRB(18, 10, 18, 16),
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 18),
            decoration: BoxDecoration(
              color: const Color(0xFF1E293B).withValues(alpha: 0.95),
              borderRadius: BorderRadius.circular(30),
              boxShadow: const [
                BoxShadow(color: Colors.black54, blurRadius: 15, offset: Offset(0, 5)),
              ],
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
              children: [
                if (widget.role != 'admin') ...[
                  IconButton(
                    icon: Icon(_rtc.micMuted ? Icons.mic_off : Icons.mic),
                    color: _rtc.micMuted ? Colors.redAccent : Colors.white,
                    tooltip: _rtc.micMuted
                        ? (isBn ? 'মাইক্রোফোন চালু করুন' : 'Unmute microphone')
                        : (isBn ? 'মাইক্রোফোন মিউট করুন' : 'Mute microphone'),
                    style: IconButton.styleFrom(
                      backgroundColor: _rtc.micMuted
                          ? Colors.red.withValues(alpha: 0.2)
                          : Colors.white12,
                    ),
                    onPressed: _rtc.toggleMic,
                  ),
                  IconButton(
                    icon: Icon(_rtc.camOff ? Icons.videocam_off : Icons.videocam),
                    color: _rtc.camOff ? Colors.redAccent : Colors.white,
                    tooltip: _rtc.camOff
                        ? (isBn ? 'ক্যামেরা চালু করুন' : 'Camera on')
                        : (isBn ? 'ক্যামেরা বন্ধ করুন' : 'Camera off'),
                    style: IconButton.styleFrom(
                      backgroundColor: _rtc.camOff
                          ? Colors.red.withValues(alpha: 0.2)
                          : Colors.white12,
                    ),
                    onPressed: _rtc.toggleCam,
                  ),
                  IconButton(
                    icon: const Icon(Icons.cameraswitch_rounded, color: Colors.white),
                    tooltip: isBn ? 'ক্যামেরা পরিবর্তন' : 'Switch camera',
                    style: IconButton.styleFrom(backgroundColor: Colors.white12),
                    onPressed: () => unawaited(_rtc.switchCamera()),
                  ),
                ] else
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 10),
                    child: Text(
                      isBn ? 'অ্যাডমিন অডিট পর্যবেক্ষক মোড' : 'Admin Audit Observer Mode',
                      style: const TextStyle(
                        color: Colors.white70,
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                IconButton(
                  icon: const Icon(Icons.call_end, color: Colors.white),
                  tooltip: isBn ? 'কল শেষ / ত্যাগ করুন' : 'End / Leave Call',
                  style: IconButton.styleFrom(
                    backgroundColor: Colors.red,
                    padding: const EdgeInsets.all(14),
                  ),
                  onPressed: () async {
                    final navigator = Navigator.of(context);
                    await _rtc.endCall();
                    await _markLeftAttendance();
                    if (mounted) navigator.pop();
                  },
                ),
              ],
            ),
          ),
        ),
      ],
    );

    if (widget.embedded) {
      return ColoredBox(
        color: const Color(0xFF0F172A),
        child: roomContent,
      );
    }

    return Scaffold(
      backgroundColor: const Color(0xFF0F172A),
      body: SafeArea(child: roomContent),
    );
  }
}
