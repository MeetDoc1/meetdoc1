import '../core/constants/specialties.dart';
import '../models/models.dart';

/// Pure Supabase JSON-to-domain mappers decoupled from [AppState] UI state.
class SupabaseMappers {
  static const List<String> weekdaysOrdered = [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
  ];

  static String? formatTimestamp(dynamic raw) {
    final s = raw?.toString().replaceAll('T', ' ');
    if (s == null || s.isEmpty) return null;
    return s.length >= 16 ? s.substring(0, 16) : s;
  }

  static String _shortTime(dynamic raw, [String fallback = '10:00']) {
    final s = (raw?.toString() ?? '').trim();
    if (s.isEmpty) return fallback;
    return s.length >= 5 ? s.substring(0, 5) : s.padRight(5);
  }

  static String? _optionalShortTime(dynamic raw) {
    final s = (raw?.toString() ?? '').trim();
    if (s.isEmpty) return null;
    return s.length >= 5 ? s.substring(0, 5) : s.padRight(5);
  }

  static String _shortDate(dynamic primary, [dynamic fallback]) {
    final raw = (primary?.toString() ?? fallback?.toString() ?? '').trim();
    if (raw.isEmpty) return '';
    return raw.length >= 10 ? raw.substring(0, 10) : raw;
  }

  static List<DoctorScheduleDay> buildEmptyWeekSchedule() {
    return weekdaysOrdered
        .map(
          (day) => DoctorScheduleDay(
            day: day,
            isAvailable: false,
            intervals: [],
          ),
        )
        .toList();
  }

  static DoctorApplicationItem mapDoctorApplication(Map<String, dynamic> r) {
    final docsRaw = (r['documents'] as List?) ?? const [];
    final docs = docsRaw
        .whereType<Map>()
        .map(
          (m) => DoctorCredentialDocument.fromJson(
            Map<String, dynamic>.from(m),
          ),
        )
        .toList();

    return DoctorApplicationItem(
      id: r['id'].toString(),
      userId: r['user_id'].toString(),
      fullName: r['full_name']?.toString() ?? '',
      fullNameBn:
          r['full_name_bn']?.toString() ?? r['full_name']?.toString() ?? '',
      email: r['email']?.toString() ?? '',
      phone: r['phone']?.toString() ?? '',
      bmdcRegNumber: r['bmdc_reg_number']?.toString() ?? '',
      nidNumber: r['nid_number']?.toString(),
      degrees: r['degrees']?.toString() ?? 'MBBS',
      specialty: normalizeSpecialtyName(r['specialty']?.toString()),
      affiliation: r['affiliation']?.toString() ?? 'Independent Practice',
      gender: r['gender']?.toString() ?? 'male',
      consultationFee: (r['consultation_fee'] as num?)?.toInt() ?? 800,
      documents: docs,
      status: r['status']?.toString() ?? 'PENDING',
      rejectionReason: r['rejection_reason']?.toString(),
      infoRequestMessage: r['info_request_message']?.toString(),
      infoRequestedAt: formatTimestamp(r['info_requested_at']),
      applicantResponse: r['applicant_response']?.toString(),
      resubmittedAt: formatTimestamp(r['resubmitted_at']),
      adminNotes: r['admin_notes']?.toString(),
      reviewedAt: formatTimestamp(r['reviewed_at']),
      createdAt: formatTimestamp(r['created_at']) ?? '',
    );
  }

  static Doctor mapPublicDoctor(Map<String, dynamic> r) {
    return _mapDoctorFields(
      r,
      fullName: r['full_name']?.toString(),
      fullNameBn: r['full_name_bn']?.toString(),
    );
  }

  static Doctor mapDoctor(Map<String, dynamic> r) {
    final prof = r['profiles'] is Map
        ? Map<String, dynamic>.from(r['profiles'] as Map)
        : null;
    return _mapDoctorFields(
      r,
      avatarUrl: prof?['avatar_url']?.toString(),
      fullName: prof?['full_name']?.toString(),
      fullNameBn: prof?['full_name_bn']?.toString(),
      email: prof?['email']?.toString() ?? '',
      phone: prof?['phone']?.toString() ?? '',
      age: (prof?['age'] as num?)?.toInt(),
    );
  }

  static Doctor _mapDoctorFields(
    Map<String, dynamic> r, {
    String? avatarUrl,
    String? fullName,
    String? fullNameBn,
    String email = '',
    String phone = '',
    int? age,
  }) {
    final isOnline = r['is_online'] == true;
    final resolvedName = fullName ?? 'Doctor';
    final rawSpec = r['specialty']?.toString();
    return Doctor(
      id: r['id'].toString(),
      userId: r['user_id']?.toString(),
      customId: r['custom_id']?.toString(),
      avatarUrl: avatarUrl ?? r['avatar_url']?.toString(),
      name: resolvedName,
      nameBn: fullNameBn ?? resolvedName,
      degrees: r['degrees']?.toString() ?? '',
      specialtyId: r['specialty_id']?.toString(),
      specialty: normalizeSpecialtyName(rawSpec),
      specialtyBn: normalizeSpecialtyNameBn(rawSpec, r['specialty_bn']?.toString()),
      experienceYears: (r['experience_years'] as num?)?.toInt() ?? 0,
      affiliation: r['affiliation']?.toString() ?? '',
      affiliationBn:
          r['affiliation_bn']?.toString() ??
          r['affiliation']?.toString() ??
          '',
      rating: (r['rating'] as num?)?.toDouble() ?? 5.0,
      reviewCount: (r['review_count'] as num?)?.toInt() ?? 0,
      languages:
          (r['languages'] as List?)?.map((e) => e.toString()).toList() ??
          const ['English', 'Bengali'],
      languagesBn:
          (r['languages_bn'] as List?)?.map((e) => e.toString()).toList() ??
          const ['ইংরেজি', 'বাংলা'],
      consultationFee: (r['consultation_fee'] as num?)?.toInt() ?? 800,
      currency: r['currency']?.toString() ?? '৳',
      nextAvailable: isOnline ? 'Available (Next 7 Days)' : 'By Schedule',
      nextAvailableBn: isOnline ? 'স্লট উপলব্ধ' : 'শিডিউল অনুযায়ী',
      isOnline: isOnline,
      gender: r['gender']?.toString() ?? 'male',
      isVerified: r['is_verified'] == true,
      status: r['status']?.toString() ?? 'active',
      bmdcRegNumber: r['bmdc_reg_number']?.toString() ?? '',
      email: email,
      phone: phone,
      about: r['about']?.toString() ?? '',
      aboutBn: r['about_bn']?.toString() ?? r['about']?.toString() ?? '',
      age: age,
      graceStartTime: _shortTime(r['grace_start_time'], '22:00'),
      graceEndTime: _shortTime(r['grace_end_time'], '23:00'),
    );
  }

  static void populateSchedules(
    Map<String, List<DoctorScheduleDay>> target,
    List<dynamic> rows,
  ) {
    target.clear();
    for (final raw in rows) {
      final row = Map<String, dynamic>.from(raw as Map);
      final docId = row['doctor_id'].toString();
      target.putIfAbsent(docId, buildEmptyWeekSchedule);

      final dayOfWeek = row['day_of_week'].toString();
      final intervalsRaw = (row['intervals'] as List?) ?? [];
      final intervals = intervalsRaw
          .whereType<Map>()
          .map((m) => TimeInterval.fromJson(Map<String, dynamic>.from(m)))
          .toList();

      final list = target[docId]!;
      final idx = list.indexWhere((d) => d.day == dayOfWeek);
      final mapped = DoctorScheduleDay(
        day: dayOfWeek,
        isAvailable: row['is_available'] == true,
        intervals: intervals,
        slotDurationMinutes:
            (row['slot_duration_minutes'] as num?)?.toInt() ?? 20,
      );
      if (idx >= 0) {
        list[idx] = mapped;
      } else {
        list.add(mapped);
      }
    }
  }

  static BlackoutDate mapBlackoutDate(Map<String, dynamic> row) {
    return BlackoutDate(
      id: row['id'].toString(),
      doctorId: row['doctor_id']?.toString() ?? '',
      date: row['date'].toString(),
      reason: row['reason']?.toString() ?? '',
      reasonBn: row['reason_bn']?.toString(),
    );
  }

  static ReviewItem mapReview(Map<String, dynamic> r) {
    final apt = r['appointments'] as Map?;
    final pat = r['patients'] as Map?;
    final patProf = pat?['profiles'] as Map?;
    final doc = r['doctors'] as Map?;
    final docProf = doc?['profiles'] as Map?;
    return ReviewItem(
      id: r['id'].toString(),
      customId: r['custom_id']?.toString(),
      appointmentId: r['appointment_id'].toString(),
      appointmentCustomId: apt?['custom_id']?.toString(),
      patientId: r['patient_id'].toString(),
      patientName: patProf?['full_name']?.toString() ?? 'Verified Patient',
      doctorId: r['doctor_id'].toString(),
      doctorName: docProf?['full_name']?.toString() ?? 'Doctor',
      rating: (r['rating'] as num?)?.toDouble() ?? 5.0,
      comment: r['comment']?.toString() ?? '',
      commentBn: r['comment_bn']?.toString(),
      date: _shortDate(r['created_at']),
      status: r['status']?.toString() ?? 'visible',
      response: r['doctor_response']?.toString(),
    );
  }

  static PatientProfile mapPatient(Map<String, dynamic> r) {
    final prof = r['profiles'] is Map
        ? Map<String, dynamic>.from(r['profiles'] as Map)
        : null;
    final ec = r['emergency_contact'] is Map
        ? Map<String, dynamic>.from(r['emergency_contact'] as Map)
        : <String, dynamic>{};
    return PatientProfile(
      id: r['id'].toString(),
      userId: r['user_id']?.toString(),
      customId: r['custom_id']?.toString(),
      avatarUrl: prof?['avatar_url']?.toString(),
      name: prof?['full_name']?.toString() ??
          r['patient_name']?.toString() ??
          'Patient',
      nameBn:
          prof?['full_name_bn']?.toString() ??
          prof?['full_name']?.toString() ??
          r['patient_name']?.toString() ??
          'রোগী',
      email: prof?['email']?.toString() ?? '',
      phone: prof?['phone']?.toString() ?? '',
      age: ((r['age'] as num?)?.toInt() ?? 0) > 0
          ? (r['age'] as num).toInt()
          : ((prof?['age'] as num?)?.toInt() ?? 0),
      gender: r['gender']?.toString() ?? 'other',
      bloodGroup: r['blood_group']?.toString() ?? '',
      address: r['address']?.toString() ?? '',
      preferredLanguage: prof?['preferred_language']?.toString() ?? 'en',
      emergencyContact: EmergencyContact(
        name: ec['name']?.toString() ?? '',
        relationship: ec['relationship']?.toString() ?? '',
        phone: ec['phone']?.toString() ?? '',
      ),
      allergies: (r['allergies'] as List?)?.map((e) => e.toString()).toList() ?? [],
      chronicConditions:
          (r['chronic_conditions'] as List?)?.map((e) => e.toString()).toList() ??
          [],
      status: prof?['account_status']?.toString() ?? 'active',
      joinedDate: _shortDate(prof?['created_at'], r['created_at']),
    );
  }

  static Appointment mapAppointment(Map<String, dynamic> row) {
    final pat = row['patients'] as Map?;
    final patProf = pat?['profiles'] as Map?;
    final doc = row['doctors'] as Map?;
    final docProf = doc?['profiles'] as Map?;
    final rx = row['prescription'] is Map
        ? DigitalPrescription.fromJson(
            Map<String, dynamic>.from(row['prescription'] as Map),
          )
        : null;
    final rawSpec = doc?['specialty']?.toString();
    return Appointment(
      id: row['id']?.toString() ?? '',
      customId: row['custom_id']?.toString(),
      patientId: row['patient_id']?.toString() ?? '',
      patientCustomId: pat?['custom_id']?.toString(),
      patientName: patProf?['full_name']?.toString() ?? 'Patient',
      patientNameBn:
          patProf?['full_name_bn']?.toString() ??
          patProf?['full_name']?.toString() ??
          'রোগী',
      patientPhone: patProf?['phone']?.toString() ?? '',
      doctorId: row['doctor_id']?.toString() ?? '',
      doctorCustomId: doc?['custom_id']?.toString(),
      doctorName: docProf?['full_name']?.toString() ?? 'Doctor',
      doctorNameBn:
          docProf?['full_name_bn']?.toString() ??
          docProf?['full_name']?.toString() ??
          'ডাক্তার',
      doctorSpecialty: normalizeSpecialtyName(rawSpec),
      doctorSpecialtyBn: normalizeSpecialtyNameBn(
        rawSpec,
        doc?['specialty_bn']?.toString(),
      ),
      date: row['appointment_date']?.toString() ?? '',
      time: _shortTime(row['start_time'], '10:00'),
      durationMinutes: (row['duration_minutes'] as num?)?.toInt() ?? 20,
      consultationFee: (row['consultation_fee'] as num?)?.toInt() ?? 0,
      doctorShare: (row['doctor_share'] as num?)?.toInt() ?? 0,
      platformFee: (row['platform_fee'] as num?)?.toInt() ?? 0,
      reschedulingFee: (row['rescheduling_fee'] as num?)?.toInt() ?? 0,
      status: row['status']?.toString() ?? 'UPCOMING',
      paymentStatus: row['payment_status']?.toString() ?? 'PENDING',
      reasonForVisit: row['reason_for_visit']?.toString() ?? '',
      symptoms:
          (row['symptoms'] as List?)?.map((e) => e.toString()).toList() ?? [],
      notes: row['clinical_notes']?.toString(),
      prescription: rx,
      meetingRoomId: row['meeting_room_id']?.toString() ?? '',
      doctorInCall: row['doctor_in_call'] == true,
      patientInCall: row['patient_in_call'] == true,
      doctorEverJoined: row['doctor_ever_joined'] == true,
      patientEverJoined: row['patient_ever_joined'] == true,
      callClosed: row['call_closed'] == true,
      callLastHeartbeatAt: DateTime.tryParse(
        row['call_last_heartbeat_at']?.toString() ?? '',
      )?.toUtc(),
      callStartedAt: DateTime.tryParse(
        row['call_started_at']?.toString() ?? '',
      )?.toUtc(),
      isDelayed: row['is_delayed'] == true,
      delayMinutes: (row['delay_minutes'] as num?)?.toInt() ?? 0,
      delayReason: row['delay_reason']?.toString(),
      originalDate: row['original_appointment_date']?.toString(),
      originalTime: _optionalShortTime(row['original_start_time']),
      delayInGracePeriod: row['delay_in_grace_period'] == true,
      delayOverflow: row['delay_overflow'] == true,
      cancellationReason: row['cancellation_reason']?.toString(),
      cancelledAt: row['cancelled_at']?.toString(),
      createdAt: formatTimestamp(row['created_at']) ?? '',
    );
  }

  static Transaction mapTransaction(Map<String, dynamic> r) {
    final apt = r['appointments'] as Map?;
    final pat = r['patients'] as Map?;
    final patProf = pat?['profiles'] as Map?;
    final doc = r['doctors'] as Map?;
    final docProf = doc?['profiles'] as Map?;
    return Transaction(
      id: r['id'].toString(),
      customId: r['custom_id']?.toString(),
      appointmentId: r['appointment_id'].toString(),
      appointmentCustomId: apt?['custom_id']?.toString(),
      patientId: r['patient_id'].toString(),
      patientName: patProf?['full_name']?.toString() ?? 'Patient',
      doctorId: r['doctor_id'].toString(),
      doctorName: docProf?['full_name']?.toString() ?? 'Doctor',
      totalAmount: (r['amount'] as num?)?.toInt() ?? 0,
      doctorShare: (r['doctor_share'] as num?)?.toInt() ?? 0,
      platformFee: (r['platform_fee'] as num?)?.toInt() ?? 0,
      paymentMethod: r['payment_method']?.toString() ?? 'bKash',
      status: r['status']?.toString() ?? 'PENDING',
      date: formatTimestamp(r['created_at']) ?? '',
      refundReason: r['refund_reason']?.toString(),
    );
  }

  static NotificationItem mapNotification(
    Map<String, dynamic> r, {
    required String fallbackRole,
  }) {
    final title = r['title']?.toString() ?? '';
    final message = r['message']?.toString() ?? '';
    return NotificationItem(
      id: r['id'].toString(),
      recipientRole: r['recipient_role']?.toString() ?? fallbackRole,
      recipientId: r['recipient_id'].toString(),
      title: title,
      titleBn: r['title_bn']?.toString() ?? title,
      message: message,
      messageBn: r['message_bn']?.toString() ?? message,
      timestamp: formatTimestamp(r['created_at']) ?? '',
      read: r['read'] == true,
      category: r['category']?.toString() ?? 'system',
      link: r['link']?.toString(),
    );
  }

  static DisputeItem mapDispute(Map<String, dynamic> r) {
    final apt = r['appointments'] as Map?;
    final pat = r['patients'] as Map?;
    final patProf = pat?['profiles'] as Map?;
    final doc = r['doctors'] as Map?;
    final docProf = doc?['profiles'] as Map?;
    return DisputeItem(
      id: r['id'].toString(),
      customId: r['custom_id']?.toString(),
      appointmentId: r['appointment_id'].toString(),
      appointmentCustomId: apt?['custom_id']?.toString(),
      patientId: r['patient_id'].toString(),
      patientName: patProf?['full_name']?.toString() ?? 'Patient',
      doctorId: r['doctor_id'].toString(),
      doctorName: docProf?['full_name']?.toString() ?? 'Doctor',
      reason: r['reason']?.toString() ?? '',
      status: r['status']?.toString() ?? 'OPEN',
      createdAt: formatTimestamp(r['created_at']) ?? '',
      resolutionNotes: r['resolution_notes']?.toString(),
      refundGranted: r['refund_granted'] == true,
    );
  }

  static AuditSession mapAuditSession(Map<String, dynamic> r) {
    final apt = r['appointments'] as Map?;
    return AuditSession(
      id: r['id'].toString(),
      customId: r['custom_id']?.toString(),
      appointmentId: r['appointment_id'].toString(),
      appointmentCustomId: apt?['custom_id']?.toString(),
      doctorName: r['doctor_name']?.toString() ?? '',
      patientName: r['patient_name']?.toString() ?? '',
      startTime: r['start_time']?.toString() ?? '',
      durationMinutes: (r['duration_minutes'] as num?)?.toInt() ?? 20,
      status: r['status']?.toString() ?? 'PENDING',
      verifiedStatus: r['verified_status']?.toString() ?? 'VERIFIED',
      encryption: r['encryption']?.toString() ?? 'E2EE (Simulated)',
    );
  }

  static MedicalRecordItem mapMedicalRecord(Map<String, dynamic> r) {
    final apt = r['appointments'] as Map?;
    final interp = r['interpretation'] is Map
        ? Map<String, dynamic>.from(r['interpretation'] as Map)
        : null;
    final findings =
        (interp?['findings'] as List?)?.map((e) => e.toString()).toList() ?? [];
    final findingsBn =
        (interp?['findingsBn'] as List?)?.map((e) => e.toString()).toList() ??
        findings;
    return MedicalRecordItem(
      id: r['id'].toString(),
      customId: r['custom_id']?.toString(),
      patientId: r['patient_id'].toString(),
      doctorId: r['doctor_id']?.toString(),
      appointmentId: r['appointment_id']?.toString(),
      appointmentCustomId: apt?['custom_id']?.toString(),
      title: r['title']?.toString() ?? '',
      titleBn: r['title_bn']?.toString() ?? r['title']?.toString() ?? '',
      type: r['type']?.toString() ?? 'Prescription',
      doctorName: r['doctor_name']?.toString() ?? 'MeetDoc Clinician',
      date: r['record_date']?.toString() ?? '',
      fileName: r['file_name']?.toString() ?? '',
      fileSize: r['file_size']?.toString() ?? '—',
      fileUrl: r['file_url']?.toString(),
      interpretation: interp != null
          ? RecordInterpretation(
              summary: interp['summary']?.toString() ?? '',
              summaryBn:
                  interp['summaryBn']?.toString() ??
                  interp['summary']?.toString() ??
                  '',
              findings: findings,
              findingsBn: findingsBn,
              medicines: ((interp['medicines'] as List?) ?? [])
                  .whereType<Map>()
                  .map(
                    (m) => m.map(
                      (k, v) => MapEntry(k.toString(), v?.toString() ?? ''),
                    ),
                  )
                  .toList(),
            )
          : null,
    );
  }

  static AuditLogItem mapAuditLog(Map<String, dynamic> r) {
    return AuditLogItem(
      id: r['id'].toString(),
      customId: r['custom_id']?.toString(),
      action: r['action']?.toString() ?? '',
      actorName: r['actor_name']?.toString() ?? '',
      actorRole: r['actor_role']?.toString() ?? '',
      target: r['target']?.toString() ?? '',
      status: r['status']?.toString() ?? 'SUCCESS',
      timestamp: formatTimestamp(r['created_at']) ?? '',
    );
  }

  static MedicationReminder mapMedicationReminder(Map<String, dynamic> r) {
    return MedicationReminder(
      id: r['id'].toString(),
      appointmentId: r['appointment_id'].toString(),
      patientId: r['patient_id'].toString(),
      patientUserId: r['patient_user_id'].toString(),
      doctorId: r['doctor_id']?.toString(),
      doctorName: r['doctor_name']?.toString() ?? 'Doctor',
      medicineName: r['medicine_name']?.toString() ?? '',
      dosage: r['dosage']?.toString() ?? '',
      frequency: r['frequency']?.toString() ?? '1+0+1',
      instructions: r['instructions']?.toString() ?? '',
      instructionsBn: r['instructions_bn']?.toString(),
      morningDose: r['morning_dose'] == true,
      noonDose: r['noon_dose'] == true,
      nightDose: r['night_dose'] == true,
      morningTime: r['morning_time']?.toString() ?? '10:00',
      noonTime: r['noon_time']?.toString() ?? '14:00',
      nightTime: r['night_time']?.toString() ?? '20:00',
      startDate: r['start_date']?.toString() ?? '',
      durationDays: (r['duration_days'] as num?)?.toInt() ?? 7,
      endDate: r['end_date']?.toString() ?? '',
      isActive: r['is_active'] != false,
      createdAt: r['created_at']?.toString() ?? '',
    );
  }
}
