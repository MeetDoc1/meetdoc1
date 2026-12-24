import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/features/patient/screens/ai_assistant_tab.dart';
import 'package:meetdoc_mobile/features/patient/services/ai_service.dart';
import 'package:meetdoc_mobile/state/app_state.dart';

class _FakeAiService extends AiService {
  final CuraAiResponse Function(String message, bool isFirst) responder;

  _FakeAiService(this.responder) : super(baseUrl: 'http://localhost:8000');

  @override
  Future<CuraAiResponse> askQuestion({
    required String message,
    String? sessionId,
    bool isFirstMessage = false,
    Duration timeout = const Duration(seconds: 30),
  }) async {
    return responder(message, isFirstMessage);
  }

  @override
  Future<bool> resetSession(String sessionId) async => true;
}

class _StubAppState extends AppState {}

void main() {
  test('CuraAiResponse parses present/ruled-out symptoms and FALLBACK metadata cleanly', () {
    final parsed = CuraAiResponse.fromJson({
      'session_id': 'm-1',
      'status': 'FALLBACK',
      'reply': 'Unusual or complex symptom combination — consult an Internal Medicine physician.',
      'recommended_specialty': 'General Medicine',
      'recommended_specialist': 'Internal Medicine / General Physician',
      'specialist_reason': 'Internal Medicine specialist can coordinate lab workup.',
      'knowledge_source': 'NIH MedlinePlus',
      'present_symptoms': ['Abdominal pain', 'abdominal pain', 'Dark urine', ''],
      'ruled_out_symptoms': ['Fever', 'Typhoid Fever'],
      'max_followups': 4,
    });

    expect(parsed.status, 'FALLBACK');
    expect(parsed.disease, isNull);
    expect(parsed.confidence, isNull);
    expect(parsed.maxFollowups, 4);
    expect(parsed.presentSymptoms, ['Abdominal pain', 'Dark urine']);
    expect(parsed.ruledOutSymptoms, ['Fever', 'Typhoid Fever']);
    expect(parsed.knowledgeSource, 'NIH MedlinePlus');
  });

  testWidgets('AiAssistantTab binds Symptom Summary strictly to presentSymptoms and hides LOW follow-up lock-in', (
    WidgetTester tester,
  ) async {
    final fakeService = _FakeAiService((msg, isFirst) {
      return CuraAiResponse(
        sessionId: 'm-low-1',
        status: 'FOLLOWUP_REQUIRED',
        reply: 'Have you noticed any limb weakness?',
        followupQuestion: 'Have you noticed any limb weakness?',
        recommendedSpecialty: 'General Medicine',
        recommendedSpecialist: 'Pulmonologist',
        disease: 'Pneumonia',
        confidence: 'LOW',
        presentSymptoms: ['Severe abdominal pain'],
        ruledOutSymptoms: ['Fever', 'Typhoid Fever'],
      );
    });

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AiAssistantTab(
            state: _StubAppState(),
            onTabChange: (_, [_]) {},
            aiService: fakeService,
          ),
        ),
      ),
    );

    await tester.enterText(
      find.byType(TextField),
      "no fever and not typhoid, I have severe abdominal pain",
    );
    await tester.tap(find.byIcon(Icons.send_rounded));
    await tester.pumpAndSettle();

    // Symptom summary starts collapsed in the compact header dropdown bar
    expect(find.text('Symptoms (1)'), findsOneWidget);
    expect(find.text('✓ Severe abdominal pain'), findsNothing);
    expect(find.textContaining('no fever and not typhoid'), findsOneWidget); // chat bubble only
    expect(find.textContaining('Recommended specialist'), findsNothing);

    // Expanding the dropdown reveals reported backend present_symptoms
    await tester.tap(find.byKey(const Key('cura_ai_triage_dropdown')));
    await tester.pumpAndSettle();

    expect(find.text('✓ Severe abdominal pain'), findsOneWidget);
    expect(find.textContaining('✓ no fever'), findsNothing);
    expect(find.textContaining('✓ Pneumonia'), findsNothing);
    expect(find.text('Recommended specialist'), findsNothing);
  });
}
