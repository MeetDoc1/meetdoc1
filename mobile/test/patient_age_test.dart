import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/features/admin/screens/admin_patients_screen.dart';
import 'package:meetdoc_mobile/features/doctor/screens/doctor_patients_tab.dart';
import 'package:meetdoc_mobile/features/patient/screens/patient_home_tab.dart';
import 'package:meetdoc_mobile/features/patient/screens/patient_profile_tab.dart';
import 'package:meetdoc_mobile/models/models.dart';
import 'package:meetdoc_mobile/state/app_state.dart';

class _AgeTestAppState extends AppState {
  int? updatedAge;
  String? updatedPhone;
  String? updatedAddress;

  final PatientProfile _patient = PatientProfile(
    id: 'pat-uuid-1',
    userId: 'user-uuid-1',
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
    allergies: const ['Penicillin'],
    chronicConditions: const ['Hypertension'],
    joinedDate: '2026-01-15',
    status: 'active',
  );

  final Doctor _doctor = Doctor(
    id: 'doc-uuid-1',
    userId: 'doc-user-1',
    customId: 'doc-001',
    name: 'Dr. Rafiqul Islam',
    nameBn: 'ডা. রফিকুল ইসলাম',
    degrees: 'MBBS',
    specialty: 'General Medicine',
    specialtyBn: 'সাধারণ চিকিৎসা',
    experienceYears: 12,
    affiliation: 'DMC',
    affiliationBn: 'ঢামেক',
    rating: 4.9,
    reviewCount: 25,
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
    age: 54,
  );

  @override
  PatientProfile get currentPatient => _patient;

  @override
  Doctor get currentDoctor => _doctor;

  @override
  List<PatientProfile> get patients => [_patient];

  @override
  List<Appointment> get appointments => [
    Appointment(
      id: 'apt-1',
      customId: 'APT-9001',
      patientId: 'pat-uuid-1',
      patientName: 'Anisur Rahman',
      patientNameBn: 'আনিসুর রহমান',
      patientPhone: '+8801712345678',
      doctorId: 'doc-uuid-1',
      doctorName: 'Dr. Rafiqul Islam',
      doctorNameBn: 'ডা. রফিকুল ইসলাম',
      doctorSpecialty: 'General Medicine',
      doctorSpecialtyBn: 'সাধারণ চিকিৎসা',
      date: '2026-12-12',
      time: '10:00',
      durationMinutes: 20,
      consultationFee: 800,
      doctorShare: 600,
      platformFee: 200,
      status: 'UPCOMING',
      paymentStatus: 'PAID',
      reasonForVisit: 'Checkup',
      meetingRoomId: 'room-1',
      createdAt: '2026-12-11',
    ),
  ];

  @override
  Future<ActionResult> updatePatientProfile({
    String? phone,
    String? address,
    String? bloodGroup,
    int? age,
    List<String>? allergies,
    List<String>? chronicConditions,
  }) async {
    updatedPhone = phone;
    updatedAddress = address;
    updatedAge = age;
    return const ActionResult(success: true);
  }
}

void main() {
  testWidgets(
    'PatientProfileTab, PatientHomeTab, DoctorPatientsTab, and AdminPatientsScreen render and update Supabase age',
    (WidgetTester tester) async {
      final state = _AgeTestAppState();

      // 1. PatientProfileTab displays 34 yrs and saves edited age (38)
      await tester.pumpWidget(
        MaterialApp(home: Scaffold(body: PatientProfileTab(state: state))),
      );
      expect(find.text('34 yrs'), findsOneWidget);

      final ageField = find.widgetWithText(TextField, 'Age (Years)');
      expect(ageField, findsOneWidget);
      await tester.enterText(ageField, '38');

      final saveBtn = find.byType(FilledButton);
      await tester.ensureVisible(saveBtn);
      await tester.tap(saveBtn);
      await tester.pumpAndSettle();

      expect(state.updatedAge, 38);

      // 2. PatientHomeTab shows Age: 34 yrs
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: PatientHomeTab(state: state, onTabChange: (_) {}),
          ),
        ),
      );
      expect(find.textContaining('Age: 34 yrs'), findsOneWidget);

      // 3. DoctorPatientsTab shows Age 34 yrs
      await tester.pumpWidget(
        MaterialApp(home: DoctorPatientsTab(state: state)),
      );
      expect(find.textContaining('Age 34 yrs'), findsOneWidget);

      // 4. AdminPatientsScreen shows Age: 34 yrs
      await tester.pumpWidget(
        MaterialApp(home: AdminPatientsScreen(state: state)),
      );
      expect(find.textContaining('Age: 34 yrs'), findsOneWidget);
    },
  );
}
