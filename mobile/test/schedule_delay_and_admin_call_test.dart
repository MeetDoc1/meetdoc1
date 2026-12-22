import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/features/admin/screens/admin_appointments_tab.dart';
import 'package:meetdoc_mobile/features/admin/screens/admin_audit_screen.dart';
import 'package:meetdoc_mobile/features/doctor/screens/doctor_profile_tab.dart';
import 'package:meetdoc_mobile/features/patient/screens/patient_appointments_tab.dart';
import 'package:meetdoc_mobile/models/models.dart';
import 'package:meetdoc_mobile/state/app_state.dart';

class _DelayAndAdminTestState extends AppState {
  List<Appointment> testAppointments;
  List<AuditSession> testAudits;
  String? updatedGraceDocId;
  String? updatedGraceStart;
  String? updatedGraceEnd;

  _DelayAndAdminTestState({
    super.nowProvider,
    this.testAppointments = const [],
    this.testAudits = const [],
  });

  @override
  List<Appointment> get appointments => testAppointments;

  @override
  List<AuditSession> get auditSessions => testAudits;

  @override
  Doctor get currentDoctor => Doctor(
        id: 'doc-1',
        name: 'Dr. Rahim Ahmed',
        nameBn: 'ডা. রহিম আহমেদ',
        degrees: 'MBBS, FCPS',
        specialty: 'Cardiology',
        specialtyBn: 'হৃদরোগ',
        experienceYears: 10,
        affiliation: 'Dhaka Medical',
        affiliationBn: 'ঢাকা মেডিকেল',
        rating: 4.9,
        reviewCount: 20,
        languages: const ['English', 'Bengali'],
        languagesBn: const ['ইংরেজি', 'বাংলা'],
        consultationFee: 1000,
        nextAvailable: 'Today',
        nextAvailableBn: 'আজ',
        gender: 'male',
        bmdcRegNumber: 'A-12345',
        email: 'rahim@meetdoc.bd',
        phone: '01711111111',
        about: 'Senior specialist.',
        aboutBn: 'অভিজ্ঞ চিকিৎসক।',
        graceStartTime: '22:00',
        graceEndTime: '23:00',
      );

  @override
  PatientProfile get currentPatient => PatientProfile(
        id: 'pat-1',
        name: 'Najmus Patient',
        nameBn: 'নাজমুস',
        phone: '01722222222',
        email: 'najmus@meetdoc.bd',
        age: 26,
        gender: 'Male',
        bloodGroup: 'O+',
        address: 'Dhaka',
        emergencyContact: EmergencyContact(
          name: 'Contact',
          relationship: 'Sibling',
          phone: '01733333333',
        ),
        allergies: const [],
        chronicConditions: const [],
        joinedDate: '2026-01-01',
        status: 'active',
      );

  @override
  Future<ActionResult> updateDoctorGracePeriod({
    required String doctorId,
    required String graceStart,
    required String graceEnd,
  }) async {
    updatedGraceDocId = doctorId;
    updatedGraceStart = graceStart;
    updatedGraceEnd = graceEnd;
    return const ActionResult(success: true, message: 'Grace period updated');
  }
}

Appointment _delayedApt() => Appointment(
      id: 'apt-d1',
      customId: 'APT-9260',
      patientId: 'pat-1',
      patientName: 'Najmus Patient',
      patientNameBn: 'নাজমুস',
      patientPhone: '01722222222',
      doctorId: 'doc-1',
      doctorName: 'Dr. Rahim Ahmed',
      doctorNameBn: 'ডা. রহিম আহমেদ',
      doctorSpecialty: 'Cardiology',
      doctorSpecialtyBn: 'হৃদরোগ',
      date: '2099-12-22',
      time: '18:25',
      consultationFee: 1000,
      doctorShare: 750,
      platformFee: 250,
      status: 'IN_PROGRESS',
      paymentStatus: 'PAID',
      reasonForVisit: 'Checkup',
      createdAt: '2026-12-22',
      meetingRoomId: 'meetdoc-apt-9260',
      isDelayed: true,
      delayMinutes: 25,
      delayReason: 'Doctor delayed 20m+',
      originalDate: '2099-12-22',
      originalTime: '18:00',
      delayInGracePeriod: true,
    );

void main() {
  testWidgets('AdminAppointmentsTab and AdminAuditScreen expose Enter Call buttons', (tester) async {
    final apt = _delayedApt();
    final state = _DelayAndAdminTestState(
      testAppointments: [apt],
      testAudits: [
        AuditSession(
          id: 'aud-1',
          customId: 'AUD-1',
          appointmentId: 'apt-d1',
          doctorName: 'Dr. Rahim Ahmed',
          patientName: 'Najmus Patient',
          startTime: '18:25',
          durationMinutes: 20,
          status: 'ACTIVE',
          verifiedStatus: 'VERIFIED',
          encryption: 'DTLS-SRTP',
        ),
      ],
    );

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: AdminAppointmentsTab(state: state)),
      ),
    );
    expect(find.text('Enter Ongoing Call (Audit)'), findsOneWidget);

    await tester.pumpWidget(
      MaterialApp(
        home: AdminAuditScreen(state: state),
      ),
    );
    expect(find.text('Enter Live Call (Audit)'), findsOneWidget);
  });

  testWidgets('PatientAppointmentsTab offers Free Resched and 100% Refund on delayed appointment', (tester) async {
    final state = _DelayAndAdminTestState(testAppointments: [_delayedApt()]);

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: PatientAppointmentsTab(state: state)),
      ),
    );

    expect(find.textContaining('Shifted +25m (was 18:00)'), findsOneWidget);
    expect(find.text('Free Resched'), findsOneWidget);
    expect(find.text('100% Refund'), findsOneWidget);
    expect(find.text('Join Live Call'), findsOneWidget);
  });

  testWidgets('DoctorProfileTab renders and saves assigned Grace Period (22:00 - 23:00)', (tester) async {
    final state = _DelayAndAdminTestState();

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: DoctorProfileTab(state: state)),
      ),
    );

    expect(find.text('Assigned Grace Period (Delay Overflow)'), findsOneWidget);
    expect(find.text('Start: 22:00'), findsOneWidget);
    expect(find.text('End: 23:00'), findsOneWidget);

    await tester.ensureVisible(find.text('Save Grace Period'));
    await tester.tap(find.text('Save Grace Period'));
    await tester.pumpAndSettle();

    expect(state.updatedGraceDocId, 'doc-1');
    expect(state.updatedGraceStart, '22:00');
    expect(state.updatedGraceEnd, '23:00');
  });
}
