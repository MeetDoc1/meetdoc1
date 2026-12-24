import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/features/doctor/screens/doctor_dashboard_tab.dart';
import 'package:meetdoc_mobile/features/patient/screens/medical_records_tab.dart';
import 'package:meetdoc_mobile/models/models.dart';
import 'package:meetdoc_mobile/state/app_state.dart';

class _RecordsAccessTestState extends AppState {
  _RecordsAccessTestState({required super.nowProvider});

  final PatientProfile _patient = PatientProfile(
    id: 'pat-101-uuid',
    userId: 'user-101',
    customId: 'pat-101',
    name: 'Anisur Rahman',
    nameBn: 'আনিসুর রহমান',
    phone: '+8801712345678',
    email: 'patient.demo@meetdoc.com.bd',
    age: 34,
    gender: 'male',
    bloodGroup: 'B+',
    address: 'Banani, Dhaka',
    emergencyContact: EmergencyContact(
      name: 'Farzana Rahman',
      relationship: 'Spouse',
      phone: '+8801715998877',
    ),
    allergies: const ['Penicillin', 'Dust mite'],
    chronicConditions: const ['Hypertension (Stage 1)'],
    joinedDate: '2026-01-15',
    status: 'active',
  );

  final Doctor _doctor = Doctor(
    id: 'doc-1-uuid',
    userId: 'doc-user-1',
    customId: 'doc-001',
    name: 'Dr. Rafiqul Islam',
    nameBn: 'ডা. রফিকুল ইসলাম',
    degrees: 'MBBS, FCPS',
    specialty: 'General Medicine',
    specialtyBn: 'সাধারণ চিকিৎসা',
    experienceYears: 14,
    affiliation: 'DMC',
    affiliationBn: 'ঢামেক',
    rating: 4.9,
    reviewCount: 50,
    languages: const ['English'],
    languagesBn: const ['ইংরেজি'],
    consultationFee: 800,
    nextAvailable: 'Today',
    nextAvailableBn: 'আজ',
    gender: 'male',
    bmdcRegNumber: 'A-45892',
    email: 'dr.rafiqul@meetdoc.com.bd',
    phone: '+8801700000001',
    about: '',
    aboutBn: '',
  );

  @override
  PatientProfile get currentPatient => _patient;

  @override
  Doctor get currentDoctor => _doctor;

  @override
  List<PatientProfile> get patients => [_patient];

  @override
  List<MedicalRecordItem> get medicalRecords => [
    MedicalRecordItem(
      id: 'rec-1',
      patientId: 'pat-101-uuid',
      title: 'Prior Lipid & CBC Report',
      titleBn: 'পূর্ববর্তী লিপিড রিপোর্ট',
      type: 'Lab Report',
      doctorName: 'External Lab',
      date: '2026-11-28',
      fileName: 'lipid_cbc.pdf',
      fileSize: '540 KB',
      interpretation: RecordInterpretation(
        summary: 'Mildly elevated LDL cholesterol; normal fasting glucose.',
        summaryBn: 'সামান্য বেশি এলডিএল কোলেস্টেরল; ফাস্টিং গ্লুকোজ স্বাভাবিক।',
        findings: const ['LDL: 142 mg/dL', 'HbA1c: 5.5%'],
        findingsBn: const ['এলডিএল: ১৪২ mg/dL', 'HbA1c: ৫.৫%'],
        medicines: const [],
      ),
    ),
  ];

  @override
  List<Appointment> get appointments => [
    Appointment(
      id: 'apt-upcoming-1',
      customId: 'APT-9100',
      patientId: 'pat-101-uuid',
      patientName: 'Anisur Rahman',
      patientNameBn: 'আনিসুর রহমান',
      patientPhone: '+8801712345678',
      doctorId: 'doc-1-uuid',
      doctorName: 'Dr. Rafiqul Islam',
      doctorNameBn: 'ডা. রফিকুল ইসলাম',
      doctorSpecialty: 'General Medicine',
      doctorSpecialtyBn: 'সাধারণ চিকিৎসা',
      date: '2026-12-14',
      time: '10:00',
      durationMinutes: 20,
      consultationFee: 800,
      doctorShare: 600,
      platformFee: 200,
      status: 'UPCOMING',
      paymentStatus: 'PAID',
      reasonForVisit: 'Blood pressure follow-up',
      meetingRoomId: 'room-9100',
      createdAt: '2026-12-11',
    ),
  ];
}

void main() {
  testWidgets(
    'MedicalRecordsTab displays allergies and chronic conditions and DoctorDashboardTab opens past medical records for upcoming call',
    (WidgetTester tester) async {
      final state = _RecordsAccessTestState(
        nowProvider: () => DateTime.utc(2026, 12, 13, 9, 0),
      );

      // 1. Patient MedicalRecordsTab shows allergies & chronic conditions
      await tester.pumpWidget(
        MaterialApp(home: MedicalRecordsTab(state: state)),
      );
      expect(find.text('Known Allergies'), findsOneWidget);
      expect(find.text('Penicillin'), findsOneWidget);
      expect(find.text('Dust mite'), findsOneWidget);
      expect(find.text('Chronic Conditions'), findsOneWidget);
      expect(find.text('Hypertension (Stage 1)'), findsOneWidget);

      // 2. DoctorDashboardTab allows viewing past medical records of upcoming patient
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: DoctorDashboardTab(state: state, onTabChange: (_) {}),
          ),
        ),
      );

      final viewRecordsBtn = find.text('View Past Records (1)');
      expect(viewRecordsBtn, findsOneWidget);
      await tester.ensureVisible(viewRecordsBtn);
      await tester.tap(viewRecordsBtn);
      await tester.pumpAndSettle();

      expect(find.text('Past Medical Records — Anisur Rahman'), findsOneWidget);
      expect(find.text('Prior Lipid & CBC Report'), findsOneWidget);
      expect(find.textContaining('Penicillin, Dust mite'), findsOneWidget);
      expect(find.textContaining('Hypertension (Stage 1)'), findsOneWidget);

      await tester.tap(find.text('View'));
      await tester.pumpAndSettle();

      expect(find.text('Clinical Summary'), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.text(
            'Mildly elevated LDL cholesterol; normal fasting glucose.',
          ),
        ),
        findsOneWidget,
      );
    },
  );
}
