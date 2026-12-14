import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/core/supabase/supabase_config.dart';
import 'package:meetdoc_mobile/features/doctor/screens/doctor_appointments_tab.dart';
import 'package:meetdoc_mobile/features/doctor/screens/doctor_calendar_tab.dart';
import 'package:meetdoc_mobile/features/doctor/screens/doctor_consultation_screen.dart';
import 'package:meetdoc_mobile/features/doctor/screens/doctor_dashboard_tab.dart';
import 'package:meetdoc_mobile/features/patient/screens/patient_appointments_tab.dart';
import 'package:meetdoc_mobile/features/patient/screens/patient_home_tab.dart';
import 'package:meetdoc_mobile/models/models.dart';
import 'package:meetdoc_mobile/shared/widgets/consultation_room_view.dart';
import 'package:meetdoc_mobile/state/app_state.dart';
import 'package:meetdoc_mobile/utils/appointment_filters.dart';

class _EligibilityTestAppState extends AppState {
  List<Appointment> testAppointments;
  final List<String> statusTransitions = [];
  bool failStatusUpdate;

  _EligibilityTestAppState({
    required super.nowProvider,
    this.testAppointments = const [],
    this.failStatusUpdate = false,
  });

  @override
  List<Appointment> get appointments => testAppointments;

  @override
  PatientProfile get currentPatient => PatientProfile(
    id: 'pat-1',
    name: 'Test Patient',
    nameBn: 'টেস্ট রোগী',
    phone: '01700000000',
    email: 'patient@example.com',
    age: 30,
    gender: 'Male',
    bloodGroup: 'O+',
    address: 'Dhaka',
    emergencyContact: EmergencyContact(
      name: 'Contact',
      relationship: 'Sibling',
      phone: '01711111111',
    ),
    allergies: const [],
    chronicConditions: const [],
    joinedDate: '2026-01-01',
    status: 'active',
  );

  @override
  Doctor get currentDoctor => Doctor(
    id: 'doc-1',
    name: 'Dr. Test Doctor',
    nameBn: 'ডা. টেস্ট ডাক্তার',
    degrees: 'MBBS, FCPS',
    specialty: 'Medicine',
    specialtyBn: 'মেডিসিন',
    experienceYears: 8,
    affiliation: 'Dhaka Medical',
    affiliationBn: 'ঢাকা মেডিকেল',
    rating: 4.9,
    reviewCount: 12,
    languages: const ['English'],
    languagesBn: const ['ইংরেজি'],
    consultationFee: 800,
    nextAvailable: 'Today 10:00 AM',
    nextAvailableBn: 'আজ সকাল ১০:০০',
    isOnline: true,
    gender: 'Male',
    isVerified: true,
    status: 'active',
    bmdcRegNumber: 'A-12345',
    email: 'doc@example.com',
    phone: '01800000000',
    about: 'Experienced physician.',
    aboutBn: 'অভিজ্ঞ চিকিৎসক।',
  );

  @override
  Future<ActionResult> updateAppointmentStatus(
    String appointmentId,
    String status,
  ) async {
    statusTransitions.add('$appointmentId:$status');
    if (failStatusUpdate) {
      return const ActionResult(success: false, error: 'Simulated RPC failure');
    }
    for (final a in testAppointments) {
      if (a.id == appointmentId) {
        a.status = status;
      }
    }
    return const ActionResult(success: true);
  }
}

Appointment _apt(
  String id,
  String status, {
  String date = '2026-12-10',
  String time = '10:00',
}) {
  return Appointment(
    id: id,
    patientId: 'pat-1',
    patientName: 'Test Patient',
    patientNameBn: 'টেস্ট রোগী',
    patientPhone: '01700000000',
    doctorId: 'doc-1',
    doctorName: 'Dr. Test Doctor',
    doctorNameBn: 'ডা. টেস্ট ডাক্তার',
    doctorSpecialty: 'Medicine',
    doctorSpecialtyBn: 'মেডিসিন',
    date: date,
    time: time,
    consultationFee: 800,
    doctorShare: 600,
    platformFee: 200,
    status: status,
    paymentStatus: 'PAID',
    reasonForVisit: 'Fever checkup',
    notes: 'Historical clinical summary note.',
    createdAt: '2026-12-03',
    meetingRoomId: 'meetdoc-$id',
  );
}

void main() {
  // Scheduled slot: 2026-12-10 10:00 Asia/Dhaka (UTC+6)
  final slotStartUtc = DateTime.utc(2026, 12, 10, 10, 0);

  group('P0-4: Canonical timing boundaries (Patient & Doctor)', () {
    final cases =
        <
          ({
            String label,
            Duration offset,
            bool patientUpcoming,
            bool patientInProgress,
            bool doctor,
          })
        >[
          (
            label: '-15 minutes',
            offset: const Duration(minutes: -15),
            patientUpcoming: false,
            patientInProgress: false,
            doctor: false,
          ),
          (
            label: '-10 minutes',
            offset: const Duration(minutes: -10),
            patientUpcoming: true,
            patientInProgress: true,
            doctor: true,
          ),
          (
            label: '-5 minutes',
            offset: const Duration(minutes: -5),
            patientUpcoming: true,
            patientInProgress: true,
            doctor: true,
          ),
          (
            label: 'Start (0m)',
            offset: Duration.zero,
            patientUpcoming: true,
            patientInProgress: true,
            doctor: true,
          ),
          (
            label: '+10 minutes',
            offset: const Duration(minutes: 10),
            patientUpcoming: true,
            patientInProgress: true,
            doctor: true,
          ),
          (
            label: '+11 minutes',
            offset: const Duration(minutes: 11),
            patientUpcoming: false,
            patientInProgress: true,
            doctor: true,
          ),
          (
            label: '+20 minutes',
            offset: const Duration(minutes: 20),
            patientUpcoming: false,
            patientInProgress: true,
            doctor: true,
          ),
          (
            label: '+21 minutes',
            offset: const Duration(minutes: 21),
            patientUpcoming: false,
            patientInProgress: false,
            doctor: false,
          ),
        ];

    for (final c in cases) {
      test('boundary ${c.label}', () {
        final now = slotStartUtc.add(c.offset);
        final upcoming = _apt('APT-UP', 'UPCOMING');
        final rescheduled = _apt('APT-RES', 'RESCHEDULED');
        final inProgress = _apt('APT-INP', 'IN_PROGRESS');

        expect(
          canPatientJoinCallAt(upcoming, now),
          c.patientUpcoming,
          reason: 'Patient UPCOMING at ${c.label}',
        );
        expect(
          canPatientJoinCallAt(rescheduled, now),
          c.patientUpcoming,
          reason: 'Patient RESCHEDULED at ${c.label}',
        );
        expect(
          canPatientJoinCallAt(inProgress, now),
          c.patientInProgress,
          reason: 'Patient IN_PROGRESS at ${c.label}',
        );
        expect(
          canDoctorJoinCallAt(upcoming, now),
          c.doctor,
          reason: 'Doctor UPCOMING at ${c.label}',
        );
        expect(
          canDoctorJoinCallAt(rescheduled, now),
          c.doctor,
          reason: 'Doctor RESCHEDULED at ${c.label}',
        );
        expect(
          canDoctorJoinCallAt(inProgress, now),
          c.doctor,
          reason: 'Doctor IN_PROGRESS at ${c.label}',
        );
      });
    }

    test('exact second precision at -10m, +10m, and +20m cutoffs', () {
      final upcoming = _apt('APT-UP', 'UPCOMING');
      final inProgress = _apt('APT-INP', 'IN_PROGRESS');

      expect(
        canPatientJoinCallAt(
          upcoming,
          slotStartUtc.subtract(const Duration(minutes: 10, seconds: 1)),
        ),
        isFalse,
      );
      expect(
        canDoctorJoinCallAt(
          upcoming,
          slotStartUtc.subtract(const Duration(minutes: 10, seconds: 1)),
        ),
        isFalse,
      );
      expect(
        canPatientJoinCallAt(
          upcoming,
          slotStartUtc.add(const Duration(minutes: 10, seconds: 1)),
        ),
        isFalse,
      );
      expect(
        canPatientJoinCallAt(
          inProgress,
          slotStartUtc.add(const Duration(minutes: 10, seconds: 1)),
        ),
        isTrue,
      );
      expect(
        canPatientJoinCallAt(
          inProgress,
          slotStartUtc.add(const Duration(minutes: 20, seconds: 1)),
        ),
        isFalse,
      );
      expect(
        canDoctorJoinCallAt(
          inProgress,
          slotStartUtc.add(const Duration(minutes: 20, seconds: 1)),
        ),
        isFalse,
      );
    });

    test('rejects COMPLETED, CANCELLED, and NO_SHOW even at slot start', () {
      for (final status in ['COMPLETED', 'CANCELLED', 'NO_SHOW']) {
        final apt = _apt('APT-$status', status);
        expect(canPatientJoinCallAt(apt, slotStartUtc), isFalse);
        expect(canDoctorJoinCallAt(apt, slotStartUtc), isFalse);
      }
    });

    test('UTC+6 timezone consistency via SupabaseConfig.toClinicWallClock', () {
      // 03:50 UTC == 09:50 Asia/Dhaka (exact -10m before 10:00 Dhaka slot)
      final utcInstant = DateTime.utc(2026, 12, 10, 3, 50);
      final dhakaWallClock = SupabaseConfig.toClinicWallClock(utcInstant);
      final apt = _apt('APT-TZ', 'UPCOMING');

      expect(canPatientJoinCallAt(apt, dhakaWallClock), isTrue);
      expect(canDoctorJoinCallAt(apt, dhakaWallClock), isTrue);

      // 03:49:59 UTC == 09:49:59 Asia/Dhaka (-10m01s -> rejected)
      final oneSecEarly = SupabaseConfig.toClinicWallClock(
        DateTime.utc(2026, 12, 10, 3, 49, 59),
      );
      expect(canPatientJoinCallAt(apt, oneSecEarly), isFalse);
      expect(canDoctorJoinCallAt(apt, oneSecEarly), isFalse);
    });
  });

  group('P0-4: Doctor status transition & RPC failure handling', () {
    test(
      'startConsultation transitions UPCOMING and RESCHEDULED to IN_PROGRESS',
      () async {
        final upcoming = _apt('APT-UP', 'UPCOMING');
        final rescheduled = _apt('APT-RES', 'RESCHEDULED');
        final state = _EligibilityTestAppState(
          nowProvider: () => slotStartUtc,
          testAppointments: [upcoming, rescheduled],
        );

        final r1 = await state.startConsultation(upcoming);
        expect(r1.success, isTrue);
        expect(upcoming.status, 'IN_PROGRESS');

        final r2 = await state.startConsultation(rescheduled);
        expect(r2.success, isTrue);
        expect(rescheduled.status, 'IN_PROGRESS');
        expect(state.statusTransitions, [
          'APT-UP:IN_PROGRESS',
          'APT-RES:IN_PROGRESS',
        ]);
      },
    );

    test(
      'startConsultation preserves existing IN_PROGRESS without RPC',
      () async {
        final inProgress = _apt('APT-INP', 'IN_PROGRESS');
        final state = _EligibilityTestAppState(
          nowProvider: () => slotStartUtc.add(const Duration(minutes: 12)),
          testAppointments: [inProgress],
        );

        final res = await state.startConsultation(inProgress);
        expect(res.success, isTrue);
        expect(inProgress.status, 'IN_PROGRESS');
        expect(state.statusTransitions, isEmpty);
      },
    );

    test(
      'startConsultation rejects terminal statuses and RPC failure',
      () async {
        final completed = _apt(
          'APT-CMP',
          'COMPLETED',
          date: SupabaseConfig.clinicDateIso(),
        );
        final upcoming = _apt('APT-FAIL', 'UPCOMING');
        final state = _EligibilityTestAppState(
          nowProvider: () => slotStartUtc,
          testAppointments: [completed, upcoming],
          failStatusUpdate: true,
        );

        final rTerm = await state.startConsultation(completed);
        expect(rTerm.success, isFalse);

        final rFail = await state.startConsultation(upcoming);
        expect(rFail.success, isFalse);
        expect(upcoming.status, 'UPCOMING');
      },
    );
  });

  group('P0-4: UI button eligibility & historical separation', () {
    testWidgets(
      'PatientHomeTab & PatientAppointmentsTab reflect IN_PROGRESS at +15m',
      (WidgetTester tester) async {
        final state = _EligibilityTestAppState(
          nowProvider: () => slotStartUtc.add(const Duration(minutes: 15)),
          testAppointments: [_apt('APT-INP', 'IN_PROGRESS')],
        );

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: PatientHomeTab(state: state, onTabChange: (_) {}),
            ),
          ),
        );
        final homeBtn = tester.widget<FilledButton>(find.byType(FilledButton));
        expect(homeBtn.onPressed, isNotNull);

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(body: PatientAppointmentsTab(state: state)),
          ),
        );
        final listBtn = tester.widget<FilledButton>(find.byType(FilledButton));
        expect(listBtn.onPressed, isNotNull);
      },
    );

    testWidgets(
      'Patient UPCOMING button is disabled & labeled Window Closed at +15m',
      (WidgetTester tester) async {
        final state = _EligibilityTestAppState(
          nowProvider: () => slotStartUtc.add(const Duration(minutes: 15)),
          testAppointments: [_apt('APT-UP', 'UPCOMING')],
        );

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(body: PatientAppointmentsTab(state: state)),
          ),
        );
        expect(find.text('Window Closed'), findsOneWidget);
        final btn = tester.widget<FilledButton>(find.byType(FilledButton));
        expect(btn.onPressed, isNull);
      },
    );

    testWidgets('DoctorDashboardTab disables button outside slot window', (
      WidgetTester tester,
    ) async {
      final state = _EligibilityTestAppState(
        nowProvider: () => slotStartUtc.subtract(const Duration(minutes: 15)),
        testAppointments: [_apt('APT-UP', 'UPCOMING')],
      );

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: DoctorDashboardTab(state: state, onTabChange: (_) {}),
          ),
        ),
      );
      final btn = tester.widget<FilledButton>(find.byType(FilledButton));
      expect(btn.onPressed, isNull);
      expect(find.text('Available 10m Prior to Slot'), findsOneWidget);
    });

    testWidgets('DoctorAppointmentsTab aborts navigation when RPC fails', (
      WidgetTester tester,
    ) async {
      final state = _EligibilityTestAppState(
        nowProvider: () => slotStartUtc,
        testAppointments: [_apt('APT-UP', 'UPCOMING')],
        failStatusUpdate: true,
      );

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(body: DoctorAppointmentsTab(state: state)),
        ),
      );

      await tester.tap(find.byIcon(Icons.video_call_rounded));
      await tester.pumpAndSettle();

      expect(find.byType(DoctorConsultationScreen), findsNothing);
      expect(find.text('Simulated RPC failure'), findsOneWidget);
    });

    testWidgets(
      'DoctorCalendarTab opens read-only summary for COMPLETED without live room',
      (WidgetTester tester) async {
        final completed = _apt(
          'APT-CMP',
          'COMPLETED',
          date: SupabaseConfig.clinicDateIso(),
        );
        final state = _EligibilityTestAppState(
          nowProvider: () => slotStartUtc,
          testAppointments: [completed],
        );

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(body: DoctorCalendarTab(state: state)),
          ),
        );

        await tester.tap(find.text('Agenda'));
        await tester.pumpAndSettle();

        await tester.tap(find.byIcon(Icons.description_outlined));
        await tester.pumpAndSettle();

        expect(find.byType(DoctorConsultationScreen), findsNothing);
        expect(find.text('Consultation Summary'), findsOneWidget);
        expect(find.text('Historical clinical summary note.'), findsOneWidget);
      },
    );

    test(
      'startConsultation bypasses timing window when forceImmediate is true',
      () async {
        final apt = _apt('APT-EARLY', 'UPCOMING');
        final state = _EligibilityTestAppState(
          nowProvider: () => slotStartUtc.subtract(const Duration(hours: 2)),
          testAppointments: [apt],
        );

        final denied = await state.startConsultation(apt);
        expect(denied.success, isFalse);
        expect(apt.status, 'UPCOMING');
        expect(state.statusTransitions, isEmpty);

        final immediate = await state.startConsultation(
          apt,
          forceImmediate: true,
        );
        expect(immediate.success, isTrue);
        expect(apt.status, 'IN_PROGRESS');
        expect(state.statusTransitions, ['APT-EARLY:IN_PROGRESS']);
      },
    );

    testWidgets(
      'DoctorDashboardTab Consult Now opens DoctorConsultationScreen outside slot window',
      (WidgetTester tester) async {
        final apt = _apt('APT-EMG-DASH', 'UPCOMING');
        final state = _EligibilityTestAppState(
          nowProvider: () => slotStartUtc.subtract(const Duration(hours: 2)),
          testAppointments: [apt],
        );

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: DoctorDashboardTab(state: state, onTabChange: (_) {}),
            ),
          ),
        );

        final consultNowBtn = find.widgetWithText(OutlinedButton, 'Consult Now');
        expect(consultNowBtn, findsOneWidget);
        await tester.ensureVisible(consultNowBtn);
        await tester.tap(consultNowBtn);
        await tester.pumpAndSettle();

        expect(apt.status, 'IN_PROGRESS');
        expect(state.statusTransitions, ['APT-EMG-DASH:IN_PROGRESS']);
        expect(find.byType(DoctorConsultationScreen), findsOneWidget);
      },
    );

    testWidgets(
      'DoctorAppointmentsTab Consult Now starts consultation immediately outside slot window',
      (WidgetTester tester) async {
        final apt = _apt('APT-EMG-APT', 'UPCOMING');
        final state = _EligibilityTestAppState(
          nowProvider: () => slotStartUtc.subtract(const Duration(hours: 2)),
          testAppointments: [apt],
        );

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(body: DoctorAppointmentsTab(state: state)),
          ),
        );

        final consultNowBtn = find.widgetWithText(OutlinedButton, 'Consult Now');
        expect(consultNowBtn, findsOneWidget);
        await tester.ensureVisible(consultNowBtn);
        await tester.tap(consultNowBtn);
        await tester.pumpAndSettle();

        expect(apt.status, 'IN_PROGRESS');
        expect(state.statusTransitions, ['APT-EMG-APT:IN_PROGRESS']);
        expect(find.byType(DoctorConsultationScreen), findsOneWidget);
      },
    );

    test('Jitsi room normalization matches web without double prefix', () {
      expect(normalizeJitsiRoomName('meetdoc-apt-9101'), 'meetdoc-apt-9101');
      expect(normalizeJitsiRoomName('room-hd-99'), 'meetdoc-room-hd-99');
      expect(
        buildJitsiMeetingUri(
          'meetdoc-apt-9101',
          displayName: 'Anisur Rahman',
          serverUrl: 'https://meet.ffmuc.net',
        ).toString(),
        contains('https://meet.ffmuc.net/meetdoc-apt-9101'),
      );
    });

    testWidgets(
      'PatientHomeTab & PatientAppointmentsTab allow joining paid IN_PROGRESS outside slot window',
      (WidgetTester tester) async {
        final state = _EligibilityTestAppState(
          nowProvider: () => slotStartUtc.subtract(const Duration(hours: 5)),
          testAppointments: [_apt('APT-LIVE-NOW', 'IN_PROGRESS')],
        );

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: PatientHomeTab(state: state, onTabChange: (_) {}),
            ),
          ),
        );
        final homeBtn = tester.widget<FilledButton>(find.byType(FilledButton));
        expect(homeBtn.onPressed, isNotNull);

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(body: PatientAppointmentsTab(state: state)),
          ),
        );
        final listBtn = tester.widget<FilledButton>(find.byType(FilledButton));
        expect(listBtn.onPressed, isNotNull);
      },
    );
  });
}
