import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:url_launcher/url_launcher.dart';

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

  const ConsultationRoomView({
    super.key,
    required this.appointment,
    required this.role,
    this.state,
    this.localDisplayName,
    this.localEmail,
    this.autoJoin = true,
  });

  @override
  State<ConsultationRoomView> createState() => _ConsultationRoomViewState();
}

class _ConsultationRoomViewState extends State<ConsultationRoomView> {
  static const _snapshotChannel = MethodChannel('meetdoc/call_snapshot');

  late final WebRtcCallController _rtc;
  final TextEditingController _chatController = TextEditingController();

  Timer? _heartbeatTimer;
  Timer? _screenshotTimer;
  DateTime? _enteredUtc;
  bool _enteredAttendance = false;
  bool _leftAttendance = false;
  bool _chatOpen = false;
  String? _entryError;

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
          const SnackBar(
            content: Text('Other participant left the call. Waiting to reconnect...'),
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
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    VoiceNavigationBus.instance.setLiveCallActive(false);
    _heartbeatTimer?.cancel();
    _screenshotTimer?.cancel();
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
    _screenshotTimer?.cancel();
    if (widget.state == null || !_enteredAttendance || _leftAttendance) return;
    final delay = getNextScreenshotDelay(isFirst: isFirst);
    _screenshotTimer = Timer(delay, () async {
      await _captureAndUploadRandomScreenshot();
      if (_enteredAttendance && !_leftAttendance) {
        _scheduleNextScreenshot(isFirst: false);
      }
    });
  }

  Future<void> _captureAndUploadRandomScreenshot() async {
    final state = widget.state;
    if (state == null || !_enteredAttendance || _leftAttendance) return;

    Appointment currentApt = widget.appointment;
    for (final a in state.appointments) {
      if (a.id == widget.appointment.id) {
        currentApt = a;
        break;
      }
    }

    final doctorPeer = _rtc.getPeerByRole('doctor');
    final patientPeer = _rtc.getPeerByRole('patient');
    final doctorPresent = widget.role == 'doctor' ||
        currentApt.doctorInCall ||
        (doctorPeer?.connected ?? false);
    final patientPresent = widget.role == 'patient' ||
        currentApt.patientInCall ||
        (patientPeer?.connected ?? false);

    final baseUtc =
        currentApt.callStartedAt ?? _enteredUtc ?? DateTime.now().toUtc();
    final elapsedSeconds = DateTime.now()
        .toUtc()
        .difference(baseUtc)
        .inSeconds
        .clamp(0, 86400);
    final clinicTs = SupabaseConfig.clinicNow();
    final timestampLabel =
        '${clinicTs.year.toString().padLeft(4, '0')}-${clinicTs.month.toString().padLeft(2, '0')}-${clinicTs.day.toString().padLeft(2, '0')} '
        '${clinicTs.hour.toString().padLeft(2, '0')}:${clinicTs.minute.toString().padLeft(2, '0')}:${clinicTs.second.toString().padLeft(2, '0')} BST';

    try {
      final frames = await _rtc.captureLiveVideoFrames();
      final hasActualFrame =
          frames.remoteFramePng != null ||
          frames.secondaryRemoteFramePng != null ||
          frames.localFramePng != null;

      final jpgBytes = await _snapshotChannel.invokeMethod<Uint8List>(
        'renderJpgSnapshot',
        {
          'meetingRoomId': currentApt.meetingRoomId,
          'appointmentRef': currentApt.customId ?? currentApt.id,
          'doctorName': currentApt.doctorName,
          'patientName': currentApt.patientName,
          'doctorPresent': doctorPresent,
          'patientPresent': patientPresent,
          'capturedByRole': widget.role,
          'elapsedLabel': formatElapsedSeconds(elapsedSeconds),
          'timestampLabel': timestampLabel,
          'remoteFramePng': frames.remoteFramePng,
          'secondaryRemoteFramePng': frames.secondaryRemoteFramePng,
          'localFramePng': frames.localFramePng,
          'captureWindowFallback': true,
        },
      );
      if (jpgBytes == null || jpgBytes.isEmpty) return;

      await state.uploadCallScreenshot(
        appointment: currentApt,
        capturedByRole: widget.role,
        doctorPresent: doctorPresent,
        patientPresent: patientPresent,
        elapsedSeconds: elapsedSeconds,
        captureSource: hasActualFrame
            ? 'MOBILE_WEBRTC_VIDEO_FRAME'
            : 'MOBILE_LIVE_WINDOW_SNAPSHOT',
        jpgBytes: jpgBytes,
      );
    } on MissingPluginException {
      // Snapshot renderer is unavailable on non-Android/unit-test hosts.
    } catch (_) {
      // Non-blocking audit snapshot failure should not interrupt the call.
    }
  }

  Future<void> _markLeftAttendance() async {
    _stopHeartbeat();
    _screenshotTimer?.cancel();
    _screenshotTimer = null;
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
          const SnackBar(
            content: Text('Could not open browser for external Jitsi fallback.'),
            backgroundColor: AppColors.danger,
          ),
        );
      }
    } on MissingPluginException {
      // Ignore in tests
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
      (
        label: '${widget.appointment.doctorName} (Doctor)',
        peer: docPeer,
      ),
      (
        label: '${widget.appointment.patientName} (Patient)',
        peer: patPeer,
      ),
    ];

    return Column(
      children: tiles.map((t) {
        final peer = t.peer;
        final hasStream =
            peer?.renderer != null && peer?.stream != null && !(peer?.camOff ?? false);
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
                    peer!.renderer!,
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
        // Remote full-stage video or waiting avatar
        if (remoteHasVideo)
          RTCVideoView(
            remote!.renderer!,
            objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
          )
        else
          Center(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 24),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Container(
                    width: 104,
                    height: 104,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: AppColors.brandGradient,
                    ),
                    child: Center(
                      child: Text(
                        otherName.isNotEmpty ? otherName[0] : 'M',
                        style: const TextStyle(
                          fontSize: 42,
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    otherName,
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 20,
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

        // Remote Participant Name Badge
        Positioned(
          left: 14,
          bottom: 14,
          child: _buildNameTag(
            '$otherName ($otherRoleLabel)',
            active: remote?.connected == true,
            muted: remote?.micMuted == true,
          ),
        ),

        // Local Self-View PiP with Name Badge
        Positioned(
          right: 14,
          top: 12,
          child: Container(
            width: 118,
            height: 162,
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
    final statusColor = switch (_rtc.callState) {
      MobileCallConnectionState.connected => Colors.greenAccent,
      MobileCallConnectionState.connecting => Colors.amberAccent,
      MobileCallConnectionState.error => Colors.redAccent,
      MobileCallConnectionState.ended => Colors.white70,
      _ => Colors.cyanAccent,
    };

    final statusLabel = switch (_rtc.callState) {
      MobileCallConnectionState.connected =>
        '${widget.role == 'admin' ? 'Audit Live' : 'Live'} • ${_formatTimer(_rtc.elapsedSeconds)}',
      MobileCallConnectionState.connecting => 'Connecting Peer...',
      MobileCallConnectionState.initializing => 'Starting Camera & Audio...',
      MobileCallConnectionState.ended => 'Call Ended',
      MobileCallConnectionState.error => 'Connection Notice',
      MobileCallConnectionState.waiting =>
        widget.role == 'admin' ? 'Waiting for Consultation Streams...' : 'Waiting for Peer...',
      MobileCallConnectionState.idle => 'Ready to Connect',
    };

    return Scaffold(
      backgroundColor: const Color(0xFF0F172A),
      body: SafeArea(
        child: Column(
          children: [
            // Top Status Bar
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
                                  'E2EE WebRTC • $_roomSlug${_rtc.adminObserverActive ? ' • Admin Audit' : ''}',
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
                  const SizedBox(width: 6),
                  IconButton(
                    icon: const Icon(Icons.chat_bubble_outline_rounded, color: Colors.white),
                    tooltip: 'Live Chat',
                    onPressed: () => setState(() => _chatOpen = !_chatOpen),
                  ),
                  IconButton(
                    icon: const Icon(Icons.open_in_new_rounded, color: Colors.white70),
                    tooltip: 'Open Jitsi Browser Fallback',
                    onPressed: _openInExternalBrowser,
                  ),
                  IconButton(
                    icon: const Icon(Icons.close_rounded, color: Colors.white),
                    tooltip: 'Leave Room',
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
                child: Text(
                  _entryError ?? _rtc.mediaWarning!,
                  style: const TextStyle(color: Colors.amberAccent, fontSize: 11),
                ),
              ),

            // Video Stage
            Expanded(
              child: widget.role == 'admin'
                  ? _buildAdminVideoStage()
                  : _buildTwoPartyStage(),
            ),

            // Optional Slide-Up Live Chat Drawer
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
                          ? const Center(
                              child: Text(
                                'No messages yet. Chat syncs in real time.',
                                style: TextStyle(color: Colors.white54, fontSize: 12),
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
                            decoration: const InputDecoration(
                              hintText: 'Type message...',
                              hintStyle: TextStyle(color: Colors.white38),
                              isDense: true,
                              border: OutlineInputBorder(),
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

            // Bottom Control Bar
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
                        tooltip: _rtc.micMuted ? 'Unmute microphone' : 'Mute microphone',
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
                        tooltip: _rtc.camOff ? 'Camera on' : 'Camera off',
                        style: IconButton.styleFrom(
                          backgroundColor: _rtc.camOff
                              ? Colors.red.withValues(alpha: 0.2)
                              : Colors.white12,
                        ),
                        onPressed: _rtc.toggleCam,
                      ),
                      IconButton(
                        icon: const Icon(Icons.cameraswitch_rounded, color: Colors.white),
                        tooltip: 'Switch camera',
                        style: IconButton.styleFrom(backgroundColor: Colors.white12),
                        onPressed: () => unawaited(_rtc.switchCamera()),
                      ),
                    ] else
                      const Padding(
                        padding: EdgeInsets.symmetric(horizontal: 10),
                        child: Text(
                          'Admin Audit Observer Mode',
                          style: TextStyle(
                            color: Colors.white70,
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    IconButton(
                      icon: const Icon(Icons.call_end, color: Colors.white),
                      tooltip: 'End / Leave Call',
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
        ),
      ),
    );
  }
}
