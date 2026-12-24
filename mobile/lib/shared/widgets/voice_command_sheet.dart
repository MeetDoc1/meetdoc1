import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';
import '../../core/voice/voice_command_models.dart';
import '../../core/voice/voice_controller.dart';
import '../../core/voice/voice_navigation_bus.dart';
import '../../features/auth/login_screen.dart';
import '../../state/app_state.dart';

/// Persistent global floating Mic button mounted in `MaterialApp.builder` so the
/// microphone icon stays accessible on EVERY single screen of MeetDoc Mobile.
class GlobalVoiceMicOverlay extends StatelessWidget {
  final AppState state;
  final GlobalKey<NavigatorState> navigatorKey;
  final VoiceController? controller;

  const GlobalVoiceMicOverlay({
    super.key,
    required this.state,
    required this.navigatorKey,
    this.controller,
  });

  String _activeRole() {
    if (!state.isAuthenticated) return 'public';
    if (state.currentRole == 'doctor') return 'doctor';
    if (state.currentRole == 'admin') return 'admin';
    return 'patient';
  }

  void _openSheet() {
    final navContext = navigatorKey.currentContext;
    if (navContext == null) return;

    if (VoiceNavigationBus.instance.isInLiveCall) {
      ScaffoldMessenger.maybeOf(navContext)?.showSnackBar(
        SnackBar(
          content: Text(
            state.language == 'bn'
                ? 'ভিডিও কল চলাকালীন ভয়েস কমান্ড বিরতিতে থাকে যাতে অডিওতে সমস্যা না হয়।'
                : 'Voice commands pause during live video calls to protect call audio.',
          ),
        ),
      );
      return;
    }

    showModalBottomSheet<void>(
      context: navContext,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (_) => VoiceCommandSheet(
        state: state,
        role: _activeRole(),
        navigatorKey: navigatorKey,
        controller: controller,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final keyboardOpen = MediaQuery.viewInsetsOf(context).bottom > 0;
    return ListenableBuilder(
      listenable: VoiceNavigationBus.instance,
      builder: (context, _) {
        if (keyboardOpen || VoiceNavigationBus.instance.floatingMicSuppressed) {
          return const SizedBox.shrink();
        }
        final inCall = VoiceNavigationBus.instance.isInLiveCall;
        final bottomOffset = VoiceNavigationBus.instance.floatingMicBottomOffset;
        final isDark = Theme.of(context).brightness == Brightness.dark;
        return Positioned(
          right: 16,
          bottom: bottomOffset,
          child: SafeArea(
            child: Material(
              elevation: 2,
              shadowColor: Colors.black.withValues(alpha: 0.16),
              shape: CircleBorder(
                side: BorderSide(
                  color: inCall
                      ? Colors.transparent
                      : (isDark ? AppColors.darkBorder : AppColors.lightBorder),
                ),
              ),
              color: inCall ? Colors.grey.shade600 : AppColors.primary,
              child: InkWell(
                key: const Key('global_voice_mic_fab'),
                customBorder: const CircleBorder(),
                onTap: _openSheet,
                child: Padding(
                  padding: const EdgeInsets.all(11),
                  child: Icon(
                    inCall ? Icons.mic_off_rounded : Icons.mic_rounded,
                    color: Colors.white,
                    size: 22,
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

class VoiceCommandSheet extends StatefulWidget {
  final AppState state;
  final String role;
  final GlobalKey<NavigatorState> navigatorKey;
  final VoiceController? controller;

  const VoiceCommandSheet({
    super.key,
    required this.state,
    required this.role,
    required this.navigatorKey,
    this.controller,
  });

  @override
  State<VoiceCommandSheet> createState() => _VoiceCommandSheetState();
}

class _VoiceCommandSheetState extends State<VoiceCommandSheet> {
  late final VoiceController _controller;
  late final bool _ownsController;
  final _textController = TextEditingController();

  VoiceCommandResult? _lastResult;
  String? _statusText;
  String? _micLanguageOverride;

  String get _effectiveMicLanguage => _micLanguageOverride ?? widget.state.language;

  static const Map<String, List<Map<String, String>>> _roleChips = {
    'public': [
      {'en': 'Login', 'bn': 'লগইন', 'cmd': 'Open login'},
      {'en': 'Bangla Mode', 'bn': 'বাংলা ভাষা', 'cmd': 'Switch to Bangla'},
      {'en': 'Dark Mode', 'bn': 'ডার্ক মোড', 'cmd': 'Dark mode'},
    ],
    'patient': [
      {'en': 'Find Cardiologist', 'bn': 'হৃদরোগের ডাক্তার', 'cmd': 'Find a cardiologist'},
      {'en': 'My Appointments', 'bn': 'অ্যাপয়েন্টমেন্ট', 'cmd': 'Open appointments'},
      {'en': 'Ask Cura AI', 'bn': 'কিউরা এআই', 'cmd': 'Open Cura AI'},
      {'en': 'Medical Records', 'bn': 'মেডিকেল রেকর্ড', 'cmd': 'Open medical records'},
    ],
    'doctor': [
      {'en': 'My Schedule', 'bn': 'আমার শিডিউল', 'cmd': 'Open my schedule'},
      {'en': 'Appointments', 'bn': 'অ্যাপয়েন্টমেন্ট', 'cmd': 'Open appointments'},
      {'en': 'Patients', 'bn': 'রোগী তালিকা', 'cmd': 'Open patients'},
      {'en': 'Calendar', 'bn': 'ক্যালেন্ডার', 'cmd': 'Open calendar'},
    ],
    'admin': [
      {'en': 'Financial Ledger', 'bn': 'আর্থিক লেজার', 'cmd': 'Open financial ledger'},
      {'en': 'Doctor Approvals', 'bn': 'ডাক্তার ম্যানেজমেন্ট', 'cmd': 'Open doctors'},
      {'en': 'Security Audit', 'bn': 'অডিট সেশন', 'cmd': 'Open audit'},
      {'en': 'Analytics Reports', 'bn': 'রিপোর্ট', 'cmd': 'Open reports'},
    ],
  };

  @override
  void initState() {
    super.initState();
    _ownsController = widget.controller == null;
    _controller = widget.controller ?? VoiceController();
  }

  @override
  void dispose() {
    _textController.dispose();
    if (_ownsController) {
      _controller.dispose();
    }
    super.dispose();
  }

  Future<void> _handleTranscript(String text) async {
    final clean = text.trim();
    if (clean.isEmpty) return;

    final lang = widget.state.language;
    final result = await _controller.resolveCommand(
      transcript: clean,
      role: widget.role,
      language: lang,
    );

    if (!mounted) return;
    final reply = result.replyFor(lang);
    setState(() {
      _lastResult = result;
      _statusText = reply;
    });

    if (result.action == 'emergency_alert' || result.action == 'reply') {
      await _controller.speak(reply, lang);
      return;
    }

    if (result.action == 'set_language' && result.params.language != null) {
      if (widget.state.language != result.params.language) {
        widget.state.toggleLanguage();
      }
      setState(() => _micLanguageOverride = null);
      await _controller.speak(result.replyFor(result.params.language!), result.params.language!);
      return;
    }

    if (result.action == 'set_theme' && result.params.theme != null) {
      final wantsDark = result.params.theme == 'dark';
      final isDark = widget.state.themeMode == ThemeMode.dark;
      if (wantsDark != isDark) {
        widget.state.toggleTheme();
      }
      await _controller.speak(reply, lang);
      return;
    }

    if (widget.role == 'public' &&
        (result.target == 'login' || result.target == 'register')) {
      await _controller.speak(reply, lang);
      if (mounted) {
        Navigator.of(context).pop();
        widget.navigatorKey.currentState?.push(
          MaterialPageRoute(builder: (_) => const LoginScreen()),
        );
      }
      return;
    }

    // Dispatch to active shell (`PatientShell`, `DoctorShell`, `AdminShell`)
    final dispatched = VoiceNavigationBus.instance.dispatch(result);
    if (dispatched) {
      await _controller.speak(reply, lang);
      if (mounted) {
        Navigator.of(context).pop();
      }
      return;
    }

    await _controller.speak(reply, lang);
  }

  void _toggleMic() {
    if (_controller.isListening) {
      _controller.stopListening();
    } else {
      _controller.startListening(
        language: _effectiveMicLanguage,
        onFinalTranscript: (text) => _handleTranscript(text),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final chips = _roleChips[widget.role] ?? _roleChips['patient']!;

    return AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        return Padding(
          padding: EdgeInsets.fromLTRB(
            18,
            14,
            18,
            MediaQuery.of(context).viewInsets.bottom + 20,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Drag handle
              Center(
                child: Container(
                  width: 38,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 12),
                  decoration: BoxDecoration(
                    color: Colors.grey.shade400,
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              ),

              // Header row
              Row(
                children: [
                  const Icon(Icons.auto_awesome_rounded, color: AppColors.primary, size: 20),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      lang == 'bn' ? 'মিটডক ভয়েস কমান্ড' : 'MeetDoc Voice Command',
                      style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                    ),
                  ),
                  TextButton(
                    style: TextButton.styleFrom(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      minimumSize: Size.zero,
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    onPressed: () {
                      setState(() {
                        _micLanguageOverride = _effectiveMicLanguage == 'en' ? 'bn' : 'en';
                      });
                    },
                    child: Text(
                      _effectiveMicLanguage == 'en' ? 'MIC: EN' : 'MIC: বাং',
                      style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold),
                    ),
                  ),
                  IconButton(
                    tooltip: _controller.ttsEnabled ? 'Voice Reply ON' : 'Voice Reply OFF',
                    icon: Icon(
                      _controller.ttsEnabled ? Icons.volume_up_rounded : Icons.volume_off_rounded,
                      color: AppColors.primary,
                    ),
                    onPressed: _controller.toggleTts,
                  ),
                ],
              ),
              const SizedBox(height: 10),

              // Primary Mic Capture Row
              Row(
                children: [
                  GestureDetector(
                    onTap: _controller.isProcessing ? null : _toggleMic,
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 200),
                      width: 56,
                      height: 56,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: _controller.isListening ? Colors.red.shade600 : AppColors.primary,
                      ),
                      child: Icon(
                        _controller.isListening ? Icons.mic_off_rounded : Icons.mic_rounded,
                        color: Colors.white,
                        size: 28,
                      ),
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          _controller.isListening
                              ? (lang == 'bn' ? 'শুনছি... কথা বলুন' : 'Listening... speak now')
                              : _controller.isProcessing
                                  ? (lang == 'bn' ? 'কমান্ড বিশ্লেষণ করা হচ্ছে...' : 'Understanding command...')
                                  : (lang == 'bn'
                                      ? 'মাইকে ট্যাপ করে ইংরেজি বা বাংলায় বলুন'
                                      : 'Tap mic & speak in English or Bangla'),
                          style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          _controller.liveTranscript.isNotEmpty
                              ? '"${_controller.liveTranscript}"'
                              : (lang == 'bn'
                                  ? 'যেমন: "হৃদরোগের ডাক্তার খুঁজুন"'
                                  : 'e.g. "Find a cardiologist" or "Open appointments"'),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                        ),
                      ],
                    ),
                  ),
                ],
              ),

              if (_lastResult?.action == 'emergency_alert') ...[
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFEF2F2),
                    border: Border.all(color: const Color(0xFFF87171)),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Icon(Icons.warning_amber_rounded, color: Color(0xFFB91C1C)),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          _lastResult!.replyFor(lang),
                          style: const TextStyle(
                            color: Color(0xFF991B1B),
                            fontWeight: FontWeight.w600,
                            fontSize: 12.5,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ] else if (_statusText != null) ...[
                const SizedBox(height: 10),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(_statusText!, style: const TextStyle(fontSize: 12.5)),
                ),
              ],

              if (_controller.errorMessage != null) ...[
                const SizedBox(height: 8),
                Text(
                  _controller.errorMessage!,
                  style: TextStyle(fontSize: 12, color: Colors.orange.shade800),
                ),
              ],

              const SizedBox(height: 12),

              // Quick Command Chips
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: chips.map((chip) {
                  return ActionChip(
                    label: Text(
                      lang == 'bn' ? chip['bn']! : chip['en']!,
                      style: const TextStyle(fontSize: 12),
                    ),
                    onPressed: _controller.isProcessing
                        ? null
                        : () => _handleTranscript(chip['cmd']!),
                  );
                }).toList(),
              ),

              const SizedBox(height: 12),

              // Typed Fallback Command Input
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      key: const Key('voice_command_fallback_input'),
                      controller: _textController,
                      decoration: InputDecoration(
                        isDense: true,
                        hintText: lang == 'bn'
                            ? 'বা কমান্ড লিখুন...'
                            : 'Or type a command...',
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      onSubmitted: (val) {
                        _textController.clear();
                        _handleTranscript(val);
                      },
                    ),
                  ),
                  const SizedBox(width: 8),
                  FilledButton(
                    key: const Key('voice_command_fallback_submit'),
                    onPressed: _controller.isProcessing
                        ? null
                        : () {
                            final val = _textController.text;
                            _textController.clear();
                            _handleTranscript(val);
                          },
                    child: const Icon(Icons.send_rounded, size: 18),
                  ),
                ],
              ),
            ],
          ),
        );
      },
    );
  }
}
