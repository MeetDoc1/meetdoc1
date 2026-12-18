import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/models/models.dart';
import 'package:meetdoc_mobile/shared/widgets/medicine_reminder_card.dart';
import 'package:meetdoc_mobile/state/app_state.dart';
import 'package:meetdoc_mobile/utils/medicine_reminders.dart';

Appointment _makeRxAppointment({
  String id = 'apt-rx-1',
  String date = '2026-12-15',
  List<PrescriptionItem>? medicines,
}) {
  return Appointment(
    id: id,
    customId: 'APT-9601',
    patientId: 'pat-1',
    patientName: 'Najmus Patient',
    patientNameBn: 'নাজমুস',
    patientPhone: '01700000000',
    doctorId: 'doc-1',
    doctorName: 'Dr. Rahim Ahmed',
    doctorNameBn: 'ডা. রহিম',
    doctorSpecialty: 'General Medicine',
    doctorSpecialtyBn: 'সাধারণ চিকিৎসা',
    date: date,
    time: '10:00',
    consultationFee: 800,
    doctorShare: 720,
    platformFee: 80,
    status: 'COMPLETED',
    paymentStatus: 'PAID',
    meetingRoomId: 'meetdoc-9601',
    reasonForVisit: 'Fever',
    createdAt: '2026-12-15T10:00:00Z',
    prescription: DigitalPrescription(
      diagnosis: 'Viral Fever',
      advice: 'Rest well',
      medicines:
          medicines ??
          [
            PrescriptionItem(
              name: 'Napa 500mg',
              dosage: '1 tablet',
              frequency: '1+0+1',
              duration: '5 days',
              instructions: 'After meal',
            ),
            PrescriptionItem(
              name: 'Azithromycin 500mg',
              dosage: '1 tablet',
              frequency: '0+0+1',
              duration: '3 days',
              instructions: 'At night',
            ),
          ],
    ),
  );
}

void main() {
  test('parses 1+0+1, 1-1-1, Bengali numerals, and English frequency strings', () {
    expect(parseMedicineDoseSlots('1+0+1'), [DoseSlot.morning, DoseSlot.night]);
    expect(parseMedicineDoseSlots('1-1-1 (After meal)'), [
      DoseSlot.morning,
      DoseSlot.noon,
      DoseSlot.night,
    ]);
    expect(parseMedicineDoseSlots('0+1+0'), [DoseSlot.noon]);
    expect(parseMedicineDoseSlots('0+0+1'), [DoseSlot.night]);
    expect(parseMedicineDoseSlots('১+০+১'), [DoseSlot.morning, DoseSlot.night]);
    expect(parseMedicineDoseSlots('Twice daily'), [
      DoseSlot.morning,
      DoseSlot.night,
    ]);
    expect(parseMedicineDoseSlots('Once daily at night'), [DoseSlot.night]);
    expect(parseMedicineDurationDays('2 weeks'), 14);
    expect(formatTime12h('09:00'), '9:00 AM');
    expect(formatTime12h('14:00'), '2:00 PM');
    expect(formatTime12h('22:00'), '10:00 PM');
  });

  test('triggers morning & night alerts for Napa 1+0+1 at custom patient times and skips noon', () {
    const settings = MedicineReminderSettings(
      enabled: true,
      morningTime: '09:00',
      noonTime: '14:00',
      nightTime: '22:00',
    );
    final apt = _makeRxAppointment();
    final triggered = <String>{};

    final beforeMorning = findDueMedicineReminders(
      appointments: [apt],
      settings: settings,
      recipientId: 'user-1',
      triggeredKeys: triggered,
      now: DateTime(2026, 12, 16, 8, 45),
    );
    expect(beforeMorning.notifications, isEmpty);

    final morning = findDueMedicineReminders(
      appointments: [apt],
      settings: settings,
      recipientId: 'user-1',
      triggeredKeys: triggered,
      now: DateTime(2026, 12, 16, 9, 10),
    );
    expect(morning.notifications, hasLength(1));
    expect(morning.notifications.first.title, contains('Napa 500mg (Morning)'));
    triggered.addAll(morning.newlyTriggeredKeys);

    final noon = findDueMedicineReminders(
      appointments: [apt],
      settings: settings,
      recipientId: 'user-1',
      triggeredKeys: triggered,
      now: DateTime(2026, 12, 16, 14, 15),
    );
    expect(noon.notifications, isEmpty);

    final night = findDueMedicineReminders(
      appointments: [apt],
      settings: settings,
      recipientId: 'user-1',
      triggeredKeys: triggered,
      now: DateTime(2026, 12, 16, 22, 5),
    );
    expect(night.notifications, hasLength(2));
    expect(
      night.notifications.map((n) => n.title).toList(),
      [
        'Medicine Reminder: Napa 500mg (Night)',
        'Medicine Reminder: Azithromycin 500mg (Night)',
      ],
    );
  });

  testWidgets('MedicineReminderCard renders Morning, Noon, Night times and today plan', (
    tester,
  ) async {
    final state = AppState(nowProvider: () => DateTime(2026, 12, 15, 10, 0));
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: MedicineReminderCard(state: state)),
      ),
    );

    expect(find.text('Medicine Dose Reminders'), findsOneWidget);
    expect(find.text('9:00 AM'), findsOneWidget);
    expect(find.text('2:00 PM'), findsOneWidget);
    expect(find.text('10:00 PM'), findsOneWidget);
  });
}
