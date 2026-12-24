import 'package:flutter/material.dart';

import '../../state/app_state_provider.dart';
import '../../core/localization/app_translations.dart';
import '../../core/theme/app_theme.dart';
import '../../core/voice/voice_command_models.dart';
import '../../core/voice/voice_navigation_bus.dart';
import '../../shared/widgets/brand_logo.dart';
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
  String? _preselectedQuery;
  String? _pendingAiPrompt;

  @override
  void initState() {
    super.initState();
    VoiceNavigationBus.instance.registerHandler(_handleVoiceCommand);
    _syncFloatingMic();
  }

  @override
  void dispose() {
    VoiceNavigationBus.instance.unregisterHandler(_handleVoiceCommand);
    VoiceNavigationBus.instance.setFloatingMicLayout(suppressed: false, bottomOffset: 78);
    super.dispose();
  }

  void _syncFloatingMic() {
    VoiceNavigationBus.instance.setFloatingMicLayout(
      suppressed: _currentIndex == 3,
      bottomOffset: _currentIndex == 4 ? 142 : 78,
    );
  }

  void _setTab(int index, {String? specialty, String? query, String? aiPrompt}) {
    setState(() {
      _currentIndex = index;
      if (specialty != null && specialty.isNotEmpty) {
        _preselectedSpecialty = specialty;
      }
      if (query != null) {
        _preselectedQuery = query;
      }
      if (aiPrompt != null) {
        _pendingAiPrompt = aiPrompt;
      }
    });
    _syncFloatingMic();
  }

  void _handleVoiceCommand(VoiceCommandResult result) {
    if (!mounted) return;
    final state = AppStateProvider.of(context);

    if (result.action == 'find_doctors') {
      _setTab(1, specialty: result.params.specialty, query: result.params.query);
      return;
    }

    if (result.action == 'ask_ai') {
      _setTab(3, aiPrompt: result.params.prompt);
      return;
    }

    if (result.action == 'navigate') {
      switch (result.target) {
        case 'dashboard':
          _setTab(0);
          break;
        case 'find_doctors':
          _setTab(1);
          break;
        case 'appointments':
          _setTab(2);
          break;
        case 'ai_assistant':
          _setTab(3);
          break;
        case 'medical_records':
          _setTab(4);
          break;
        case 'profile':
          _setTab(5);
          break;
        case 'notifications':
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => PatientNotificationsScreen(state: state),
            ),
          );
          break;
      }
    }
  }

  void _handleTabChange(int index, [String? specialty]) {
    _setTab(index, specialty: specialty);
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
        initialQuery: _preselectedQuery,
        onSpecialtyCleared: () => setState(() => _preselectedSpecialty = null),
        onQueryCleared: () => setState(() => _preselectedQuery = null),
      ),
      PatientAppointmentsTab(state: state),
      AiAssistantTab(
        state: state,
        onTabChange: _handleTabChange,
        initialPrompt: _pendingAiPrompt,
        onPromptConsumed: () => setState(() => _pendingAiPrompt = null),
      ),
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
        title: _currentIndex == 0
            ? const BrandLogo(size: 28)
            : Text(titles[_currentIndex]),
        actions: [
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
      body: Column(
        children: [
          if (state.activeMedicineAlerts.isNotEmpty)
            MaterialBanner(
              backgroundColor: AppColors.primary.withValues(alpha: 0.1),
              leading: const Icon(Icons.medication_rounded, color: AppColors.primary),
              content: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    lang == 'bn'
                        ? state.activeMedicineAlerts.first.titleBn
                        : state.activeMedicineAlerts.first.title,
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                  ),
                  Text(
                    lang == 'bn'
                        ? state.activeMedicineAlerts.first.messageBn
                        : state.activeMedicineAlerts.first.message,
                    style: const TextStyle(fontSize: 12),
                  ),
                ],
              ),
              actions: [
                TextButton(
                  onPressed: () {
                    final id = state.activeMedicineAlerts.first.id;
                    state.markNotificationRead(id);
                    state.dismissMedicineAlert(id);
                  },
                  child: Text(lang == 'bn' ? 'খেয়েছি' : 'Mark Taken'),
                ),
              ],
            ),
          Expanded(
            child: IndexedStack(index: _currentIndex, children: tabs),
          ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _currentIndex,
        onDestinationSelected: (idx) => _setTab(idx),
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
