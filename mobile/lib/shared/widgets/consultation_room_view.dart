import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:jitsi_meet_flutter_sdk/jitsi_meet_flutter_sdk.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/supabase/supabase_config.dart';
import '../../core/theme/app_theme.dart';
import '../../core/voice/voice_navigation_bus.dart';
import '../../models/models.dart';
import '../../state/app_state.dart';

/// Normalizes [meetingRoomId] identically to the web portal's
/// `normalizeJitsiRoomName` so doctor (web) and patient (mobile) enter the exact
/// same Jitsi room.
String normalizeJitsiRoomName(String meetingRoomId) {
  final cleaned = meetingRoomId.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '');
  final safe = cleaned.isEmpty ? 'consultation' : cleaned;
  return safe.startsWith('meetdoc-') ? safe : 'meetdoc-$safe';
}

/// Builds the full Jitsi Meet room URL for external browser fallback or display.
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
  // Disable 2-party direct P2P so audio/video relays through the Jitsi Videobridge (JVB)
  // across separate networks (e.g. WiFi <-> mobile carrier NAT).
  return Uri.parse(
    '$base/$room#config.prejoinPageEnabled=false&config.disableDeepLinking=true&config.p2p.enabled=false&config.p2p.useStunTurn=true&config.useStunTurn=true&config.enableIceRestart=true&userInfo.displayName="$name"',
  );
}

enum _JitsiCallStatus { idle, connecting, live, ended, error }

class ConsultationRoomView extends StatefulWidget {
  final Appointment appointment;
  final String role; // 'patient' | 'doctor'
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

  final _jitsiMeetPlugin = JitsiMeet();

  bool _isMuted = false;
  bool _isVideoOff = false;
  int _callSeconds = 0;
  Timer? _timer;
  Timer? _heartbeatTimer;
  Timer? _screenshotTimer;
  DateTime? _enteredUtc;
  _JitsiCallStatus _status = _JitsiCallStatus.idle;
  String? _statusDetail;
  bool _joiningInFlight = false;
  bool _enteredAttendance = false;
  bool _leftAttendance = false;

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
    return widget.role == 'doctor'
        ? widget.appointment.doctorName
        : widget.appointment.patientName;
  }

  @override
  void initState() {
    super.initState();
    VoiceNavigationBus.instance.setLiveCallActive(true);
    if (widget.autoJoin) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          _joinJitsiCall();
        }
      });
    }
  }

  @override
  void dispose() {
    VoiceNavigationBus.instance.setLiveCallActive(false);
    _timer?.cancel();
    _heartbeatTimer?.cancel();
    _screenshotTimer?.cancel();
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
            _joiningInFlight = false;
            _status = _JitsiCallStatus.error;
            _statusDetail = err.isNotEmpty
                ? err
                : 'Unable to enter video consultation.';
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

    final doctorPresent =
        currentApt.doctorInCall || widget.role == 'doctor';
    final patientPresent =
        currentApt.patientInCall || widget.role == 'patient';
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
        },
      );
      if (jpgBytes == null || jpgBytes.isEmpty) return;

      await state.uploadCallScreenshot(
        appointment: currentApt,
        capturedByRole: widget.role,
        doctorPresent: doctorPresent,
        patientPresent: patientPresent,
        elapsedSeconds: elapsedSeconds,
        captureSource: 'ANDROID_JITSI_CALL_SNAPSHOT',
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

  void _startTimer() {
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) {
        setState(() => _callSeconds++);
      }
    });
  }

  void _stopTimer() {
    _timer?.cancel();
    _timer = null;
  }

  Future<void> _joinJitsiCall() async {
    if (_joiningInFlight) return;
    final supportedMobile = !kIsWeb &&
        (defaultTargetPlatform == TargetPlatform.android ||
            defaultTargetPlatform == TargetPlatform.iOS);
    if (!supportedMobile) {
      await _openInExternalBrowser();
      return;
    }

    setState(() {
      _joiningInFlight = true;
      _status = _JitsiCallStatus.connecting;
      _statusDetail = 'Joining Jitsi room $_roomSlug...';
    });

    final allowed = await _markEnteredAttendance();
    if (!allowed || !mounted) return;

    try {
      final options = JitsiMeetConferenceOptions(
        serverURL: _serverUrl,
        room: _roomSlug,
        configOverrides: {
          'startWithAudioMuted': _isMuted,
          'startWithVideoMuted': _isVideoOff,
          'prejoinPageEnabled': false,
          'disableDeepLinking': true,
          'useStunTurn': true,
          'enableIceRestart': true,
          // Force media relay via Jitsi Videobridge (JVB) instead of 2-party direct P2P
          // so doctor (WiFi) and patient (mobile data / different WiFi) connect cleanly.
          'p2p': {
            'enabled': false,
            'useStunTurn': true,
          },
          'subject':
              'MeetDoc Consultation • ${widget.appointment.customId ?? widget.appointment.id}',
        },
        featureFlags: {
          FeatureFlags.preJoinPageEnabled: false,
          FeatureFlags.unsafeRoomWarningEnabled: false,
          FeatureFlags.welcomePageEnabled: false,
          FeatureFlags.inviteEnabled: false,
          FeatureFlags.addPeopleEnabled: false,
          FeatureFlags.pipEnabled: true,
        },
        userInfo: JitsiMeetUserInfo(
          displayName: _localName,
          email: widget.localEmail,
        ),
      );

      final listener = JitsiMeetEventListener(
        conferenceWillJoin: (url) {
          if (!mounted) return;
          setState(() {
            _status = _JitsiCallStatus.connecting;
            _statusDetail = 'Connecting audio & video...';
          });
        },
        conferenceJoined: (url) {
          if (!mounted) return;
          _startTimer();
          setState(() {
            _status = _JitsiCallStatus.live;
            _statusDetail = 'Connected in Jitsi Meet';
          });
        },
        conferenceTerminated: (url, error) {
          _stopTimer();
          unawaited(_markLeftAttendance());
          if (!mounted) return;
          setState(() {
            _joiningInFlight = false;
            _status = error != null
                ? _JitsiCallStatus.error
                : _JitsiCallStatus.ended;
            _statusDetail = error != null
                ? 'Call ended with error: $error'
                : 'Consultation call ended.';
          });
        },
        readyToClose: () {
          _stopTimer();
          unawaited(_markLeftAttendance());
          if (!mounted) return;
          setState(() {
            _joiningInFlight = false;
            if (_status != _JitsiCallStatus.error) {
              _status = _JitsiCallStatus.ended;
            }
          });
        },
      );

      await _jitsiMeetPlugin.join(options, listener);
    } on MissingPluginException {
      if (!mounted) return;
      setState(() {
        _joiningInFlight = false;
        _status = _JitsiCallStatus.error;
        _statusDetail =
            'Native Jitsi SDK is not available in this test/runtime. Use "Open in Browser" below or run on Android/iOS.';
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _joiningInFlight = false;
        _status = _JitsiCallStatus.error;
        _statusDetail = 'Could not launch Jitsi Meet: $e';
      });
    }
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
            content: Text('Could not open browser for Jitsi call.'),
            backgroundColor: AppColors.danger,
          ),
        );
      }
    } on MissingPluginException {
      if (!mounted) return;
      setState(() {
        _status = _JitsiCallStatus.error;
        _statusDetail = 'Browser launcher unavailable in this runtime.';
      });
    }
  }

  String _formatTimer() {
    final m = (_callSeconds ~/ 60).toString().padLeft(2, '0');
    final s = (_callSeconds % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  @override
  Widget build(BuildContext context) {
    final isPatient = widget.role == 'patient';
    final otherName = isPatient
        ? widget.appointment.doctorName
        : widget.appointment.patientName;
    final otherTitle = isPatient
        ? widget.appointment.doctorSpecialty
        : 'Patient • ${widget.appointment.patientPhone}';

    final statusColor = switch (_status) {
      _JitsiCallStatus.live => Colors.greenAccent,
      _JitsiCallStatus.connecting => Colors.amberAccent,
      _JitsiCallStatus.error => Colors.redAccent,
      _JitsiCallStatus.ended => Colors.white70,
      _JitsiCallStatus.idle => Colors.cyanAccent,
    };

    final statusLabel = switch (_status) {
      _JitsiCallStatus.live => 'Live Jitsi • ${_formatTimer()}',
      _JitsiCallStatus.connecting => 'Connecting Jitsi...',
      _JitsiCallStatus.error => 'Connection Notice',
      _JitsiCallStatus.ended =>
        'Call Ended${_callSeconds > 0 ? ' (${_formatTimer()})' : ''}',
      _JitsiCallStatus.idle => 'Ready to Join Jitsi',
    };

    return Scaffold(
      backgroundColor: const Color(0xFF0F172A),
      body: SafeArea(
        child: Column(
          children: [
            // Top Status Bar
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 6,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.45),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Row(
                        children: [
                          const Icon(
                            Icons.lock_rounded,
                            size: 14,
                            color: Colors.greenAccent,
                          ),
                          const SizedBox(width: 6),
                          Expanded(
                            child: Text(
                              'Jitsi E2EE • $_roomSlug',
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: Colors.white70,
                                fontSize: 11,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton(
                    icon: const Icon(Icons.close_rounded, color: Colors.white),
                    tooltip: 'Leave Room',
                    onPressed: () => Navigator.pop(context),
                  ),
                ],
              ),
            ),

            // Center Lobby / Call Status Card
            Expanded(
              child: Center(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.symmetric(horizontal: 24),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Container(
                        width: 110,
                        height: 110,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          gradient: AppColors.brandGradient,
                          boxShadow: [
                            BoxShadow(
                              color: AppColors.primary.withValues(alpha: 0.4),
                              blurRadius: 28,
                              spreadRadius: 8,
                            ),
                          ],
                        ),
                        child: Center(
                          child: Text(
                            otherName.isNotEmpty ? otherName[0] : 'M',
                            style: const TextStyle(
                              fontSize: 44,
                              color: Colors.white,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 18),
                      Text(
                        otherName,
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 20,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        otherTitle,
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          color: AppColors.accentLight,
                          fontSize: 13,
                        ),
                      ),
                      const SizedBox(height: 16),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 7,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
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
                            Text(
                              statusLabel,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 13,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ],
                        ),
                      ),
                      if (_statusDetail != null) ...[
                        const SizedBox(height: 12),
                        Text(
                          _statusDetail!,
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            color: _status == _JitsiCallStatus.error
                                ? Colors.amberAccent
                                : Colors.white70,
                            fontSize: 12,
                          ),
                        ),
                      ],
                      const SizedBox(height: 22),
                      SizedBox(
                        width: double.infinity,
                        child: FilledButton.icon(
                          icon: Icon(
                            _status == _JitsiCallStatus.connecting
                                ? Icons.sync_rounded
                                : Icons.videocam_rounded,
                          ),
                          label: Text(
                            _status == _JitsiCallStatus.connecting
                                ? 'Opening Jitsi Meet...'
                                : _status == _JitsiCallStatus.ended
                                    ? 'Rejoin Jitsi Video Call'
                                    : 'Join Jitsi Video Call',
                            style: const TextStyle(fontWeight: FontWeight.bold),
                          ),
                          style: FilledButton.styleFrom(
                            backgroundColor: AppColors.primary,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                          ),
                          onPressed: _joiningInFlight ? null : _joinJitsiCall,
                        ),
                      ),
                      const SizedBox(height: 10),
                      SizedBox(
                        width: double.infinity,
                        child: OutlinedButton.icon(
                          icon: const Icon(
                            Icons.open_in_new_rounded,
                            size: 16,
                            color: Colors.white70,
                          ),
                          label: const Text(
                            'Open Call in Browser',
                            style: TextStyle(color: Colors.white70),
                          ),
                          style: OutlinedButton.styleFrom(
                            side: BorderSide(
                              color: Colors.white.withValues(alpha: 0.25),
                            ),
                            padding: const EdgeInsets.symmetric(vertical: 12),
                          ),
                          onPressed: _openInExternalBrowser,
                        ),
                      ),
                      const SizedBox(height: 10),
                      Text(
                        'Server: $_serverUrl',
                        style: const TextStyle(
                          color: Colors.white38,
                          fontSize: 11,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),

            // Bottom Pre-Join / Control Bar
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  vertical: 10,
                  horizontal: 20,
                ),
                decoration: BoxDecoration(
                  color: const Color(0xFF1E293B).withValues(alpha: 0.95),
                  borderRadius: BorderRadius.circular(30),
                  boxShadow: const [
                    BoxShadow(
                      color: Colors.black54,
                      blurRadius: 15,
                      offset: Offset(0, 5),
                    ),
                  ],
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: [
                    IconButton(
                      icon: Icon(_isMuted ? Icons.mic_off : Icons.mic),
                      color: _isMuted ? Colors.redAccent : Colors.white,
                      tooltip: _isMuted ? 'Start unmuted' : 'Start muted',
                      style: IconButton.styleFrom(
                        backgroundColor: _isMuted
                            ? Colors.red.withValues(alpha: 0.2)
                            : Colors.white12,
                      ),
                      onPressed: () => setState(() => _isMuted = !_isMuted),
                    ),
                    IconButton(
                      icon: Icon(
                        _isVideoOff ? Icons.videocam_off : Icons.videocam,
                      ),
                      color: _isVideoOff ? Colors.redAccent : Colors.white,
                      tooltip: _isVideoOff ? 'Camera off' : 'Camera on',
                      style: IconButton.styleFrom(
                        backgroundColor: _isVideoOff
                            ? Colors.red.withValues(alpha: 0.2)
                            : Colors.white12,
                      ),
                      onPressed: () =>
                          setState(() => _isVideoOff = !_isVideoOff),
                    ),
                    IconButton(
                      icon: const Icon(Icons.call_end, color: Colors.white),
                      tooltip: 'Close Room',
                      style: IconButton.styleFrom(
                        backgroundColor: Colors.red,
                        padding: const EdgeInsets.all(14),
                      ),
                      onPressed: () async {
                        final navigator = Navigator.of(context);
                        try {
                          await _jitsiMeetPlugin.hangUp();
                        } catch (_) {
                          // Ignore if not currently in native call
                        }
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
