import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/core/voice/voice_command_models.dart';
import 'package:meetdoc_mobile/core/voice/voice_command_parser.dart';
import 'package:meetdoc_mobile/core/voice/voice_controller.dart';
import 'package:meetdoc_mobile/core/voice/voice_navigation_bus.dart';
import 'package:meetdoc_mobile/shared/widgets/voice_command_sheet.dart';
import 'package:meetdoc_mobile/state/app_state.dart';
import 'package:meetdoc_mobile/state/app_state_provider.dart';

void main() {
  group('VoiceCommandParser (Bilingual EN + BN)', () {
    test('matches English & Bangla doctor specialty searches for patient', () {
      final en = VoiceCommandParser.parseLocally('Find a cardiologist', 'patient');
      expect(en, isNotNull);
      expect(en!.action, 'find_doctors');
      expect(en.params.specialty, 'Cardiology');

      final bn = VoiceCommandParser.parseLocally('শিশু ডাক্তার দেখাও', 'patient');
      expect(bn, isNotNull);
      expect(bn!.action, 'find_doctors');
      expect(bn.params.specialty, 'Pediatrics');
    });

    test('extracts doctor name queries and symptom Cura AI handoff', () {
      final doc = VoiceCommandParser.parseLocally('Search Doctor Rahman', 'patient');
      expect(doc?.action, 'find_doctors');
      expect(doc?.params.query, 'Rahman');

      final ai = VoiceCommandParser.parseLocally(
        'Ask Cura AI about severe headache and fever',
        'patient',
      );
      expect(ai?.action, 'ask_ai');
      expect(ai?.target, 'ai_assistant');
      expect(ai?.params.prompt, contains('severe headache'));
    });

    test('enforces role boundaries between patient, doctor, and admin', () {
      expect(
        VoiceCommandParser.parseLocally('Open financial ledger', 'patient'),
        isNull,
      );

      final admin = VoiceCommandParser.parseLocally('Open financial ledger', 'admin');
      expect(admin?.action, 'navigate');
      expect(admin?.target, 'admin_transactions');

      final doctor = VoiceCommandParser.parseLocally('Open my weekly schedule', 'doctor');
      expect(doctor?.action, 'navigate');
      expect(doctor?.target, 'schedule');
    });

    test('triggers immediate 999 emergency alert in English and Bangla', () {
      final en = VoiceCommandParser.parseLocally('I have crushing chest pain', 'patient');
      expect(en?.action, 'emergency_alert');
      expect(en?.requiresConfirmation, isTrue);

      final bn = VoiceCommandParser.parseLocally('আমার বুকে তীব্র ব্যথা', 'public');
      expect(bn?.action, 'emergency_alert');
    });

    test('responds warmly to greetings with dari and routes personal info tasks instantly', () {
      final helloBn = VoiceCommandParser.parseLocally('হ্যালো।', 'patient');
      expect(helloBn?.action, 'reply');
      expect(helloBn?.replyBn, contains('মিটডক'));

      final personalInfo = VoiceCommandParser.parseLocally(
        'bring me to the page where i need to update my personal information',
        'patient',
      );
      expect(personalInfo?.action, 'navigate');
      expect(personalInfo?.target, 'profile');

      final bnPersonal = VoiceCommandParser.parseLocally('আমার ব্যক্তিগত তথ্য আপডেট করতে চাই', 'patient');
      expect(bnPersonal?.target, 'profile');

      final uploadLab = VoiceCommandParser.parseLocally('where can I upload my blood test report', 'patient');
      expect(uploadLab?.target, 'medical_records');
    });
  });

  group('GlobalVoiceMicOverlay & VoiceCommandSheet Widget', () {
    testWidgets('renders persistent mic icon and dispatches typed command via VoiceNavigationBus',
        (WidgetTester tester) async {
      final state = AppState();
      final navKey = GlobalKey<NavigatorState>();
      final controller = VoiceController(useNativePlugins: false);

      VoiceCommandResult? received;
      void handler(VoiceCommandResult res) => received = res;
      VoiceNavigationBus.instance.registerHandler(handler);
      addTearDown(() {
        VoiceNavigationBus.instance.unregisterHandler(handler);
        controller.dispose();
        state.dispose();
      });

      await tester.pumpWidget(
        AppStateProvider(
          notifier: state,
          child: MaterialApp(
            navigatorKey: navKey,
            home: Scaffold(
              body: Stack(
                children: [
                  const Center(child: Text('Any MeetDoc Screen')),
                  GlobalVoiceMicOverlay(
                    state: state,
                    navigatorKey: navKey,
                    controller: controller,
                  ),
                ],
              ),
            ),
          ),
        ),
      );

      // Persistent mic FAB exists on screen
      final micFab = find.byKey(const Key('global_voice_mic_fab'));
      expect(micFab, findsOneWidget);

      // Open sheet and submit a command via fallback input
      await tester.tap(micFab);
      await tester.pumpAndSettle();

      await tester.enterText(
        find.byKey(const Key('voice_command_fallback_input')),
        'Switch to Bangla',
      );
      await tester.tap(find.byKey(const Key('voice_command_fallback_submit')));
      await tester.pumpAndSettle();
      expect(state.language, 'bn');

      // Test shell dispatch via chip / typed command on a fresh patient sheet
      await tester.enterText(
        find.byKey(const Key('voice_command_fallback_input')),
        'Open login',
      );
      await tester.tap(find.byKey(const Key('voice_command_fallback_submit')));
      await tester.pumpAndSettle();

      // Also verify direct VoiceNavigationBus dispatch works for authenticated roles
      final cmd = VoiceCommandParser.parseLocally('Find a dermatologist', 'patient')!;
      expect(VoiceNavigationBus.instance.dispatch(cmd), isTrue);
      expect(received?.params.specialty, 'Dermatology');
    });
  });
}
