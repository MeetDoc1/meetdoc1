/**
 * Shared MeetDoc Supabase PostgreSQL Data Contract
 * Matches supabase/migrations/01_schema.sql through 06_integration_fixes.sql.
 * Both Web (TypeScript) and Mobile (Dart) mirror these exact table columns,
 * enum values, and RPC parameter signatures.
 */

export type DbRole = 'patient' | 'doctor' | 'admin'
export type DbAccountStatus = 'active' | 'suspended' | 'inactive'
export type DbLanguage = 'en' | 'bn'
export type DbGender = 'male' | 'female' | 'other'
export type DbDoctorGender = 'male' | 'female'
export type DbBloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-'
export type DbDayOfWeek =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday'
export type DbAppointmentStatus =
  | 'PENDING'
  | 'UPCOMING'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'RESCHEDULED'
  | 'NO_SHOW'
export type DbPaymentStatus = 'PENDING' | 'PAID' | 'REFUNDED' | 'CREDITED'
export type DbPaymentLedgerStatus = 'PENDING' | 'PAID' | 'REFUNDED' | 'FAILED'
export type DbPaymentMethod =
  | 'bKash'
  | 'Nagad'
  | 'Visa/Mastercard'
  | 'Bank Transfer'
  | 'Demo Credit'
  | 'Escrow Refund'
export type DbPaymentEventType =
  | 'INITIAL_BOOKING'
  | 'RESCHEDULING_FEE'
  | 'PARTIAL_REFUND'
  | 'FULL_REFUND'
  | 'DISPUTE_REFUND'
export type DbReviewStatus = 'visible' | 'hidden' | 'under_review'
export type DbDisputeStatus = 'OPEN' | 'INVESTIGATING' | 'RESOLVED' | 'REJECTED'
export type DbMedicalRecordType =
  | 'Prescription'
  | 'Lab Report'
  | 'Imaging'
  | 'Clinical Summary'
export type DbNotificationCategory =
  | 'appointment'
  | 'reschedule'
  | 'cancellation'
  | 'refund'
  | 'reminder'
  | 'system'
export type DbAuditSessionStatus = 'PENDING' | 'ACTIVE' | 'ENDED'
export type DbDoctorApplicationStatus = 'PENDING' | 'INFO_REQUESTED' | 'APPROVED' | 'REJECTED'
export type DbDoctorCredentialDocType = 'bmdc_certificate' | 'nid' | 'medical_degree' | 'other'

export interface DbDoctorCredentialDocument {
  type: DbDoctorCredentialDocType
  label: string
  fileName: string
  fileSize: string
  storagePath: string
  uploadedAt: string
}

export interface DbTimeInterval {
  startTime: string
  endTime: string
}

export interface DbEmergencyContact {
  name?: string
  relationship?: string
  phone?: string
}

export interface DbPrescriptionMedicine {
  name: string
  dosage: string
  frequency: string
  duration: string
  instructions: string
  instructionsBn?: string
}

export interface DbPrescription {
  diagnosis: string
  advice: string
  followUpDate?: string
  medicines: DbPrescriptionMedicine[]
}

export interface DbRecordInterpretation {
  summary?: string
  summaryBn?: string
  findings?: string[]
  findingsBn?: string[]
  medicines?: Array<{
    name: string
    dosage: string
    frequency: string
    instructions: string
    instructionsBn?: string
  }>
}

export interface DbProfileRow {
  id: string
  full_name: string
  full_name_bn: string | null
  email: string
  phone: string | null
  avatar_url: string | null
  age: number | null
  role: DbRole
  account_status: DbAccountStatus
  preferred_language: DbLanguage
  medication_reminders_enabled?: boolean
  reminder_morning_time?: string
  reminder_noon_time?: string
  reminder_night_time?: string
  created_at: string
  updated_at: string
}

export interface DbMedicationReminderRow {
  id: string
  appointment_id: string
  patient_id: string
  patient_user_id: string
  doctor_id: string | null
  doctor_name: string
  medicine_name: string
  dosage: string
  frequency: string
  instructions: string
  instructions_bn: string | null
  morning_dose: boolean
  noon_dose: boolean
  night_dose: boolean
  morning_time: string
  noon_time: string
  night_time: string
  start_date: string
  duration_days: number
  end_date: string
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface DbSpecialtyRow {
  id: string
  name: string
  name_bn: string
  description: string | null
  icon: string | null
  popular: boolean
  active: boolean
  created_at: string
}

export interface DbPatientRow {
  id: string
  user_id: string
  patient_name: string | null
  custom_id: string | null
  date_of_birth: string | null
  age: number | null
  gender: DbGender | null
  blood_group: DbBloodGroup | null
  address: string | null
  emergency_contact: DbEmergencyContact | null
  allergies: string[] | null
  chronic_conditions: string[] | null
  created_at: string
  updated_at: string
  profiles?: Pick<
    DbProfileRow,
    'id' | 'full_name' | 'full_name_bn' | 'email' | 'phone' | 'avatar_url' | 'age' | 'account_status' | 'preferred_language' | 'created_at'
  > | null
}

export interface DbDoctorRow {
  id: string
  user_id: string
  custom_id: string | null
  degrees: string
  specialty_id: string | null
  specialty: string
  specialty_bn: string | null
  experience_years: number
  affiliation: string
  affiliation_bn: string | null
  rating: number | string
  review_count: number
  languages: string[] | null
  languages_bn: string[] | null
  consultation_fee: number
  currency: string
  is_online: boolean
  is_verified: boolean
  status: DbAccountStatus
  bmdc_reg_number: string
  about: string | null
  about_bn: string | null
  gender: DbDoctorGender
  grace_start_time?: string | null
  grace_end_time?: string | null
  created_at?: string
  updated_at?: string
  profiles?: Pick<
    DbProfileRow,
    'id' | 'full_name' | 'full_name_bn' | 'email' | 'phone' | 'avatar_url' | 'age'
  > | null
}

export interface DbPublicDoctorRow {
  id: string
  user_id: string
  custom_id: string | null
  full_name: string
  full_name_bn: string | null
  avatar_url: string | null
  degrees: string
  specialty_id: string | null
  specialty: string
  specialty_bn: string | null
  experience_years: number
  affiliation: string
  affiliation_bn: string | null
  rating: number | string
  review_count: number
  languages: string[] | null
  languages_bn: string[] | null
  consultation_fee: number
  currency: string
  is_online: boolean
  is_verified: boolean
  status: DbAccountStatus
  bmdc_reg_number: string
  about: string | null
  about_bn: string | null
  gender: DbDoctorGender
  grace_start_time?: string | null
  grace_end_time?: string | null
}

export interface DbDoctorScheduleRow {
  id: string
  doctor_id: string
  day_of_week: DbDayOfWeek
  is_available: boolean
  slot_duration_minutes: number
  intervals: DbTimeInterval[] | null
  created_at: string
  updated_at: string
}

export interface DbBlackoutDateRow {
  id: string
  doctor_id: string
  date: string
  reason: string
  reason_bn: string | null
  created_at: string
}

export interface DbAppointmentRow {
  id: string
  custom_id: string | null
  patient_id: string
  doctor_id: string
  appointment_date: string
  start_time: string
  end_time: string
  duration_minutes: number
  consultation_fee: number
  doctor_share: number
  platform_fee: number
  rescheduling_fee: number
  status: DbAppointmentStatus
  payment_status: DbPaymentStatus
  payment_expires_at?: string | null
  reason_for_visit: string
  symptoms: string[] | null
  clinical_notes: string | null
  prescription: DbPrescription | null
  meeting_room_id: string
  doctor_in_call?: boolean
  patient_in_call?: boolean
  doctor_ever_joined?: boolean
  patient_ever_joined?: boolean
  call_closed?: boolean
  call_last_heartbeat_at?: string | null
  call_started_at?: string | null
  is_delayed: boolean
  delay_minutes: number
  delay_reason: string | null
  original_appointment_date?: string | null
  original_start_time?: string | null
  delay_in_grace_period?: boolean
  delay_overflow?: boolean
  delay_pushed_at?: string | null
  cancellation_reason: string | null
  cancelled_at: string | null
  cancelled_by_role: DbRole | null
  rescheduled_from_id: string | null
  created_at: string
  updated_at: string
  patients?: {
    id: string
    custom_id: string | null
    profiles?: {
      full_name: string
      full_name_bn: string | null
      phone: string | null
    } | null
  } | null
  doctors?: {
    id: string
    custom_id: string | null
    specialty: string
    specialty_bn: string | null
    profiles?: {
      full_name: string
      full_name_bn: string | null
    } | null
  } | null
}

export interface DbPaymentRow {
  id: string
  custom_id: string | null
  appointment_id: string
  patient_id: string
  doctor_id: string
  event_type: DbPaymentEventType
  amount: number
  doctor_share: number
  platform_fee: number
  payment_method: DbPaymentMethod
  transaction_reference: string | null
  status: DbPaymentLedgerStatus
  refund_reason: string | null
  created_at: string
  appointments?: { custom_id: string | null } | null
  patients?: { profiles?: { full_name: string } | null } | null
  doctors?: { profiles?: { full_name: string } | null } | null
}

export interface DbReviewRow {
  id: string
  custom_id: string | null
  appointment_id: string
  patient_id: string
  doctor_id: string
  rating: number
  comment: string
  comment_bn: string | null
  doctor_response: string | null
  status: DbReviewStatus
  created_at: string
  appointments?: { custom_id: string | null } | null
  patients?: { profiles?: { full_name: string } | null } | null
  doctors?: { profiles?: { full_name: string } | null } | null
}

export interface DbDisputeRow {
  id: string
  custom_id: string | null
  appointment_id: string
  patient_id: string
  doctor_id: string
  reason: string
  status: DbDisputeStatus
  resolution_notes: string | null
  refund_granted: boolean
  created_at: string
  updated_at: string
  appointments?: { custom_id: string | null } | null
  patients?: { profiles?: { full_name: string } | null } | null
  doctors?: { profiles?: { full_name: string } | null } | null
}

export interface DbMedicalRecordRow {
  id: string
  custom_id: string | null
  patient_id: string
  doctor_id: string | null
  appointment_id: string | null
  title: string
  title_bn: string | null
  type: DbMedicalRecordType
  doctor_name: string | null
  record_date: string
  file_name: string
  file_size: string | null
  file_url: string | null
  interpretation: DbRecordInterpretation | null
  created_at: string
  appointments?: { custom_id: string | null } | null
}

export interface DbNotificationRow {
  id: string
  recipient_role: DbRole
  recipient_id: string
  title: string
  title_bn: string
  message: string
  message_bn: string
  read: boolean
  category: DbNotificationCategory
  link: string | null
  created_at: string
}

export interface DbAuditLogRow {
  id: string
  custom_id?: string | null
  action: string
  actor_id: string | null
  actor_name: string
  actor_role: string
  target: string
  details: Record<string, unknown> | null
  status: string
  created_at: string
}

export interface DbAuditSessionRow {
  id: string
  custom_id: string | null
  appointment_id: string
  doctor_name: string
  patient_name: string
  start_time: string
  duration_minutes: number
  status: DbAuditSessionStatus
  verified_status: string
  encryption: string
  created_at: string
  appointments?: { custom_id: string | null } | null
}

export interface DbCallScreenshotRow {
  id: string
  appointment_id: string
  meeting_room_id: string
  appointment_custom_id: string | null
  doctor_name: string
  patient_name: string
  captured_by_role: 'doctor' | 'patient'
  captured_by_user_id: string
  present_participants: string
  doctor_present: boolean
  patient_present: boolean
  elapsed_seconds: number
  storage_path: string
  capture_source: string
  captured_date: string
  captured_at: string
  expires_at: string
}

export interface DbDoctorApplicationRow {
  id: string
  user_id: string
  full_name: string
  full_name_bn: string | null
  email: string
  phone: string | null
  bmdc_reg_number: string
  nid_number: string | null
  degrees: string
  specialty: string
  affiliation: string
  gender: DbDoctorGender
  consultation_fee: number
  documents: DbDoctorCredentialDocument[] | null
  status: DbDoctorApplicationStatus
  rejection_reason: string | null
  info_request_message: string | null
  info_requested_at: string | null
  applicant_response: string | null
  resubmitted_at: string | null
  admin_notes: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
  updated_at: string
}

export interface DbBookedSlotRow {
  appointment_date: string
  start_time: string
  end_time: string
}

/** Exact RPC parameter contracts shared between Web and Mobile */
export interface RpcBookAppointmentParams {
  p_doctor_id: string
  p_date: string
  p_start_time: string
  p_reason: string
  p_symptoms: string[]
  p_payment_method: DbPaymentMethod
  p_payment_reference: string | null
}

export interface RpcRescheduleAppointmentParams {
  p_appointment_id: string
  p_new_date: string
  p_new_start_time: string
}

export interface RpcCancelAppointmentParams {
  p_appointment_id: string
  p_reason: string
}

export interface RpcDoctorDelayParams {
  p_appointment_ids: string[]
  p_delay_minutes: number
  p_reason: string
}

export interface RpcCompleteConsultationParams {
  p_appointment_id: string
  p_clinical_notes: string
  p_prescription: DbPrescription
}

export interface RpcSubmitReviewParams {
  p_appointment_id: string
  p_rating: number
  p_comment: string
  p_comment_bn: string
}

export interface RpcAdminCreateDoctorParams {
  p_email: string
  p_password: string
  p_full_name: string
  p_full_name_bn: string
  p_bmdc_reg_number: string
  p_degrees: string
  p_specialty: string
  p_consultation_fee: number
  p_affiliation: string
  p_gender: DbDoctorGender
}

export interface RpcSubmitDoctorApplicationParams {
  p_user_id: string
  p_email: string
  p_full_name: string
  p_bmdc_reg_number: string
  p_specialty: string
  p_phone: string | null
  p_degrees: string
  p_affiliation: string
  p_gender: DbDoctorGender
  p_consultation_fee: number
  p_full_name_bn: string | null
  p_nid_number: string | null
  p_documents: DbDoctorCredentialDocument[]
}

export interface RpcAdminApproveDoctorApplicationParams {
  p_application_id: string
  p_consultation_fee: number | null
}

export interface RpcAdminRejectDoctorApplicationParams {
  p_application_id: string
  p_reason: string | null
}

export interface RpcAdminRequestMoreInfoParams {
  p_application_id: string
  p_message: string
}

export interface RpcAdminUpdateDoctorApplicationParams {
  p_application_id: string
  p_full_name?: string | null
  p_full_name_bn?: string | null
  p_phone?: string | null
  p_bmdc_reg_number?: string | null
  p_nid_number?: string | null
  p_degrees?: string | null
  p_specialty?: string | null
  p_affiliation?: string | null
  p_gender?: DbDoctorGender | null
  p_consultation_fee?: number | null
  p_admin_notes?: string | null
  p_documents?: DbDoctorCredentialDocument[] | null
}

export interface RpcResubmitDoctorApplicationParams {
  p_application_id: string
  p_applicant_response: string | null
  p_phone: string | null
  p_bmdc_reg_number: string | null
  p_nid_number: string | null
  p_degrees: string | null
  p_specialty: string | null
  p_affiliation: string | null
  p_documents: DbDoctorCredentialDocument[] | null
}
