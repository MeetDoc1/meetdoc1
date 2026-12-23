import 'package:flutter/material.dart';

import '../../state/app_state_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../core/localization/app_translations.dart';
import '../../core/voice/voice_command_models.dart';
import '../../core/voice/voice_navigation_bus.dart';
import '../../shared/widgets/brand_logo.dart';
import 'screens/doctor_dashboard_tab.dart';
import 'screens/doctor_calendar_tab.dart';
import 'screens/doctor_schedule_screen.dart';
import 'screens/doctor_appointments_tab.dart';
import 'screens/doctor_patients_tab.dart';
import 'screens/doctor_profile_tab.dart';
import 'screens/doctor_notifications_screen.dart';

class DoctorShell extends StatefulWidget {
  const DoctorShell({super.key});

  @override
  State<DoctorShell> createState() => _DoctorShellState();
}

class _DoctorShellState extends State<DoctorShell> {
  int _currentIndex = 0;

  @override
  void initState() {
    super.initState();
    VoiceNavigationBus.instance.registerHandler(_handleVoiceCommand);
  }

  @override
  void dispose() {
    VoiceNavigationBus.instance.unregisterHandler(_handleVoiceCommand);
    super.dispose();
  }

  void _handleVoiceCommand(VoiceCommandResult result) {
    if (!mounted || result.action != 'navigate') return;
    final state = AppStateProvider.of(context);
    switch (result.target) {
      case 'dashboard':
        setState(() => _currentIndex = 0);
        break;
      case 'calendar':
        setState(() => _currentIndex = 1);
        break;
      case 'appointments':
        setState(() => _currentIndex = 2);
        break;
      case 'patients':
        setState(() => _currentIndex = 3);
        break;
      case 'profile':
        setState(() => _currentIndex = 4);
        break;
      case 'schedule':
        Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => DoctorScheduleScreen(state: state)),
        );
        break;
      case 'notifications':
        Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => DoctorNotificationsScreen(state: state)),
        );
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppStateProvider.of(context);
    final lang = state.language;

    final tabs = [
      DoctorDashboardTab(
        state: state,
        onTabChange: (i) => setState(() => _currentIndex = i),
      ),
      DoctorCalendarTab(state: state),
      DoctorAppointmentsTab(state: state),
      DoctorPatientsTab(state: state),
      DoctorProfileTab(state: state),
    ];

    final titles = [
      lang == 'bn' ? 'ডাক্তার ড্যাশবোর্ড' : 'Doctor Dashboard',
      AppTranslations.get('calendar', lang),
      AppTranslations.get('appointments', lang),
      lang == 'bn' ? 'রোগী তালিকা' : 'Patients',
      AppTranslations.get('profile', lang),
    ];

    return Scaffold(
      appBar: AppBar(
        title: _currentIndex == 0
            ? const BrandLogo(size: 28)
            : Text(titles[_currentIndex]),
        actions: [
          // Notifications inbox with unread badge (synced with Web via Supabase)
          Stack(
            children: [
              IconButton(
                tooltip: AppTranslations.get('notifications', lang),
                icon: const Icon(Icons.notifications_none_rounded),
                onPressed: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => DoctorNotificationsScreen(state: state),
                    ),
                  );
                },
              ),
              if (state.unreadNotificationCount > 0)
                Positioned(
                  top: 8,
                  right: 8,
                  child: Container(
                    padding: const EdgeInsets.all(4),
                    decoration: const BoxDecoration(
                      color: Colors.red,
                      shape: BoxShape.circle,
                    ),
                    child: Text(
                      '${state.unreadNotificationCount}',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 9,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                ),
            ],
          ),

          // Availability Routine Editor shortcut
          IconButton(
            tooltip: 'Edit Weekly Routine',
            icon: const Icon(Icons.tune_rounded, color: AppColors.primary),
            onPressed: () {
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => DoctorScheduleScreen(state: state),
                ),
              );
            },
          ),

          // Language toggle
          TextButton(
            child: Text(
              lang == 'bn' ? 'ENG' : 'বাং',
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            onPressed: () => state.toggleLanguage(),
          ),
        ],
      ),
      body: IndexedStack(index: _currentIndex, children: tabs),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _currentIndex,
        onDestinationSelected: (idx) => setState(() => _currentIndex = idx),
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.dashboard_outlined),
            selectedIcon: const Icon(Icons.dashboard_rounded),
            label: lang == 'bn' ? 'ড্যাশবোর্ড' : 'Overview',
          ),
          NavigationDestination(
            icon: const Icon(Icons.calendar_month_outlined),
            selectedIcon: const Icon(Icons.calendar_month_rounded),
            label: AppTranslations.get('calendar', lang),
          ),
          NavigationDestination(
            icon: const Icon(Icons.event_note_outlined),
            selectedIcon: const Icon(Icons.event_note_rounded),
            label: AppTranslations.get('appointments', lang),
          ),
          NavigationDestination(
            icon: const Icon(Icons.people_outline_rounded),
            selectedIcon: const Icon(Icons.people_rounded),
            label: lang == 'bn' ? 'রোগীগণ' : 'Patients',
          ),
          NavigationDestination(
            icon: const Icon(Icons.person_outline_rounded),
            selectedIcon: const Icon(Icons.person_rounded),
            label: AppTranslations.get('profile', lang),
          ),
        ],
      ),
    );
  }
}
