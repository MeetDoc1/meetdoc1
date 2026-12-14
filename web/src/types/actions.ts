import type { DoctorCredentialDocType, DoctorCredentialDocument } from './models'
import type { DbDoctorGender } from './database'

export interface ActionResult {
  success: boolean
  error?: string
  message?: string
}

export interface BookAppointmentResult extends ActionResult {
  appointmentId?: string
  customId?: string
  paymentStatus?: 'PAID' | 'PENDING'
  paymentNotice?: string
}

export interface CancelAppointmentResult extends ActionResult {
  refundType?: 'full' | 'partial' | 'forfeited'
  refundAmount?: number
}

export interface DelayAppointmentsResult extends ActionResult {
  delayedCount: number
  conflictCount: number
  message: string
}

export interface CreateDoctorPayload {
  email: string
  password: string
  fullName: string
  fullNameBn?: string
  bmdcRegNumber: string
  degrees: string
  specialty: string
  consultationFee: number
  affiliation: string
  gender: DbDoctorGender
}

export interface DoctorCredentialFileInput {
  type: DoctorCredentialDocType
  label: string
  file: File
}

export interface DoctorSignUpPayload {
  email: string
  password: string
  fullName: string
  fullNameBn?: string
  phone?: string
  bmdcRegNumber: string
  nidNumber?: string
  specialty: string
  degrees?: string
  affiliation?: string
  gender?: DbDoctorGender
  consultationFee?: number
  preferredLanguage?: 'en' | 'bn'
  credentialFiles?: DoctorCredentialFileInput[]
}

export interface UpdateDoctorApplicationPayload {
  fullName?: string
  fullNameBn?: string
  phone?: string
  bmdcRegNumber?: string
  nidNumber?: string
  degrees?: string
  specialty?: string
  affiliation?: string
  gender?: DbDoctorGender
  consultationFee?: number
  adminNotes?: string
  existingDocuments?: DoctorCredentialDocument[]
  newCredentialFiles?: DoctorCredentialFileInput[]
}

export interface DoctorAccountSignUpPayload {
  email: string
  password: string
  fullName: string
  phone?: string
  preferredLanguage?: 'en' | 'bn'
}

export interface DoctorOnboardingPayload {
  fullName: string
  fullNameBn?: string
  phone?: string
  bmdcRegNumber: string
  nidNumber: string
  specialty: string
  degrees: string
  affiliation?: string
  gender?: DbDoctorGender
  consultationFee?: number
  credentialFiles: DoctorCredentialFileInput[]
}

export interface ResubmitDoctorApplicationPayload {
  applicationId: string
  userId: string
  applicantResponse: string
  phone?: string
  bmdcRegNumber?: string
  nidNumber?: string
  degrees?: string
  specialty?: string
  affiliation?: string
  existingDocuments: DoctorCredentialDocument[]
  newCredentialFiles?: DoctorCredentialFileInput[]
}

export type AccountPortal = 'patient' | 'doctor' | 'doctor_pending' | 'admin' | null
