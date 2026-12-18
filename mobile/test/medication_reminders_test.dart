import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/features/doctor/screens/doctor_profile_tab.dart';
import 'package:meetdoc_mobile/features/patient/screens/patient_profile_tab.dart';
import 'package:meetdoc_mobile/models/models.dart';
import 'package:meetdoc_mobile/state/app_state.dart';
import 'package:meetdoc_mobile/utils/medication_schedule_parser.dart';

class _ReminderTestAppState extends AppState {
  bool savedPrefsCalled = false;
  bool testEnabled = true;
  String testMorning = '10:00';
  String testNoon = '14:00';
  String testNight = '20:00';
  List<MedicationReminder> testReminders = [];

  _ReminderTestAppState({required super.nowProvider});

  @override
  String? get authUserId => 'usr-pat-1';

  @override
  bool get medicationRemindersEnabled => testEnabled;

  @override
  String get reminderMorningTime => testMorning;

  @override
  String get reminderNoonTime => testNoon;

  @override
  String get reminderNightTime => testNight;

  @override
  List<MedicationReminder> get medicationReminders => testReminders;

  @override
  PatientProfile get currentPatient => PatientProfile(
    id: 'pat-1',
    userId: 'usr-pat-1',
    name: 'Najmus Patient',
    nameBn: 'নাজমুস',
    phone: '01700000000',
    email: 'pat@example.com',
    age: 26,
    gender: 'male',
    bloodGroup: 'B+',
    address: 'Dhaka',
    emergencyContact: EmergencyContact(
      name: '',
      relationship: '',
      phone: '',
    ),
    allergies: const [],
    chronicConditions: const [],
    joinedDate: '2026-01-01',
    status: 'active',
  );

  @override
  Doctor get currentDoctor => Doctor(
    id: 'doc-1',
    userId: 'usr-doc-1',
    name: 'Dr. Rahim Ahmed',
    nameBn: 'ডা. রহিম',
    degrees: 'MBBS',
    specialty: 'Medicine',
    specialtyBn: 'মেডিসিন',
    experienceYears: 8,
    affiliation: 'DMCH',
    affiliationBn: 'DMCH',
    rating: 4.9,
    reviewCount: 10,
    languages: const ['English'],
    languagesBn: const ['ইংরেজি'],
    consultationFee: 800,
    nextAvailable: 'Today',
    nextAvailableBn: 'আজ',
    isOnline: true,
    gender: 'male',
    isVerified: true,
    status: 'active',
    bmdcRegNumber: 'A-1234',
    email: 'doc@example.com',
    phone: '01800000000',
    about: 'Experienced physician.',
    aboutBn: 'অভিজ্ঞ চিকিৎসক।',
  );

  @override
  Future<ActionResult> updateMedicationReminderPreferences({
    required bool enabled,
    required String morningTime,
    required String noonTime,
    required String nightTime,
  }) async {
    savedPrefsCalled = true;
    testEnabled = enabled;
    testMorning = morningTime;
    testNoon = noonTime;
    testNight = nightTime;
    notifyListeners();
    return const ActionResult(success: true);
  }
}

void main() {
  group('Medication Schedule Parser & Device Alarm Expansion', () {
    test('parses 1+0+1, 1-0-1, 1+1+1, Twice daily and duration', () {
      final p1 = parseMedicationSchedule('1+0+1', '5 days');
      expect(p1.morningDose, isTrue);
      expect(p1.noonDose, isFalse);
      expect(p1.nightDose, isTrue);
      expect(p1.durationDays, 5);

      final p2 = parseMedicationSchedule('1-0-1 (After meals)', '2 weeks');
      expect(p2.morningDose, isTrue);
      expect(p2.noonDose, isFalse);
      expect(p2.nightDose, isTrue);
      expect(p2.durationDays, 14);

      final p3 = parseMedicationSchedule('1+1+1', '3 days');
      expect(p3.morningDose, isTrue);
      expect(p3.noonDose, isTrue);
      expect(p3.nightDose, isTrue);
      expect(p3.durationDays, 3);
    });

    test('expands 1+0+1 doses at default 10:00 & 20:00 and custom times', () {
      final rem = MedicationReminder(
        id: 'rem-1',
        appointmentId: 'apt-1',
        patientId: 'pat-1',
        patientUserId: 'usr-pat-1',
        doctorName: 'Dr. Rahim Ahmed',
        medicineName: 'Napa 500mg',
        dosage: '1 tablet',
        frequency: '1+0+1',
        instructions: 'After meal',
        morningDose: true,
        noonDose: false,
        nightDose: true,
        morningTime: '10:00',
        noonTime: '14:00',
        nightTime: '20:00',
        startDate: '2026-12-17',
        durationDays: 2,
        endDate: '2026-12-18',
        isActive: true,
        createdAt: '2026-12-17T08:00:00Z',
      );

      final nowBeforeMorning = DateTime(2026, 12, 17, 9, 0);
      final alarms = expandUpcomingMedicationAlarms(
        reminders: [rem],
        enabled: true,
        morningTime: '10:00',
        noonTime: '14:00',
        nightTime: '20:00',
        nowLocal: nowBeforeMorning,
      );
      expect(alarms.length, 4); // 2 days x (morning + night)
      expect(
        DateTime.fromMillisecondsSinceEpoch(alarms[0].triggerAtMillis),
        DateTime(2026, 12, 17, 10, 0),
      );
      expect(
        DateTime.fromMillisecondsSinceEpoch(alarms[1].triggerAtMillis),
        DateTime(2026, 12, 17, 20, 0),
      );
      expect(alarms[0].title, contains('Morning Pill Reminder: Napa 500mg'));

      // Custom profile times override defaults
      final customAlarms = expandUpcomingMedicationAlarms(
        reminders: [rem],
        enabled: true,
        morningTime: '08:30',
        noonTime: '14:00',
        nightTime: '22:15',
        nowLocal: DateTime(2026, 12, 17, 9, 0), // 08:30 today passed -> 3 left
      );
      expect(customAlarms.length, 3);
      expect(
        DateTime.fromMillisecondsSinceEpoch(customAlarms[0].triggerAtMillis),
        DateTime(2026, 12, 17, 22, 15),
      );

      // Disabled produces empty list
      expect(
        expandUpcomingMedicationAlarms(
          reminders: [rem],
          enabled: false,
          morningTime: '10:00',
          noonTime: '14:00',
          nightTime: '20:00',
          nowLocal: nowBeforeMorning,
        ),
        isEmpty,
      );
    });
  });

  group('Profile Settings Reminder Card (Patient & Doctor)', () {
    testWidgets(
      'PatientProfileTab & DoctorProfileTab show default 10:00/14:00/20:00 and save to AppState',
      (WidgetTester tester) async {
        final state = _ReminderTestAppState(
          nowProvider: () => DateTime.utc(2026, 12, 17, 12, 0),
        );

        await tester.pumpWidget(
          MaterialApp(home: Scaffold(body: PatientProfileTab(state: state))),
        );

        expect(find.text('Medication Pill Reminder Times'), findsOneWidget);
        expect(find.text('10:00 AM'), findsOneWidget);
        expect(find.text('2:00 PM'), findsOneWidget);
        expect(find.text('8:00 PM'), findsOneWidget);

        await tester.ensureVisible(find.text('Save Times'));
        await tester.tap(find.text('Save Times'));
        await tester.pumpAndSettle();
        expect(state.savedPrefsCalled, isTrue);

        await tester.pumpWidget(
          MaterialApp(home: Scaffold(body: DoctorProfileTab(state: state))),
        );
        expect(find.text('Medication Pill Reminder Times'), findsOneWidget);
      },
    );
  });
}
