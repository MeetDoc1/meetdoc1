import 'package:flutter/material.dart';
import 'state/app_state.dart';
import 'state/app_state_provider.dart';
import 'core/theme/app_theme.dart';
import 'features/onboarding/welcome_screen.dart';
import 'features/patient/patient_shell.dart';
import 'features/doctor/doctor_shell.dart';
import 'features/admin/admin_shell.dart';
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
              return Stack(
                children: [
                  ?child,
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
