import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/features/admin/screens/admin_appointments_tab.dart';
import 'package:meetdoc_mobile/features/admin/screens/admin_call_records_screen.dart';
import 'package:meetdoc_mobile/features/doctor/screens/doctor_appointments_tab.dart';
import 'package:meetdoc_mobile/features/doctor/screens/doctor_dashboard_tab.dart';
import 'package:meetdoc_mobile/features/patient/screens/patient_appointments_tab.dart';
import 'package:meetdoc_mobile/features/patient/screens/patient_home_tab.dart';
import 'package:meetdoc_mobile/models/models.dart';
import 'package:meetdoc_mobile/shared/widgets/booking_payment_sheet.dart';
import 'package:meetdoc_mobile/state/app_state.dart';
import 'package:meetdoc_mobile/utils/appointment_filters.dart';

class _TestAppState extends AppState {
  String? lastSubmittedPaymentMethod;
  List<Appointment> testAppointments;
  List<CallScreenshotRecord> testCallScreenshots;

  _TestAppState({
    this.testAppointments = const [],
    this.testCallScreenshots = const [],
  });

  @override
  List<Appointment> get appointments => testAppointments;

  @override
  List<CallScreenshotRecord> get callScreenshots => testCallScreenshots;

  @override
  Future<int> purgeExpiredCallScreenshots() async => 0;

  @override
  Future<void> refreshAllData() async {}

  @override
  Future<String?> createCallScreenshotSignedUrl(String storagePath) async => null;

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
  Doctor get currentDoctor => _sampleDoctor();

  @override
  bool canJoinCall(Appointment apt) => true;

  @override
  Future<ActionResult> bookAppointment({
    required Doctor doctor,
    required String date,
    required String time,
    required String paymentMethod,
    required String reasonForVisit,
    List<String> symptoms = const [],
  }) async {
    lastSubmittedPaymentMethod = paymentMethod;
    return const ActionResult(success: true, message: 'Booked');
  }
}

Doctor _sampleDoctor() => Doctor(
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
  languages: const ['English', 'Bengali'],
  languagesBn: const ['ইংরেজি', 'বাংলা'],
  consultationFee: 800,
  nextAvailable: 'Tomorrow 10:00 AM',
  nextAvailableBn: 'আগামীকাল সকাল ১০:০০',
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

Appointment _makeAppointment(
  String id,
  String status, {
  String patientId = 'pat-1',
  String doctorId = 'doc-1',
  String date = '2099-12-10',
  String time = '10:00',
}) {
  return Appointment(
    id: id,
    patientId: patientId,
    patientName: 'Patient $id',
    patientNameBn: 'রোগী $id',
    patientPhone: '01700000001',
    doctorId: doctorId,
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
    paymentStatus: 'PENDING',
    reasonForVisit: 'Checkup ($status)',
    createdAt: '2026-12-03',
    meetingRoomId: 'meetdoc-$id',
  );
}

void main() {
  group('P0-5: BookingPaymentSheet payment method mapping', () {
    testWidgets(
      'selecting Card submits Visa/Mastercard while keeping Card label',
      (WidgetTester tester) async {
        final state = _TestAppState();

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: SingleChildScrollView(
                child: BookingPaymentSheet(
                  doctor: _sampleDoctor(),
                  date: '2026-12-10',
                  time: '10:00',
                  state: state,
                  onSuccess: () {},
                ),
              ),
            ),
          ),
        );

        expect(find.text('Card'), findsOneWidget);
        await tester.tap(find.text('Card'));
        await tester.pumpAndSettle();

        await tester.tap(find.byType(FilledButton));
        await tester.pumpAndSettle();

        expect(state.lastSubmittedPaymentMethod, 'Visa/Mastercard');
      },
    );
  });

  group('P0-6: Appointment status filtering helpers', () {
    final sampleAppointments = [
      _makeAppointment('APT-UP', 'UPCOMING'),
      _makeAppointment('APT-RES', 'RESCHEDULED'),
      _makeAppointment('APT-INP', 'IN_PROGRESS'),
      _makeAppointment('APT-CMP', 'COMPLETED'),
      _makeAppointment('APT-CAN', 'CANCELLED'),
      _makeAppointment('APT-NOS', 'NO_SHOW'),
      _makeAppointment(
        'APT-OTH',
        'UPCOMING',
        patientId: 'pat-other',
        doctorId: 'doc-other',
      ),
    ];

    test(
      'patient upcoming filter includes UPCOMING, RESCHEDULED, IN_PROGRESS',
      () {
        final upcoming = filterPatientUpcomingAppointments(
          sampleAppointments,
          'pat-1',
        );
        expect(upcoming.map((a) => a.id).toList(), [
          'APT-UP',
          'APT-RES',
          'APT-INP',
        ]);
      },
    );

    test('doctor filters include RESCHEDULED, IN_PROGRESS, and NO_SHOW', () {
      final docUpcoming = filterDoctorUpcomingAppointments(
        sampleAppointments,
        'doc-1',
      );
      expect(docUpcoming.map((a) => a.id).toList(), [
        'APT-UP',
        'APT-RES',
        'APT-INP',
      ]);

      expect(
        filterDoctorAppointments(
          sampleAppointments,
          'doc-1',
          statusFilter: 'RESCHEDULED',
        ).map((a) => a.id),
        ['APT-RES'],
      );
      expect(
        filterDoctorAppointments(
          sampleAppointments,
          'doc-1',
          statusFilter: 'IN_PROGRESS',
        ).map((a) => a.id),
        ['APT-INP'],
      );
      expect(
        filterDoctorAppointments(
          sampleAppointments,
          'doc-1',
          statusFilter: 'NO_SHOW',
        ).map((a) => a.id),
        ['APT-NOS'],
      );
    });

    test('admin filter supports RESCHEDULED and IN_PROGRESS', () {
      expect(
        filterAdminAppointments(
          sampleAppointments,
          statusFilter: 'RESCHEDULED',
        ).map((a) => a.id),
        ['APT-RES'],
      );
      expect(
        filterAdminAppointments(
          sampleAppointments,
          statusFilter: 'IN_PROGRESS',
        ).map((a) => a.id),
        ['APT-INP'],
      );
    });
  });

  group('P0-6: Role UI screens expose RESCHEDULED and IN_PROGRESS', () {
    final appointments = [
      _makeAppointment('APT-RES', 'RESCHEDULED'),
      _makeAppointment('APT-INP', 'IN_PROGRESS'),
      _makeAppointment('APT-NOS', 'NO_SHOW'),
    ];

    testWidgets(
      'PatientHomeTab & PatientAppointmentsTab include RESCHEDULED and IN_PROGRESS',
      (WidgetTester tester) async {
        final state = _TestAppState(testAppointments: appointments);

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: PatientHomeTab(state: state, onTabChange: (_) {}),
            ),
          ),
        );
        expect(find.text('Dr. Test Doctor'), findsOneWidget);
        expect(find.text('Rescheduled'), findsOneWidget);

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(body: PatientAppointmentsTab(state: state)),
          ),
        );
        expect(find.text('Upcoming (2)'), findsOneWidget);
        expect(find.text('Dr. Test Doctor'), findsNWidgets(2));
        expect(find.text('Rescheduled'), findsOneWidget);
        expect(find.text('In Progress'), findsOneWidget);
        expect(find.text('APT-RES'), findsOneWidget);
        expect(find.text('APT-INP'), findsOneWidget);
      },
    );

    testWidgets(
      'DoctorDashboardTab & DoctorAppointmentsTab show RESCHEDULED, IN_PROGRESS, NO_SHOW',
      (WidgetTester tester) async {
        final state = _TestAppState(testAppointments: appointments);

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: DoctorDashboardTab(state: state, onTabChange: (_) {}),
            ),
          ),
        );
        expect(find.text('2'), findsOneWidget);

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(body: DoctorAppointmentsTab(state: state)),
          ),
        );
        expect(find.text('APT-RES'), findsOneWidget);
        expect(find.text('APT-INP'), findsOneWidget);

        await tester.tap(find.byType(DropdownButton<String>).last);
        await tester.pumpAndSettle();
        expect(find.text('Rescheduled').last, findsOneWidget);
        expect(find.text('In Progress').last, findsOneWidget);
        expect(find.text('No-Show').last, findsOneWidget);
      },
    );

    testWidgets(
      'AdminAppointmentsTab filter exposes RESCHEDULED and IN_PROGRESS',
      (WidgetTester tester) async {
        final state = _TestAppState(testAppointments: appointments);

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(body: AdminAppointmentsTab(state: state)),
          ),
        );

        await tester.tap(find.byType(DropdownButton<String>).last);
        await tester.pumpAndSettle();
        expect(find.text('Rescheduled').last, findsOneWidget);
        expect(find.text('In Progress').last, findsOneWidget);
      },
    );

    test(
      'past unstarted UPCOMING/RESCHEDULED become NO_SHOW and past ended IN_PROGRESS become COMPLETED',
      () {
        final clinicNow = DateTime.utc(2026, 12, 14, 17, 15);
        final novMissed = _makeAppointment(
          'APT-NOV',
          'UPCOMING',
          date: '2026-11-26',
          time: '10:00',
        );
        final pastEnded = _makeAppointment(
          'APT-END',
          'IN_PROGRESS',
          date: '2026-12-14',
          time: '10:00',
        );
        final activeCall = _makeAppointment(
          'APT-ACT',
          'IN_PROGRESS',
          date: '2026-12-14',
          time: '16:40',
        )
          ..doctorInCall = true
          ..callLastHeartbeatAt = DateTime.utc(2026, 12, 14, 11, 14);
        final staleCall = _makeAppointment(
          'APT-STALE',
          'IN_PROGRESS',
          date: '2026-12-14',
          time: '16:40',
        )
          ..doctorInCall = true
          ..doctorEverJoined = true
          ..callLastHeartbeatAt = DateTime.utc(2026, 12, 14, 11, 10);

        expect(effectiveAppointmentStatus(novMissed, clinicNow), 'NO_SHOW');
        expect(effectiveAppointmentStatus(pastEnded, clinicNow), 'COMPLETED');
        expect(effectiveAppointmentStatus(activeCall, clinicNow), 'IN_PROGRESS');
        expect(effectiveAppointmentStatus(staleCall, clinicNow), 'COMPLETED');

        expect(
          filterPatientUpcomingAppointments(
            [novMissed, pastEnded, activeCall, staleCall],
            'pat-1',
            clinicNowUtc: clinicNow,
          ).map((a) => a.id),
          ['APT-ACT'],
        );
        expect(
          filterAdminAppointments(
            [novMissed, pastEnded, activeCall],
            statusFilter: 'NO_SHOW',
            clinicNowUtc: clinicNow,
          ).map((a) => a.id),
          ['APT-NOV'],
        );
      },
    );

    testWidgets(
      'AdminCallRecordsScreen searches by Meeting ID and filters by date with 7-day retention',
      (WidgetTester tester) async {
        expect(formatElapsedSeconds(80), '01:20');
        expect(formatElapsedSeconds(166), '02:46');
        expect(
          getNextScreenshotDelay(isFirst: true, random: Random(1)).inSeconds,
          inInclusiveRange(10, 20),
        );
        expect(
          getNextScreenshotDelay(isFirst: false, random: Random(2)).inSeconds,
          inInclusiveRange(45, 120),
        );

        final screenshots = [
          CallScreenshotRecord(
            id: 'shot-1',
            appointmentId: 'apt-rahim',
            meetingRoomId: 'meetdoc-rahim-9231',
            appointmentCustomId: 'APT-9231',
            doctorName: 'Dr. Rahim Ahmed',
            patientName: 'Najmus Sakib',
            capturedByRole: 'doctor',
            presentParticipants:
                'Doctor (Dr. Rahim Ahmed) & Patient (Najmus Sakib)',
            doctorPresent: true,
            patientPresent: true,
            elapsedSeconds: 80,
            storagePath: 'meetdoc-rahim-9231/2026-12-14/1_doc.jpg',
            captureSource: 'ANDROID_JITSI_CALL_SNAPSHOT',
            capturedDate: '2026-12-14',
            capturedAt: DateTime.utc(2026, 12, 14, 10, 41, 20),
            expiresAt: DateTime.utc(2026, 12, 21, 10, 41, 20),
          ),
          CallScreenshotRecord(
            id: 'shot-2',
            appointmentId: 'apt-other',
            meetingRoomId: 'meetdoc-other-5500',
            appointmentCustomId: 'APT-5500',
            doctorName: 'Dr. Ayesha',
            patientName: 'Tariq Hasan',
            capturedByRole: 'patient',
            presentParticipants: 'Patient only (Tariq Hasan)',
            doctorPresent: false,
            patientPresent: true,
            elapsedSeconds: 181,
            storagePath: 'meetdoc-other-5500/2026-12-13/2_pat.jpg',
            captureSource: 'ANDROID_JITSI_CALL_SNAPSHOT',
            capturedDate: '2026-12-13',
            capturedAt: DateTime.utc(2026, 12, 13, 9, 3, 1),
            expiresAt: DateTime.utc(2026, 12, 20, 9, 3, 1),
          ),
        ];

        final state = _TestAppState(testCallScreenshots: screenshots);
        await tester.pumpWidget(
          MaterialApp(home: AdminCallRecordsScreen(state: state)),
        );
        await tester.pump();

        expect(find.textContaining('7-Day Retention'), findsOneWidget);
        expect(find.textContaining('meetdoc-rahim-9231'), findsOneWidget);
        expect(find.textContaining('meetdoc-other-5500'), findsOneWidget);
        expect(find.textContaining('01:20'), findsOneWidget);
        expect(find.text('● 03:01'), findsOneWidget);

        await tester.enterText(find.byType(TextField), 'meetdoc-rahim-9231');
        await tester.pump();
        expect(find.text('Meeting: meetdoc-rahim-9231'), findsOneWidget);
        expect(find.text('Meeting: meetdoc-other-5500'), findsNothing);

        await tester.enterText(find.byType(TextField), '');
        await tester.pump();
        await tester.tap(find.text('2026-12-13'));
        await tester.pump();
        expect(find.textContaining('meetdoc-other-5500'), findsOneWidget);
        expect(find.textContaining('meetdoc-rahim-9231'), findsNothing);
      },
    );

    testWidgets(
      'DoctorAppointmentsTab provides separate Upcoming/Cancelled/No-Show tabs and sorts most upcoming first',
      (WidgetTester tester) async {
        final aptLatest = _makeAppointment(
          'APT-LATE',
          'UPCOMING',
          date: '2099-12-25',
          time: '16:00',
        );
        final aptSoonest = _makeAppointment(
          'APT-SOON',
          'UPCOMING',
          date: '2099-12-17',
          time: '09:00',
        );
        final aptLive = _makeAppointment(
          'APT-LIVE',
          'IN_PROGRESS',
          date: '2099-12-16',
          time: '11:00',
        );
        final aptCancelled = _makeAppointment(
          'APT-CAN',
          'CANCELLED',
          date: '2026-12-16',
          time: '10:00',
        );
        final aptNoShow = _makeAppointment(
          'APT-NOS',
          'NO_SHOW',
          date: '2026-12-15',
          time: '10:00',
        );

        final orderedPatient = filterPatientUpcomingAppointments(
          [aptLatest, aptSoonest, aptLive, aptCancelled, aptNoShow],
          'pat-1',
        );
        expect(orderedPatient.map((a) => a.id).toList(), [
          'APT-LIVE',
          'APT-SOON',
          'APT-LATE',
        ]);

        final orderedDoctor = filterDoctorUpcomingAppointments(
          [aptLatest, aptSoonest, aptLive, aptCancelled, aptNoShow],
          'doc-1',
        );
        expect(orderedDoctor.map((a) => a.id).toList(), [
          'APT-LIVE',
          'APT-SOON',
          'APT-LATE',
        ]);

        final state = _TestAppState(
          testAppointments: [
            aptLatest,
            aptSoonest,
            aptCancelled,
            aptNoShow,
          ],
        );

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(body: DoctorAppointmentsTab(state: state)),
          ),
        );

        expect(find.text('Upcoming (2)'), findsOneWidget);
        expect(find.text('Cancelled (1)'), findsOneWidget);
        expect(find.text('No-Show (1)'), findsOneWidget);

        // Most upcoming (2026-12-17) appears above later date (2026-12-25)
        final soonY = tester.getTopLeft(find.text('APT-SOON')).dy;
        final lateY = tester.getTopLeft(find.text('APT-LATE')).dy;
        expect(soonY, lessThan(lateY));

        // Switch to Cancelled tab
        await tester.tap(find.text('Cancelled (1)'));
        await tester.pumpAndSettle();
        expect(find.text('APT-CAN'), findsOneWidget);
        expect(find.text('APT-SOON'), findsNothing);

        // Switch to No-Show tab
        await tester.tap(find.text('No-Show (1)'));
        await tester.pumpAndSettle();
        expect(find.text('APT-NOS'), findsOneWidget);
        expect(find.text('APT-CAN'), findsNothing);
      },
    );
  });
}
