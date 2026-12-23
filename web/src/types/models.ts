export type Role = 'patient' | 'doctor' | 'admin'

export interface AuthUserProfile {
  id: string
  fullName: string
  fullNameBn: string
  email: string
  phone: string
  avatarUrl?: string
  age?: number
  role: Role
  accountStatus: 'active' | 'suspended' | 'inactive'
  preferredLanguage: 'en' | 'bn'
  medicationRemindersEnabled?: boolean
  reminderMorningTime?: string
  reminderNoonTime?: string
  reminderNightTime?: string
}

export interface MedicationReminderItem {
  id: string
  appointmentId: string
  patientId: string
  patientUserId: string
  doctorId?: string
  doctorName: string
  medicineName: string
  dosage: string
  frequency: string
  instructions: string
  instructionsBn?: string
  morningDose: boolean
  noonDose: boolean
  nightDose: boolean
  morningTime: string
  noonTime: string
  nightTime: string
  startDate: string
  durationDays: number
  endDate: string
  isActive: boolean
  createdAt: string
}

export interface SpecialtyItem {
  id: string
  name: string
  nameBn: string
  description: string
  icon: string
  popular: boolean
  active: boolean
}

export interface PatientProfile {
  /** PostgreSQL public.patients.id UUID */
  id: string
  /** Linked public.profiles.id UUID */
  userId?: string
  /** Optional human-readable code e.g. 'pat-101' */
  customId?: string
  avatarUrl?: string
  name: string
  nameBn: string
  email: string
  phone: string
  age: number
  gender: 'male' | 'female' | 'other'
  bloodGroup: string
  address: string
  preferredLanguage: 'en' | 'bn'
  emergencyContact: {
    name: string
    relationship: string
    phone: string
  }
  allergies: string[]
  chronicConditions: string[]
  status: 'active' | 'suspended' | 'inactive'
  joinedDate: string
}

export type AppointmentStatus =
  | 'PENDING'
  | 'UPCOMING'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'RESCHEDULED'
  | 'NO_SHOW'

export type PaymentStatus = 'PAID' | 'REFUNDED' | 'CREDITED' | 'PENDING' | 'FAILED'

export interface Appointment {
  /** PostgreSQL public.appointments.id UUID */
  id: string
  /** Optional human-readable code e.g. 'APT-8401' */
  customId?: string
  patientId: string
  patientCustomId?: string
  patientName: string
  patientNameBn: string
  patientPhone: string
  doctorId: string
  doctorCustomId?: string
  doctorName: string
  doctorNameBn: string
  doctorSpecialty: string
  doctorSpecialtyBn: string
  date: string // YYYY-MM-DD
  time: string // HH:mm
  durationMinutes: number
  consultationFee: number
  doctorShare: number
  platformFee: number
  reschedulingFee?: number
  status: AppointmentStatus
  paymentStatus: PaymentStatus
  paymentExpiresAt?: string
  reasonForVisit: string
  symptoms?: string[]
  notes?: string
  prescription?: {
    diagnosis: string
    medicines: Array<{
      name: string
      dosage: string
      frequency: string
      duration: string
      instructions: string
      instructionsBn?: string
    }>
    advice: string
    followUpDate?: string
  }
  createdAt: string
  cancelledAt?: string
  cancellationReason?: string
  rescheduledFromId?: string
  meetingRoomId: string
  doctorInCall?: boolean
  patientInCall?: boolean
  doctorEverJoined?: boolean
  patientEverJoined?: boolean
  callClosed?: boolean
  callLastHeartbeatAt?: string
  callStartedAt?: string
  isDelayed?: boolean
  delayMinutes?: number
  delayReason?: string
  originalDate?: string
  originalTime?: string
  delayInGracePeriod?: boolean
  delayOverflow?: boolean
  delayPushedAt?: string
}

export interface TimeInterval {
  id?: string
  startTime: string // "HH:mm"
  endTime: string   // "HH:mm"
}

export interface DoctorScheduleDay {
  id?: string
  doctorId?: string
  day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday'
  isAvailable: boolean
  intervals: TimeInterval[]
  startTime?: string
  endTime?: string
  slotDurationMinutes?: number // 20
}

export interface BlackoutDate {
  id: string
  doctorId: string
  date: string // YYYY-MM-DD
  reason: string
  reasonBn?: string
}

export interface Transaction {
  id: string
  customId?: string
  appointmentId: string
  appointmentCustomId?: string
  patientId: string
  patientName: string
  doctorId: string
  doctorName: string
  eventType?: 'INITIAL_BOOKING' | 'RESCHEDULING_FEE' | 'PARTIAL_REFUND' | 'FULL_REFUND' | 'DISPUTE_REFUND'
  totalAmount: number
  doctorShare: number
  platformFee: number
  paymentMethod: 'bKash' | 'Nagad' | 'Visa/Mastercard' | 'Bank Transfer' | 'Demo Credit' | 'Escrow Refund'
  transactionReference?: string
  status: PaymentStatus
  date: string
  refundReason?: string
  refundedAt?: string
}

export interface NotificationItem {
  id: string
  recipientRole: Role
  recipientId: string
  title: string
  titleBn: string
  message: string
  messageBn: string
  timestamp: string
  read: boolean
  category: 'appointment' | 'reschedule' | 'cancellation' | 'refund' | 'reminder' | 'system'
  link?: string
}

export interface ReviewItem {
  id: string
  customId?: string
  appointmentId: string
  appointmentCustomId?: string
  patientId: string
  patientName: string
  doctorId: string
  doctorName: string
  rating: number
  comment: string
  commentBn?: string
  date: string
  status: 'visible' | 'hidden' | 'under_review'
  response?: string
}

export interface DisputeItem {
  id: string
  customId?: string
  appointmentId: string
  appointmentCustomId?: string
  patientId: string
  patientName: string
  doctorId: string
  doctorName: string
  reason: string
  status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED' | 'REJECTED'
  createdAt: string
  resolutionNotes?: string
  refundGranted?: boolean
}

export interface AuditSession {
  id: string
  customId?: string
  appointmentId: string
  appointmentCustomId?: string
  doctorName: string
  patientName: string
  startTime: string
  durationMinutes: number
  status: 'ACTIVE' | 'ENDED' | 'PENDING'
  verifiedStatus: 'VERIFIED' | 'UNVERIFIED'
  encryption: string
}

export interface AuditLogItem {
  id: string
  customId?: string
  action: string
  actorId?: string
  actorName: string
  actorRole: string
  target: string
  details?: Record<string, unknown> | null
  status: string
  timestamp: string
}

export interface CallScreenshotRecord {
  id: string
  appointmentId: string
  meetingRoomId: string
  appointmentCustomId?: string
  doctorName: string
  patientName: string
  capturedByRole: 'doctor' | 'patient' | 'admin'
  presentParticipants: string
  doctorPresent: boolean
  patientPresent: boolean
  elapsedSeconds: number
  storagePath: string
  captureSource: string
  capturedDate: string
  capturedAt: string
  expiresAt: string
}

export interface CallAudioRecord {
  id: string
  appointmentId: string
  meetingRoomId: string
  appointmentCustomId?: string
  doctorName: string
  patientName: string
  recordedByRole: 'doctor' | 'patient'
  durationSeconds: number
  sizeBytes: number
  bitrateBps: number
  mimeType: string
  storagePath: string
  recordedDate: string
  recordedAt: string
  expiresAt: string
  /** Optional in-memory object URL fallback when offline or before Supabase migration 27 is applied */
  localPreviewUrl?: string
}

export interface MedicalRecordItem {
  id: string
  customId?: string
  patientId: string
  doctorId?: string
  appointmentId?: string
  appointmentCustomId?: string
  title: string
  titleBn: string
  type: 'Prescription' | 'Lab Report' | 'Imaging' | 'Clinical Summary'
  doctorName: string
  date: string
  fileName: string
  fileSize: string
  fileUrl?: string
  interpretation?: {
    summary: string
    summaryBn: string
    findings: string[]
    findingsBn: string[]
    medicines: Array<{
      name: string
      dosage: string
      frequency: string
      instructions: string
      instructionsBn: string
    }>
  }
}

export type DoctorApplicationStatus = 'PENDING' | 'INFO_REQUESTED' | 'APPROVED' | 'REJECTED'

export type DoctorCredentialDocType = 'bmdc_certificate' | 'nid' | 'medical_degree' | 'other'

export interface DoctorCredentialDocument {
  type: DoctorCredentialDocType
  label: string
  fileName: string
  fileSize: string
  storagePath: string
  uploadedAt: string
}

export interface DoctorApplicationItem {
  id: string
  userId: string
  fullName: string
  fullNameBn: string
  email: string
  phone: string
  bmdcRegNumber: string
  nidNumber?: string
  degrees: string
  specialty: string
  affiliation: string
  gender: 'male' | 'female'
  consultationFee: number
  documents: DoctorCredentialDocument[]
  status: DoctorApplicationStatus
  rejectionReason?: string
  infoRequestMessage?: string
  infoRequestedAt?: string
  applicantResponse?: string
  resubmittedAt?: string
  adminNotes?: string
  reviewedBy?: string
  reviewedAt?: string
  createdAt: string
}
