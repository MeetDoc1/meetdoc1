import 'package:flutter/material.dart';
import '../../state/app_state_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../core/localization/app_translations.dart';
import '../../shared/widgets/brand_logo.dart';
import '../../shared/widgets/demo_clock_dialog.dart';
import 'screens/patient_home_tab.dart';
import 'screens/doctor_directory_tab.dart';
import 'screens/patient_appointments_tab.dart';
import 'screens/ai_assistant_tab.dart';
import 'screens/medical_records_tab.dart';
import 'screens/patient_profile_tab.dart';
import 'screens/patient_notifications_screen.dart';

class PatientShell extends StatefulWidget {
  const PatientShell({super.key});

  @override
  State<PatientShell> createState() => _PatientShellState();
}

class _PatientShellState extends State<PatientShell> {
  int _currentIndex = 0;
  String? _preselectedSpecialty;

  void _handleTabChange(int index, [String? specialty]) {
    setState(() {
      _currentIndex = index;
      if (specialty != null && specialty.isNotEmpty) {
        _preselectedSpecialty = specialty;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = AppStateProvider.of(context);
    final lang = state.language;

    final tabs = [
      PatientHomeTab(state: state, onTabChange: (i) => _handleTabChange(i)),
      DoctorDirectoryTab(
        state: state,
        initialSpecialty: _preselectedSpecialty,
        onSpecialtyCleared: () => setState(() => _preselectedSpecialty = null),
      ),
      PatientAppointmentsTab(state: state),
      AiAssistantTab(state: state, onTabChange: _handleTabChange),
      MedicalRecordsTab(state: state),
      PatientProfileTab(state: state),
    ];

    final titles = [
      AppTranslations.get('home', lang),
      AppTranslations.get('doctors', lang),
      AppTranslations.get('appointments', lang),
      AppTranslations.get('aiAssistant', lang),
      AppTranslations.get('records', lang),
      AppTranslations.get('profile', lang),
    ];

    return Scaffold(
      appBar: AppBar(
        title: _currentIndex == 0 ? const BrandLogo(size: 28) : Text(titles[_currentIndex]),
        actions: [
          // Demo Clock simulator trigger
          IconButton(
            tooltip: 'Simulate Demo Clock (Join Call test)',
            icon: const Icon(Icons.timer_outlined, color: AppColors.primary, size: 22),
            onPressed: () {
              showDialog(
                context: context,
                builder: (_) => DemoClockDialog(state: state),
              );
            },
          ),

          // Notification icon with unread badge
          Stack(
            children: [
              IconButton(
                icon: const Icon(Icons.notifications_none_rounded),
                onPressed: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => PatientNotificationsScreen(state: state),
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
                      style: const TextStyle(color: Colors.white, fontSize: 9, fontWeight: FontWeight.bold),
                    ),
                  ),
                ),
            ],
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
      body: IndexedStack(
        index: _currentIndex,
        children: tabs,
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _currentIndex,
        onDestinationSelected: (idx) => setState(() => _currentIndex = idx),
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.home_outlined),
            selectedIcon: const Icon(Icons.home_rounded),
            label: AppTranslations.get('home', lang),
          ),
          NavigationDestination(
            icon: const Icon(Icons.person_search_outlined),
            selectedIcon: const Icon(Icons.person_search_rounded),
            label: AppTranslations.get('doctors', lang),
          ),
          NavigationDestination(
            icon: const Icon(Icons.calendar_today_outlined),
            selectedIcon: const Icon(Icons.calendar_month_rounded),
            label: AppTranslations.get('appointments', lang),
          ),
          NavigationDestination(
            icon: const Icon(Icons.smart_toy_outlined),
            selectedIcon: const Icon(Icons.smart_toy_rounded),
            label: AppTranslations.get('aiAssistant', lang),
          ),
          NavigationDestination(
            icon: const Icon(Icons.folder_shared_outlined),
            selectedIcon: const Icon(Icons.folder_shared_rounded),
            label: AppTranslations.get('records', lang),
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

