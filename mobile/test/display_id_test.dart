import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/features/admin/screens/admin_appointments_tab.dart';
import 'package:meetdoc_mobile/features/admin/screens/admin_transactions_tab.dart';
import 'package:meetdoc_mobile/models/models.dart';
import 'package:meetdoc_mobile/state/app_state.dart';
import 'package:meetdoc_mobile/utils/display_id.dart';

class _DisplayIdTestState extends AppState {
  _DisplayIdTestState({
    required this.testAppointments,
    required this.testTransactions,
  });

  final List<Appointment> testAppointments;
  final List<Transaction> testTransactions;

  @override
  List<Appointment> get appointments => testAppointments;

  @override
  List<Transaction> get transactions => testTransactions;
}

void main() {
  const aptUuid = '10dae0fd-b65d-4507-aedd-e3c6ea351d7e';
  const txnUuid = 'a427aa4a-6859-4e85-adfd-4e6f48c60551';
  const patUuid = '30dae0fd-b65d-4507-aedd-e3c6ea351d7e';
  const docUuid = '20dae0fd-b65d-4507-aedd-e3c6ea351d7e';

  test('formatDisplayId prefers customId and hides raw UUIDs', () {
    expect(isUuidString(aptUuid), isTrue);
    expect(formatDisplayId('APT-8401', rawId: aptUuid), 'APT-8401');
    expect(formatDisplayId(null, rawId: aptUuid), 'ID Pending');
    expect(formatDisplayId(null, rawId: 'APT-RES'), 'APT-RES');
  });

  testWidgets('Admin screens render real Supabase customId instead of raw UUIDs', (tester) async {
    final state = _DisplayIdTestState(
      testAppointments: [
        Appointment(
          id: aptUuid,
          customId: 'APT-8401',
          patientId: patUuid,
          patientName: 'Anisur Rahman',
          patientNameBn: 'আনিসুর রহমান',
          patientPhone: '01711111111',
          doctorId: docUuid,
          doctorName: 'Dr. Rafiqul Islam',
          doctorNameBn: 'ডা. রফিকুল ইসলাম',
          doctorSpecialty: 'General Medicine',
          doctorSpecialtyBn: 'সাধারণ চিকিৎসা (জেনারেল মেডিসিন)',
          date: '2026-12-11',
          time: '10:00',
          consultationFee: 800,
          doctorShare: 600,
          platformFee: 200,
          status: 'UPCOMING',
          paymentStatus: 'PAID',
          reasonForVisit: 'Checkup',
          createdAt: '2026-12-10 10:00',
          meetingRoomId: 'meetdoc-apt-8401',
        ),
      ],
      testTransactions: [
        Transaction(
          id: txnUuid,
          customId: 'TXN-901',
          appointmentId: aptUuid,
          appointmentCustomId: 'APT-8401',
          patientId: patUuid,
          patientName: 'Anisur Rahman',
          doctorId: docUuid,
          doctorName: 'Dr. Rafiqul Islam',
          totalAmount: 800,
          doctorShare: 600,
          platformFee: 200,
          paymentMethod: 'bKash',
          status: 'PAID',
          date: '2026-12-10 10:00',
        ),
      ],
    );

    await tester.pumpWidget(
      MaterialApp(
        home: DefaultTabController(
          length: 2,
          child: Scaffold(
            body: TabBarView(
              children: [
                AdminAppointmentsTab(state: state),
                AdminTransactionsTab(state: state),
              ],
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('APT-8401'), findsOneWidget);
    expect(find.text(aptUuid), findsNothing);

    await tester.tap(find.text('APT-8401'));
    // Switch to transactions tab via controller
    final controller = DefaultTabController.of(
      tester.element(find.byType(TabBarView)),
    );
    controller.animateTo(1);
    await tester.pumpAndSettle();

    expect(find.text('TXN-901'), findsOneWidget);
    expect(find.text(txnUuid), findsNothing);
  });
}
