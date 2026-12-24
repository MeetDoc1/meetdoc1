import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/core/voice/voice_navigation_bus.dart';
import 'package:meetdoc_mobile/features/admin/screens/admin_transactions_tab.dart';
import 'package:meetdoc_mobile/features/patient/patient_shell.dart';
import 'package:meetdoc_mobile/features/patient/services/ai_service.dart';
import 'package:meetdoc_mobile/models/models.dart';
import 'package:meetdoc_mobile/state/app_state.dart';
import 'package:meetdoc_mobile/state/app_state_provider.dart';
import 'package:meetdoc_mobile/utils/finance_metrics.dart';

class _SyncTestAppState extends AppState {
  final List<Transaction> mockTransactions;
  _SyncTestAppState({this.mockTransactions = const []});

  @override
  List<Transaction> get transactions => mockTransactions;
}

void main() {
  test('AiService defaults to production Hostnin API base URL instead of 10.0.2.2', () {
    AiService.customBaseUrl = null;
    final service = AiService();
    expect(service.baseUrl, 'https://meetdoc.websy.bd/api');
    expect(service.baseUrl.contains('10.0.2.2'), isFalse);
  });

  test('buildMobileIncomeReport computes monthly income and MoM growth accurately', () {
    final txns = [
      Transaction(
        id: 't-nov',
        appointmentId: 'a-nov',
        patientId: 'p-1',
        patientName: 'Patient One',
        doctorId: 'd-1',
        doctorName: 'Dr. One',
        totalAmount: 400,
        doctorShare: 300,
        platformFee: 100,
        paymentMethod: 'bKash',
        status: 'PAID',
        date: '2026-11-18 10:00',
      ),
      Transaction(
        id: 't-dec',
        appointmentId: 'a-dec',
        patientId: 'p-2',
        patientName: 'Patient Two',
        doctorId: 'd-1',
        doctorName: 'Dr. One',
        totalAmount: 800,
        doctorShare: 600,
        platformFee: 200,
        paymentMethod: 'bKash',
        status: 'PAID',
        date: '2026-12-24 14:20',
      ),
    ];

    final report = buildMobileIncomeReport(txns);
    expect(report.overall.grossRevenue, 1200);
    expect(report.overall.platformIncome, 300);
    expect(report.monthsDesc.length, 2);
    expect(report.monthsDesc[0].monthKey, '2026-12');
    expect(report.monthsDesc[0].momGrowthPct, 100.0);
  });

  testWidgets('AdminTransactionsTab renders Monthly income statement and filters by month', (
    WidgetTester tester,
  ) async {
    final state = _SyncTestAppState(
      mockTransactions: [
        Transaction(
          id: 't-nov',
          customId: 'TXN-1001',
          appointmentId: 'a-nov',
          patientId: 'p-1',
          patientName: 'Rahim Patient',
          doctorId: 'd-1',
          doctorName: 'Dr. Karim',
          totalAmount: 400,
          doctorShare: 300,
          platformFee: 100,
          paymentMethod: 'bKash',
          status: 'PAID',
          date: '2026-11-18 10:00',
        ),
        Transaction(
          id: 't-dec',
          customId: 'TXN-1002',
          appointmentId: 'a-dec',
          patientId: 'p-2',
          patientName: 'Nadia Patient',
          doctorId: 'd-1',
          doctorName: 'Dr. Karim',
          totalAmount: 800,
          doctorShare: 600,
          platformFee: 200,
          paymentMethod: 'bKash',
          status: 'PAID',
          date: '2026-12-24 14:20',
        ),
      ],
    );

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: AdminTransactionsTab(state: state)),
      ),
    );

    expect(find.text('Monthly income statement'), findsOneWidget);
    expect(find.textContaining('Nadia Patient'), findsOneWidget);
    expect(find.textContaining('Rahim Patient'), findsOneWidget);

    await tester.ensureVisible(find.text('Nov 2026').first);
    await tester.tap(find.text('Nov 2026').first);
    await tester.pumpAndSettle();

    expect(find.textContaining('Rahim Patient'), findsOneWidget);
    expect(find.textContaining('Nadia Patient'), findsNothing);
  });

  testWidgets('PatientShell uses single-line Visits tab and hides floating mic on CuraAI tab', (
    WidgetTester tester,
  ) async {
    final state = _SyncTestAppState();

    await tester.pumpWidget(
      AppStateProvider(
        notifier: state,
        child: const MaterialApp(home: PatientShell()),
      ),
    );

    expect(find.text('Visits'), findsOneWidget);
    expect(find.text('Appointments'), findsNothing);
    expect(VoiceNavigationBus.instance.floatingMicSuppressed, isFalse);

    await tester.tap(
      find.descendant(
        of: find.byType(NavigationBar),
        matching: find.text('CuraAI'),
      ),
    );
    await tester.pumpAndSettle();
    expect(VoiceNavigationBus.instance.floatingMicSuppressed, isTrue);

    await tester.tap(
      find.descendant(
        of: find.byType(NavigationBar),
        matching: find.text('Home'),
      ),
    );
    await tester.pumpAndSettle();
    expect(VoiceNavigationBus.instance.floatingMicSuppressed, isFalse);
  });
}
