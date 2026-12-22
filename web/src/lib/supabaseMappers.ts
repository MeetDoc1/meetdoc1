import type { Doctor } from '../types/doctor'
import {
  normalizeSpecialtyName,
  normalizeSpecialtyNameBn,
} from '../constants/specialties'
import type {
  Appointment,
  AuditLogItem,
  AuditSession,
  AuthUserProfile,
  BlackoutDate,
  DisputeItem,
  DoctorApplicationItem,
  DoctorScheduleDay,
  MedicalRecordItem,
  MedicationReminderItem,
  NotificationItem,
  PatientProfile,
  ReviewItem,
  SpecialtyItem,
  Transaction,
} from '../types/models'
import type {
  DbAppointmentRow,
  DbAuditLogRow,
  DbAuditSessionRow,
  DbBlackoutDateRow,
  DbDayOfWeek,
  DbDisputeRow,
  DbDoctorApplicationRow,
  DbDoctorRow,
  DbDoctorScheduleRow,
  DbMedicalRecordRow,
  DbMedicationReminderRow,
  DbNotificationRow,
  DbPatientRow,
  DbPaymentRow,
  DbProfileRow,
  DbPublicDoctorRow,
  DbReviewRow,
  DbSpecialtyRow,
} from '../types/database'

export const WEEKDAYS_ORDERED: DbDayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return ''
  return iso.replace('T', ' ').substring(0, 16)
}

export function mapProfile(row: DbProfileRow): AuthUserProfile {
  return {
    id: row.id,
    fullName: row.full_name,
    fullNameBn: row.full_name_bn || row.full_name,
    email: row.email,
    phone: row.phone || '',
    avatarUrl: row.avatar_url || undefined,
    age: row.age ?? undefined,
    role: row.role,
    accountStatus: row.account_status,
    preferredLanguage: row.preferred_language,
    medicationRemindersEnabled: row.medication_reminders_enabled ?? true,
    reminderMorningTime: row.reminder_morning_time || '10:00',
    reminderNoonTime: row.reminder_noon_time || '14:00',
    reminderNightTime: row.reminder_night_time || '20:00',
  }
}

export function mapSpecialtyRow(row: DbSpecialtyRow): SpecialtyItem {
  return {
    id: row.id,
    name: row.name,
    nameBn: row.name_bn,
    description: row.description || '',
    icon: row.icon || 'StethoscopeIcon',
    popular: row.popular,
    active: row.active,
  }
}

export function mapPublicDoctor(row: DbPublicDoctorRow): Doctor {
  return {
    id: row.id,
    userId: row.user_id,
    customId: row.custom_id || undefined,
    name: row.full_name,
    nameBn: row.full_name_bn || row.full_name,
    avatarUrl: row.avatar_url || undefined,
    degrees: row.degrees,
    specialtyId: row.specialty_id || undefined,
    specialty: normalizeSpecialtyName(row.specialty),
    specialtyBn: normalizeSpecialtyNameBn(row.specialty, row.specialty_bn),
    experienceYears: row.experience_years,
    affiliation: row.affiliation,
    affiliationBn: row.affiliation_bn || row.affiliation,
    rating: Number(row.rating) || 5.0,
    reviewCount: row.review_count || 0,
    languages: row.languages || ['English', 'Bengali'],
    languagesBn: row.languages_bn || ['ইংরেজি', 'বাংলা'],
    consultationFee: row.consultation_fee,
    currency: row.currency || '৳',
    nextAvailable: row.is_online ? 'Available (Next 7 Days)' : 'By Schedule',
    nextAvailableBn: row.is_online ? 'স্লট উপলব্ধ (পরবর্তী ৭ দিন)' : 'শিডিউল অনুযায়ী',
    isOnline: row.is_online,
    gender: row.gender,
    isVerified: row.is_verified,
    status: row.status,
    bmdcRegNumber: row.bmdc_reg_number,
    about: row.about || '',
    aboutBn: row.about_bn || row.about || '',
    graceStartTime: (row.grace_start_time || '22:00').substring(0, 5),
    graceEndTime: (row.grace_end_time || '23:00').substring(0, 5),
  }
}

export function mapDoctorRow(row: DbDoctorRow): Doctor {
  return {
    id: row.id,
    userId: row.user_id,
    customId: row.custom_id || undefined,
    name: row.profiles?.full_name || 'Dr. Specialist',
    nameBn: row.profiles?.full_name_bn || row.profiles?.full_name || 'ডা. বিশেষজ্ঞ',
    avatarUrl: row.profiles?.avatar_url || undefined,
    degrees: row.degrees,
    specialtyId: row.specialty_id || undefined,
    specialty: normalizeSpecialtyName(row.specialty),
    specialtyBn: normalizeSpecialtyNameBn(row.specialty, row.specialty_bn),
    experienceYears: row.experience_years,
    affiliation: row.affiliation,
    affiliationBn: row.affiliation_bn || row.affiliation,
    rating: Number(row.rating) || 5.0,
    reviewCount: row.review_count || 0,
    languages: row.languages || ['English', 'Bengali'],
    languagesBn: row.languages_bn || ['ইংরেজি', 'বাংলা'],
    consultationFee: row.consultation_fee,
    currency: row.currency || '৳',
    nextAvailable: row.is_online ? 'Available (Next 7 Days)' : 'By Schedule',
    nextAvailableBn: row.is_online ? 'স্লট উপলব্ধ (পরবর্তী ৭ দিন)' : 'শিডিউল অনুযায়ী',
    isOnline: row.is_online,
    gender: row.gender,
    isVerified: row.is_verified,
    status: row.status,
    bmdcRegNumber: row.bmdc_reg_number,
    email: row.profiles?.email || undefined,
    phone: row.profiles?.phone || undefined,
    age: row.profiles?.age ?? undefined,
    about: row.about || '',
    aboutBn: row.about_bn || row.about || '',
    graceStartTime: (row.grace_start_time || '22:00').substring(0, 5),
    graceEndTime: (row.grace_end_time || '23:00').substring(0, 5),
  }
}

export function mapPatientRow(row: DbPatientRow): PatientProfile {
  return {
    id: row.id,
    userId: row.user_id,
    customId: row.custom_id || undefined,
    avatarUrl: row.profiles?.avatar_url || undefined,
    name: row.profiles?.full_name || row.patient_name || 'Patient',
    nameBn: row.profiles?.full_name_bn || row.profiles?.full_name || row.patient_name || 'রোগী',
    email: row.profiles?.email || '',
    phone: row.profiles?.phone || '',
    age: row.age && row.age > 0 ? row.age : row.profiles?.age ?? 0,
    gender: row.gender || 'other',
    bloodGroup: row.blood_group || '',
    address: row.address || '',
    preferredLanguage: row.profiles?.preferred_language || 'en',
    emergencyContact: {
      name: row.emergency_contact?.name || '',
      relationship: row.emergency_contact?.relationship || '',
      phone: row.emergency_contact?.phone || '',
    },
    allergies: row.allergies || [],
    chronicConditions: row.chronic_conditions || [],
    status: row.profiles?.account_status || 'active',
    joinedDate: (row.profiles?.created_at || row.created_at || '').substring(0, 10),
  }
}

export function mapAppointmentRow(row: DbAppointmentRow): Appointment {
  return {
    id: row.id,
    customId: row.custom_id || undefined,
    patientId: row.patient_id,
    patientCustomId: row.patients?.custom_id || undefined,
    patientName: row.patients?.profiles?.full_name || 'Patient',
    patientNameBn: row.patients?.profiles?.full_name_bn || row.patients?.profiles?.full_name || 'রোগী',
    patientPhone: row.patients?.profiles?.phone || '',
    doctorId: row.doctor_id,
    doctorCustomId: row.doctors?.custom_id || undefined,
    doctorName: row.doctors?.profiles?.full_name || 'Doctor',
    doctorNameBn: row.doctors?.profiles?.full_name_bn || row.doctors?.profiles?.full_name || 'ডাক্তার',
    doctorSpecialty: normalizeSpecialtyName(row.doctors?.specialty),
    doctorSpecialtyBn: normalizeSpecialtyNameBn(row.doctors?.specialty, row.doctors?.specialty_bn),
    date: row.appointment_date,
    time: row.start_time.substring(0, 5),
    durationMinutes: row.duration_minutes || 20,
    consultationFee: row.consultation_fee,
    doctorShare: row.doctor_share,
    platformFee: row.platform_fee,
    reschedulingFee: row.rescheduling_fee || 0,
    status: row.status,
    paymentStatus: row.payment_status,
    paymentExpiresAt: row.payment_expires_at || undefined,
    reasonForVisit: row.reason_for_visit,
    symptoms: row.symptoms || [],
    notes: row.clinical_notes || undefined,
    prescription: row.prescription || undefined,
    meetingRoomId: row.meeting_room_id,
    doctorInCall: Boolean(row.doctor_in_call),
    patientInCall: Boolean(row.patient_in_call),
    doctorEverJoined: Boolean(row.doctor_ever_joined),
    patientEverJoined: Boolean(row.patient_ever_joined),
    callClosed: Boolean(row.call_closed),
    callLastHeartbeatAt: row.call_last_heartbeat_at || undefined,
    callStartedAt: row.call_started_at || undefined,
    isDelayed: row.is_delayed,
    delayMinutes: row.delay_minutes,
    delayReason: row.delay_reason || undefined,
    originalDate: row.original_appointment_date || undefined,
    originalTime: row.original_start_time ? row.original_start_time.substring(0, 5) : undefined,
    delayInGracePeriod: Boolean(row.delay_in_grace_period),
    delayOverflow: Boolean(row.delay_overflow),
    delayPushedAt: row.delay_pushed_at || undefined,
    cancellationReason: row.cancellation_reason || undefined,
    cancelledAt: row.cancelled_at ? formatTimestamp(row.cancelled_at) : undefined,
    rescheduledFromId: row.rescheduled_from_id || undefined,
    createdAt: formatTimestamp(row.created_at),
  }
}

export function mapDoctorApplicationRow(app: DbDoctorApplicationRow): DoctorApplicationItem {
  return {
    id: app.id,
    userId: app.user_id,
    fullName: app.full_name,
    fullNameBn: app.full_name_bn || app.full_name,
    email: app.email,
    phone: app.phone || '',
    bmdcRegNumber: app.bmdc_reg_number,
    nidNumber: app.nid_number || undefined,
    degrees: app.degrees,
    specialty: normalizeSpecialtyName(app.specialty),
    affiliation: app.affiliation,
    gender: app.gender,
    consultationFee: app.consultation_fee,
    documents: Array.isArray(app.documents) ? app.documents : [],
    status: app.status,
    rejectionReason: app.rejection_reason || undefined,
    infoRequestMessage: app.info_request_message || undefined,
    infoRequestedAt: app.info_requested_at ? formatTimestamp(app.info_requested_at) : undefined,
    applicantResponse: app.applicant_response || undefined,
    resubmittedAt: app.resubmitted_at ? formatTimestamp(app.resubmitted_at) : undefined,
    adminNotes: app.admin_notes || undefined,
    reviewedBy: app.reviewed_by || undefined,
    reviewedAt: app.reviewed_at ? formatTimestamp(app.reviewed_at) : undefined,
    createdAt: formatTimestamp(app.created_at),
  }
}

export function buildEmptyWeekSchedule(doctorId?: string): DoctorScheduleDay[] {
  return WEEKDAYS_ORDERED.map((day) => ({
    doctorId,
    day,
    isAvailable: false,
    intervals: [],
    slotDurationMinutes: 20,
  }))
}

export function groupSchedulesByDoctor(rows: DbDoctorScheduleRow[]): Record<string, DoctorScheduleDay[]> {
  const grouped: Record<string, DoctorScheduleDay[]> = {}
  for (const row of rows) {
    if (!grouped[row.doctor_id]) {
      grouped[row.doctor_id] = buildEmptyWeekSchedule(row.doctor_id)
    }
    const idx = grouped[row.doctor_id].findIndex((d) => d.day === row.day_of_week)
    const mappedDay: DoctorScheduleDay = {
      id: row.id,
      doctorId: row.doctor_id,
      day: row.day_of_week,
      isAvailable: row.is_available,
      intervals: Array.isArray(row.intervals) ? row.intervals : [],
      slotDurationMinutes: row.slot_duration_minutes || 20,
    }
    if (idx >= 0) grouped[row.doctor_id][idx] = mappedDay
    else grouped[row.doctor_id].push(mappedDay)
  }
  return grouped
}

export function mapBlackoutRow(b: DbBlackoutDateRow): BlackoutDate {
  return {
    id: b.id,
    doctorId: b.doctor_id,
    date: b.date,
    reason: b.reason,
    reasonBn: b.reason_bn || b.reason,
  }
}

export function mapReviewRow(r: DbReviewRow): ReviewItem {
  return {
    id: r.id,
    customId: r.custom_id || undefined,
    appointmentId: r.appointment_id,
    appointmentCustomId: r.appointments?.custom_id || undefined,
    patientId: r.patient_id,
    patientName: r.patients?.profiles?.full_name || 'Verified Patient',
    doctorId: r.doctor_id,
    doctorName: r.doctors?.profiles?.full_name || 'Doctor',
    rating: r.rating,
    comment: r.comment,
    commentBn: r.comment_bn || undefined,
    date: (r.created_at || '').substring(0, 10),
    status: r.status,
    response: r.doctor_response || undefined,
  }
}

export function mapPaymentRow(t: DbPaymentRow): Transaction {
  return {
    id: t.id,
    customId: t.custom_id || undefined,
    appointmentId: t.appointment_id,
    appointmentCustomId: t.appointments?.custom_id || undefined,
    patientId: t.patient_id,
    patientName: t.patients?.profiles?.full_name || 'Patient',
    doctorId: t.doctor_id,
    doctorName: t.doctors?.profiles?.full_name || 'Doctor',
    eventType: t.event_type,
    totalAmount: t.amount,
    doctorShare: t.doctor_share,
    platformFee: t.platform_fee,
    paymentMethod: t.payment_method,
    transactionReference: t.transaction_reference || undefined,
    status: t.status,
    date: formatTimestamp(t.created_at),
    refundReason: t.refund_reason || undefined,
  }
}

export function mapNotificationRow(n: DbNotificationRow): NotificationItem {
  return {
    id: n.id,
    recipientRole: n.recipient_role,
    recipientId: n.recipient_id,
    title: n.title,
    titleBn: n.title_bn || n.title,
    message: n.message,
    messageBn: n.message_bn || n.message,
    timestamp: formatTimestamp(n.created_at),
    read: n.read,
    category: n.category,
    link: n.link || undefined,
  }
}

export function mapDisputeRow(d: DbDisputeRow): DisputeItem {
  return {
    id: d.id,
    customId: d.custom_id || undefined,
    appointmentId: d.appointment_id,
    appointmentCustomId: d.appointments?.custom_id || undefined,
    patientId: d.patient_id,
    patientName: d.patients?.profiles?.full_name || 'Patient',
    doctorId: d.doctor_id,
    doctorName: d.doctors?.profiles?.full_name || 'Doctor',
    reason: d.reason,
    status: d.status,
    createdAt: formatTimestamp(d.created_at),
    resolutionNotes: d.resolution_notes || undefined,
    refundGranted: d.refund_granted,
  }
}

export function mapAuditSessionRow(s: DbAuditSessionRow): AuditSession {
  return {
    id: s.id,
    customId: s.custom_id || undefined,
    appointmentId: s.appointment_id,
    appointmentCustomId: s.appointments?.custom_id || undefined,
    doctorName: s.doctor_name,
    patientName: s.patient_name,
    startTime: s.start_time,
    durationMinutes: s.duration_minutes,
    status: s.status,
    verifiedStatus: s.verified_status === 'VERIFIED' ? 'VERIFIED' : 'UNVERIFIED',
    encryption: s.encryption,
  }
}

export function mapMedicalRecordRow(rec: DbMedicalRecordRow): MedicalRecordItem {
  return {
    id: rec.id,
    customId: rec.custom_id || undefined,
    patientId: rec.patient_id,
    doctorId: rec.doctor_id || undefined,
    appointmentId: rec.appointment_id || undefined,
    appointmentCustomId: rec.appointments?.custom_id || undefined,
    title: rec.title,
    titleBn: rec.title_bn || rec.title,
    type: rec.type,
    doctorName: rec.doctor_name || 'MeetDoc Clinician',
    date: rec.record_date,
    fileName: rec.file_name,
    fileSize: rec.file_size || '—',
    fileUrl: rec.file_url || undefined,
    interpretation: rec.interpretation
      ? {
          summary: rec.interpretation.summary || '',
          summaryBn: rec.interpretation.summaryBn || rec.interpretation.summary || '',
          findings: rec.interpretation.findings || [],
          findingsBn: rec.interpretation.findingsBn || rec.interpretation.findings || [],
          medicines: (rec.interpretation.medicines || []).map((m) => ({
            name: m.name,
            dosage: m.dosage,
            frequency: m.frequency,
            instructions: m.instructions,
            instructionsBn: m.instructionsBn || m.instructions,
          })),
        }
      : undefined,
  }
}

export function mapAuditLogRow(log: DbAuditLogRow): AuditLogItem {
  return {
    id: log.id,
    customId: log.custom_id || undefined,
    action: log.action,
    actorId: log.actor_id || undefined,
    actorName: log.actor_name,
    actorRole: log.actor_role,
    target: log.target,
    details: log.details,
    status: log.status,
    timestamp: formatTimestamp(log.created_at),
  }
}

export function mapMedicationReminderRow(row: DbMedicationReminderRow): MedicationReminderItem {
  return {
    id: row.id,
    appointmentId: row.appointment_id,
    patientId: row.patient_id,
    patientUserId: row.patient_user_id,
    doctorId: row.doctor_id || undefined,
    doctorName: row.doctor_name || 'Doctor',
    medicineName: row.medicine_name,
    dosage: row.dosage || '',
    frequency: row.frequency || '1+0+1',
    instructions: row.instructions || '',
    instructionsBn: row.instructions_bn || undefined,
    morningDose: Boolean(row.morning_dose),
    noonDose: Boolean(row.noon_dose),
    nightDose: Boolean(row.night_dose),
    morningTime: row.morning_time || '10:00',
    noonTime: row.noon_time || '14:00',
    nightTime: row.night_time || '20:00',
    startDate: row.start_date,
    durationDays: Number(row.duration_days) || 7,
    endDate: row.end_date,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
  }
}
