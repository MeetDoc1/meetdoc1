import 'package:flutter/material.dart';
import 'state/app_state.dart';
import 'state/app_state_provider.dart';
import 'core/theme/app_theme.dart';
import 'features/onboarding/welcome_screen.dart';
import 'features/patient/patient_shell.dart';
import 'features/doctor/doctor_shell.dart';
import 'features/admin/admin_shell.dart';
import 'shared/widgets/appointment_chat_overlay.dart';
import 'shared/widgets/voice_command_sheet.dart';

class MeetDocApp extends StatefulWidget {
  const MeetDocApp({super.key});

  @override
  State<MeetDocApp> createState() => _MeetDocAppState();
}

class _MeetDocAppState extends State<MeetDocApp> {
  late final AppState _state;
  final GlobalKey<NavigatorState> _navigatorKey = GlobalKey<NavigatorState>();

  @override
  void initState() {
    super.initState();
    _state = AppState();
  }

  @override
  void dispose() {
    _state.dispose();
    super.dispose();
  }

  Widget _resolveHome() {
    if (_state.isAuthenticated) {
      if (_state.currentRole == 'doctor') return const DoctorShell();
      if (_state.currentRole == 'admin') return const AdminShell();
      return const PatientShell();
    }
    return const WelcomeScreen();
  }

  @override
  Widget build(BuildContext context) {
    return AppStateProvider(
      notifier: _state,
      child: ListenableBuilder(
        listenable: _state,
        builder: (context, _) {
          return MaterialApp(
            navigatorKey: _navigatorKey,
            title: 'MeetDoc',
            debugShowCheckedModeBanner: false,
            theme: AppTheme.lightTheme,
            darkTheme: AppTheme.darkTheme,
            themeMode: _state.themeMode,
            home: _resolveHome(),
            builder: (context, child) {
              if (_state.isIpBlocked) {
                final isBn = _state.language == 'bn';
                return Scaffold(
                  body: SafeArea(
                    child: Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 420),
                          child: Container(
                            padding: const EdgeInsets.all(24),
                            decoration: BoxDecoration(
                              color: Theme.of(context).cardColor,
                              borderRadius: BorderRadius.circular(20),
                              border: Border.all(
                                color: Colors.red.withValues(alpha: 0.35),
                              ),
                            ),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Container(
                                  width: 64,
                                  height: 64,
                                  decoration: BoxDecoration(
                                    color: Colors.red.withValues(alpha: 0.12),
                                    borderRadius: BorderRadius.circular(18),
                                  ),
                                  child: const Icon(
                                    Icons.gpp_bad_rounded,
                                    color: Colors.red,
                                    size: 36,
                                  ),
                                ),
                                const SizedBox(height: 16),
                                Text(
                                  isBn
                                      ? 'অ্যাডমিন দ্বারা আপনাকে ব্লক করা হয়েছে'
                                      : 'You are blocked by admin',
                                  textAlign: TextAlign.center,
                                  style: Theme.of(context).textTheme.titleLarge
                                      ?.copyWith(
                                        fontWeight: FontWeight.w700,
                                        color: Colors.red.shade700,
                                      ),
                                ),
                                const SizedBox(height: 10),
                                Text(
                                  isBn
                                      ? 'অ্যাডমিন আনব্লক না করা পর্যন্ত আপনি প্ল্যাটফর্ম ব্যবহার করতে পারবেন না।'
                                      : 'Your access to MeetDoc has been restricted. You cannot use the platform until an admin unblocks you.',
                                  textAlign: TextAlign.center,
                                  style: Theme.of(context).textTheme.bodyMedium,
                                ),
                                if (_state.ipBlockReason != null &&
                                    _state.ipBlockReason!.isNotEmpty) ...[
                                  const SizedBox(height: 16),
                                  Container(
                                    width: double.infinity,
                                    padding: const EdgeInsets.all(12),
                                    decoration: BoxDecoration(
                                      color: Colors.red.withValues(alpha: 0.06),
                                      borderRadius: BorderRadius.circular(12),
                                    ),
                                    child: Text(
                                      '${isBn ? 'কারণ' : 'Reason'}: ${_state.ipBlockReason}',
                                      style: Theme.of(
                                        context,
                                      ).textTheme.bodySmall,
                                    ),
                                  ),
                                ],
                                const SizedBox(height: 18),
                                SizedBox(
                                  width: double.infinity,
                                  child: ElevatedButton(
                                    onPressed: () {
                                      _state.checkSecurityBlockStatus();
                                    },
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor: Colors.red.shade700,
                                      foregroundColor: Colors.white,
                                      padding: const EdgeInsets.symmetric(
                                        vertical: 12,
                                      ),
                                    ),
                                    child: Text(
                                      isBn
                                          ? 'অ্যাক্সেস স্ট্যাটাস পুনরায় যাচাই করুন'
                                          : 'Check Access Status',
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                );
              }
              return Stack(
                children: [
                  ?child,
                  GlobalAppointmentChatOverlay(
                    state: _state,
                    navigatorKey: _navigatorKey,
                  ),
                  GlobalVoiceMicOverlay(
                    state: _state,
                    navigatorKey: _navigatorKey,
                  ),
                ],
              );
            },
          );
        },
      ),
    );
  }
}
