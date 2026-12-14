import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react'
import type { Session } from '@supabase/supabase-js'
import type {
  Role,
  AuthUserProfile,
  SpecialtyItem,
  PatientProfile,
  Appointment,
  AppointmentStatus,
  DoctorScheduleDay,
  BlackoutDate,
  Transaction,
  NotificationItem,
  ReviewItem,
  DisputeItem,
  AuditSession,
  AuditLogItem,
  MedicalRecordItem,
  CallScreenshotRecord,
  DoctorApplicationItem,
  DoctorCredentialDocument,
  DoctorCredentialDocType,
} from '../types/models'
import type { Doctor } from '../types/doctor'
import {
  normalizeSpecialtyName,
  normalizeSpecialtyNameBn,
  resolveSpecialtyOptions,
} from '../constants/specialties'
import type {
  DbProfileRow,
  DbSpecialtyRow,
  DbPatientRow,
  DbDoctorRow,
  DbPublicDoctorRow,
  DbDoctorScheduleRow,
  DbBlackoutDateRow,
  DbAppointmentRow,
  DbPaymentRow,
  DbReviewRow,
  DbDisputeRow,
  DbMedicalRecordRow,
  DbNotificationRow,
  DbAuditLogRow,
  DbAuditSessionRow,
  DbDoctorApplicationRow,
  DbBookedSlotRow,
  DbCallScreenshotRow,
  DbPaymentMethod,
  DbMedicalRecordType,
  DbDayOfWeek,
  DbDoctorGender,
  DbPrescription,
  RpcSubmitDoctorApplicationParams,
} from '../types/database'
import { supabase, isSupabaseConfigured, getClinicDateIso } from '../lib/supabase'
import {
  uploadAvatarFile,
  uploadMedicalVaultFile,
  createMedicalVaultSignedUrl,
  deleteMedicalVaultFile,
  uploadDoctorCredentialFile,
  createDoctorCredentialSignedUrl,
  uploadCallScreenshotJpg,
  createCallScreenshotSignedUrl,
  CALL_SCREENSHOTS_BUCKET,
} from '../lib/storage'
import {
  describePresentParticipants,
  getClinicDateIso as getClinicScreenshotDateIso,
} from '../utils/callScreenshot'
import { initiatePayment } from '../lib/paymentGateway'
import {
  formatAuthErrorMessage,
  normalizeEmail,
  validateEmailAddress,
} from '../utils/emailValidation'

const WEEKDAYS_ORDERED: DbDayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]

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

interface AppContextType {
  // Supabase & Auth state
  isSupabaseReady: boolean
  session: Session | null
  authUser: AuthUserProfile | null
  isAuthenticated: boolean
  authLoading: boolean
  dataLoading: boolean
  dataError: string | null

  // Role & active authenticated entities
  accountPortal: AccountPortal
  currentRole: Role
  currentPatient: PatientProfile | null
  currentDoctor: Doctor | null
  myDoctorApplication: DoctorApplicationItem | null
  applicantNotifications: NotificationItem[]

  // Auth Actions
  signIn: (
    email: string,
    password: string,
    preferredRole?: 'patient' | 'doctor'
  ) => Promise<{
    success: boolean
    role?: Role
    error?: string
    needsDoctorOnboarding?: boolean
    infoRequestedApplication?: DoctorApplicationItem
  }>
  signInWithGoogle: (
    redirectPath?: string | null,
    preferredRole?: 'patient' | 'doctor'
  ) => Promise<{ success: boolean; error?: string }>
  signUpPatient: (params: {
    email: string
    password: string
    fullName: string
    phone?: string
    preferredLanguage?: 'en' | 'bn'
  }) => Promise<{ success: boolean; requiresEmailVerification?: boolean; error?: string }>
  signUpDoctorAccount: (
    params: DoctorAccountSignUpPayload
  ) => Promise<{ success: boolean; requiresEmailVerification?: boolean; error?: string }>
  signUpDoctor: (params: DoctorSignUpPayload) => Promise<ActionResult>
  submitDoctorOnboarding: (params: DoctorOnboardingPayload) => Promise<ActionResult>
  resubmitDoctorApplication: (payload: ResubmitDoctorApplicationPayload) => Promise<ActionResult>
  refreshMyDoctorApplication: () => Promise<DoctorApplicationItem | null>
  signOut: () => Promise<void>
  refreshAllData: () => Promise<void>
  syncPatientsFromSupabase: () => Promise<void>

  // Database collections
  specialties: SpecialtyItem[]
  doctors: Doctor[]
  doctorApplications: DoctorApplicationItem[]
  patients: PatientProfile[]
  appointments: Appointment[]
  doctorSchedules: Record<string, DoctorScheduleDay[]>
  schedule: DoctorScheduleDay[]
  blackoutDates: BlackoutDate[]
  transactions: Transaction[]
  notifications: NotificationItem[]
  reviews: ReviewItem[]
  disputes: DisputeItem[]
  auditSessions: AuditSession[]
  auditLogs: AuditLogItem[]
  medicalRecords: MedicalRecordItem[]
  callScreenshots: CallScreenshotRecord[]

  // Availability lookup (privacy-safe RPC)
  getScheduleForDoctor: (doctorId: string) => DoctorScheduleDay[]
  fetchDoctorBookedSlots: (doctorId: string) => Promise<DbBookedSlotRow[]>

  // Patient Actions
  bookAppointment: (params: {
    doctorId: string
    date: string
    time: string
    reason: string
    symptoms?: string[]
    paymentMethod: 'bKash' | 'Nagad' | 'Visa/Mastercard'
    customerPhone?: string
  }) => Promise<BookAppointmentResult>
  rescheduleAppointment: (
    appointmentId: string,
    newDate: string,
    newTime: string
  ) => Promise<ActionResult>
  cancelAppointment: (
    appointmentId: string,
    reason: string
  ) => Promise<CancelAppointmentResult>
  submitReview: (params: {
    appointmentId: string
    rating: number
    comment: string
    commentBn?: string
  }) => Promise<ActionResult>
  createDispute: (params: {
    appointmentId: string
    doctorId: string
    reason: string
  }) => Promise<ActionResult>

  // Medical Records & Storage Actions
  uploadMedicalRecord: (params: {
    title: string
    type: DbMedicalRecordType
    file: File
    doctorId?: string
    appointmentId?: string
  }) => Promise<ActionResult>
  deleteMedicalRecord: (recordId: string) => Promise<ActionResult>
  getMedicalRecordDownloadUrl: (storagePath: string) => Promise<string>
  uploadUserAvatar: (file: File) => Promise<{ success: boolean; url?: string; error?: string }>

  // Doctor Actions
  updateSchedule: (newSchedule: DoctorScheduleDay[]) => Promise<ActionResult>
  addBlackoutDate: (date: string, reason: string, reasonBn?: string) => Promise<ActionResult>
  removeBlackoutDate: (id: string) => Promise<ActionResult>
  doctorDelayAppointments: (
    appointmentIds: string[],
    delayMinutes: number,
    reason: string
  ) => Promise<DelayAppointmentsResult>
  doctorCancelAppointment: (appointmentId: string, reason: string) => Promise<ActionResult>
  updateAppointmentStatus: (appointmentId: string, status: AppointmentStatus) => Promise<ActionResult>
  enterConsultationCall: (appointmentId: string, role: 'doctor' | 'patient') => Promise<ActionResult>
  heartbeatConsultationCall: (appointmentId: string, role: 'doctor' | 'patient') => Promise<void>
  leaveConsultationCall: (appointmentId: string, role: 'doctor' | 'patient') => Promise<ActionResult>
  uploadCallScreenshot: (input: {
    appointmentId: string
    meetingRoomId: string
    appointmentCustomId?: string
    doctorName: string
    patientName: string
    capturedByRole: 'doctor' | 'patient'
    doctorPresent: boolean
    patientPresent: boolean
    elapsedSeconds: number
    captureSource: string
    blob: Blob
  }) => Promise<ActionResult>
  getCallScreenshotUrl: (storagePath: string) => Promise<string | null>
  purgeExpiredCallScreenshots: () => Promise<number>
  saveClinicalNotes: (
    appointmentId: string,
    notes: string,
    prescription?: DbPrescription
  ) => Promise<ActionResult>
  completeConsultation: (
    appointmentId: string,
    notes: string,
    prescription: DbPrescription
  ) => Promise<ActionResult>
  respondToReview: (reviewId: string, responseText: string) => Promise<ActionResult>
  updateDoctorProfile: (doctorId: string, updates: Partial<Doctor>) => Promise<ActionResult>

  // Admin Actions
  addDoctor: (payload: CreateDoctorPayload) => Promise<ActionResult>
  approveDoctorApplication: (applicationId: string, consultationFee?: number) => Promise<ActionResult>
  rejectDoctorApplication: (applicationId: string, reason?: string) => Promise<ActionResult>
  requestMoreInfoDoctorApplication: (applicationId: string, message: string) => Promise<ActionResult>
  updateDoctorApplication: (
    applicationId: string,
    updates: UpdateDoctorApplicationPayload
  ) => Promise<ActionResult>
  getDoctorCredentialUrl: (storagePath: string) => Promise<string>
  updateDoctor: (doctorId: string, updates: Partial<Doctor>) => Promise<ActionResult>
  toggleDoctorStatus: (doctorId: string) => Promise<ActionResult>
  toggleDoctorVerification: (doctorId: string) => Promise<ActionResult>
  updatePatientStatus: (patientId: string, status: 'active' | 'suspended') => Promise<ActionResult>
  updatePatientProfile: (patientId: string, updates: Partial<PatientProfile>) => Promise<ActionResult>
  moderateReview: (reviewId: string, status: 'visible' | 'hidden' | 'under_review') => Promise<ActionResult>
  resolveDispute: (disputeId: string, notes: string, grantRefund: boolean) => Promise<ActionResult>
  processRefund: (transactionId: string, refundReason: string) => Promise<ActionResult>

  // Notification Actions
  markNotificationAsRead: (id: string) => Promise<ActionResult>
  markAllNotificationsAsRead: () => Promise<ActionResult>
  unreadNotificationCount: number
}

const AppContext = createContext<AppContextType | undefined>(undefined)

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return ''
  return iso.replace('T', ' ').substring(0, 16)
}

function mapProfile(row: DbProfileRow): AuthUserProfile {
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
  }
}

function mapPublicDoctor(row: DbPublicDoctorRow): Doctor {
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
  }
}

function mapDoctorRow(row: DbDoctorRow): Doctor {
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
  }
}

function mapPatientRow(row: DbPatientRow): PatientProfile {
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

function mapAppointmentRow(row: DbAppointmentRow): Appointment {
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
    cancellationReason: row.cancellation_reason || undefined,
    cancelledAt: row.cancelled_at ? formatTimestamp(row.cancelled_at) : undefined,
    rescheduledFromId: row.rescheduled_from_id || undefined,
    createdAt: formatTimestamp(row.created_at),
  }
}

function mapDoctorApplicationRow(app: DbDoctorApplicationRow): DoctorApplicationItem {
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

function buildEmptyWeekSchedule(doctorId?: string): DoctorScheduleDay[] {
  return WEEKDAYS_ORDERED.map((day) => ({
    doctorId,
    day,
    isAvailable: false,
    intervals: [],
    slotDurationMinutes: 20,
  }))
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null)
  const [authUser, setAuthUser] = useState<AuthUserProfile | null>(null)
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured)
  const resolvedUserIdRef = useRef<string | null>(null)
  const lastFocusSyncRef = useRef<number>(0)
  const lastReminderCheckRef = useRef<number>(0)
  const [dataLoading, setDataLoading] = useState<boolean>(false)
  const [dataError, setDataError] = useState<string | null>(null)

  const [specialties, setSpecialties] = useState<SpecialtyItem[]>([])
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [doctorApplications, setDoctorApplications] = useState<DoctorApplicationItem[]>([])
  const [myDoctorApplication, setMyDoctorApplication] = useState<DoctorApplicationItem | null>(null)
  const [applicantNotifications, setApplicantNotifications] = useState<NotificationItem[]>([])
  const [patients, setPatients] = useState<PatientProfile[]>([])
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [doctorSchedules, setDoctorSchedules] = useState<Record<string, DoctorScheduleDay[]>>({})
  const [blackoutDates, setBlackoutDates] = useState<BlackoutDate[]>([])
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [reviews, setReviews] = useState<ReviewItem[]>([])
  const [disputes, setDisputes] = useState<DisputeItem[]>([])
  const [auditSessions, setAuditSessions] = useState<AuditSession[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([])
  const [medicalRecords, setMedicalRecords] = useState<MedicalRecordItem[]>([])
  const [callScreenshots, setCallScreenshots] = useState<CallScreenshotRecord[]>([])

  const clearPrivateCollections = useCallback(() => {
    setPatients([])
    setDoctorApplications([])
    setMyDoctorApplication(null)
    setApplicantNotifications([])
    setAppointments([])
    setTransactions([])
    setNotifications([])
    setDisputes([])
    setAuditSessions([])
    setAuditLogs([])
    setMedicalRecords([])
    setCallScreenshots([])
  }, [])

  const loadApplicantStateForUser = useCallback(
    async (userId: string | null | undefined): Promise<DoctorApplicationItem | null> => {
      if (!isSupabaseConfigured || !userId) {
        setMyDoctorApplication(null)
        setApplicantNotifications([])
        return null
      }

      const [appRes, notifRes] = await Promise.all([
        supabase.from('doctor_applications').select('*').eq('user_id', userId).maybeSingle(),
        supabase
          .from('notifications')
          .select('*')
          .eq('recipient_id', userId)
          .order('created_at', { ascending: false })
          .limit(20),
      ])

      const mappedApp = appRes.data
        ? mapDoctorApplicationRow(appRes.data as DbDoctorApplicationRow)
        : null
      setMyDoctorApplication(mappedApp)

      if (notifRes.data) {
        setApplicantNotifications(
          (notifRes.data as DbNotificationRow[]).map((n) => ({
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
          }))
        )
      }

      return mappedApp
    },
    []
  )

  const synchronizeAuthSession = useCallback(
    async (
      incomingSession: Session | null
    ): Promise<{ session: Session | null; profile: AuthUserProfile | null }> => {
      if (!isSupabaseConfigured || !incomingSession?.user) {
        resolvedUserIdRef.current = null
        setSession(null)
        setAuthUser(null)
        setMyDoctorApplication(null)
        setApplicantNotifications([])
        return { session: null, profile: null }
      }

      resolvedUserIdRef.current = incomingSession.user.id
      let activeSession = incomingSession
      let pendingOAuthIntent: 'patient' | 'doctor' | null = null
      try {
        const urlParams = new URLSearchParams(window.location.search)
        const qIntent = urlParams.get('oauth_intent')
        const sIntent =
          window.sessionStorage.getItem('meetdoc_oauth_intent') ||
          window.sessionStorage.getItem('meetdoc_oauth_role')
        const rawIntent = qIntent || sIntent
        if (rawIntent === 'doctor' || rawIntent === 'patient') {
          pendingOAuthIntent = rawIntent
        }
        window.sessionStorage.removeItem('meetdoc_oauth_intent')
        window.sessionStorage.removeItem('meetdoc_oauth_role')
      } catch {
        // sessionStorage unavailable
      }

      const [profRes, appState] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', activeSession.user.id).maybeSingle(),
        loadApplicantStateForUser(activeSession.user.id),
      ])

      if (profRes.error) {
        console.error('Failed to fetch authenticated profile:', profRes.error.message)
        setDataError(`Unable to load user profile: ${profRes.error.message}`)
        setSession(activeSession)
        setAuthUser(null)
        return { session: activeSession, profile: null }
      }

      if (!profRes.data) {
        setDataError('Authenticated user has no matching row in public.profiles.')
        setSession(activeSession)
        setAuthUser(null)
        return { session: activeSession, profile: null }
      }

      const mapped = mapProfile(profRes.data as DbProfileRow)
      let currentSignupIntent = activeSession.user.user_metadata?.signup_intent as
        | string
        | undefined

      // Permanently bind Google registration role in Supabase Auth user_metadata
      if (mapped.role !== 'doctor' && mapped.role !== 'admin') {
        if (Boolean(appState) || currentSignupIntent === 'doctor') {
          if (currentSignupIntent !== 'doctor') {
            currentSignupIntent = 'doctor'
            const { data: updated } = await supabase.auth.updateUser({
              data: { signup_intent: 'doctor' },
            })
            if (updated.user) {
              activeSession = { ...activeSession, user: updated.user }
            }
          }
        } else if (pendingOAuthIntent === 'doctor' && currentSignupIntent !== 'patient') {
          const { count: existingPatientApts } = await supabase
            .from('appointments')
            .select('id', { count: 'exact', head: true })
          if ((existingPatientApts ?? 0) === 0) {
            currentSignupIntent = 'doctor'
            const { data: updated } = await supabase.auth.updateUser({
              data: { signup_intent: 'doctor' },
            })
            if (updated.user) {
              activeSession = { ...activeSession, user: updated.user }
            }
          } else {
            currentSignupIntent = 'patient'
            const { data: updated } = await supabase.auth.updateUser({
              data: { signup_intent: 'patient' },
            })
            if (updated.user) {
              activeSession = { ...activeSession, user: updated.user }
            }
          }
        } else if (currentSignupIntent !== 'patient') {
          currentSignupIntent = 'patient'
          const { data: updated } = await supabase.auth.updateUser({
            data: { signup_intent: 'patient' },
          })
          if (updated.user) {
            activeSession = { ...activeSession, user: updated.user }
          }
        }
      }

      setSession(activeSession)

      if (mapped.accountStatus === 'suspended') {
        setAuthUser(mapped)
        return { session: activeSession, profile: null }
      }

      const isDoctorPendingAccount =
        mapped.role !== 'doctor' &&
        mapped.role !== 'admin' &&
        (Boolean(appState && appState.status !== 'APPROVED') || currentSignupIntent === 'doctor')

      if (mapped.accountStatus !== 'active' || isDoctorPendingAccount) {
        setAuthUser(null)
        return { session: activeSession, profile: null }
      }

      setAuthUser(mapped)
      return { session: activeSession, profile: mapped }
    },
    [loadApplicantStateForUser]
  )

  const loadAllData = useCallback(
    async (activeProfile: AuthUserProfile | null) => {
      if (!isSupabaseConfigured) {
        setDataError(null)
        return
      }

      setDataLoading(true)
      setDataError(null)

      try {
        // 1. Specialties (public active, admin sees all via RLS)
        const specPromise = supabase
          .from('specialties')
          .select('*')
          .order('popular', { ascending: false })
          .order('name', { ascending: true })

        // 2. Doctors:
        //    - Unauthenticated: use safe RPC get_public_doctors() (no email/phone PII)
        //    - Authenticated: query doctors joined with profiles (RLS filters appropriately)
        const doctorsPromise = activeProfile
          ? supabase
              .from('doctors')
              .select('*, profiles(id, full_name, full_name_bn, email, phone, avatar_url, age)')
              .order('rating', { ascending: false })
          : supabase.rpc('get_public_doctors')

        // 3. Doctor schedules & blackout dates
        const schedulesPromise = supabase.from('doctor_schedules').select('*')
        const blackoutsPromise = supabase
          .from('blackout_dates')
          .select('*')
          .order('date', { ascending: true })

        // 4. Reviews
        const reviewsPromise = supabase
          .from('reviews')
          .select('*, appointments(custom_id), patients(profiles(full_name)), doctors(profiles(full_name))')
          .order('created_at', { ascending: false })

        const [specRes, docRes, schedRes, blkRes, revRes] = await Promise.all([
          specPromise,
          doctorsPromise,
          schedulesPromise,
          blackoutsPromise,
          reviewsPromise,
        ])

        if (specRes.data) {
          setSpecialties(
            resolveSpecialtyOptions(
              (specRes.data as DbSpecialtyRow[]).map((s) => ({
                id: s.id,
                name: s.name,
                nameBn: s.name_bn,
                description: s.description || '',
                icon: s.icon || 'StethoscopeIcon',
                popular: s.popular,
                active: s.active,
              }))
            )
          )
        }

        if (docRes.data) {
          if (activeProfile) {
            setDoctors((docRes.data as DbDoctorRow[]).map(mapDoctorRow))
          } else {
            setDoctors((docRes.data as DbPublicDoctorRow[]).map(mapPublicDoctor))
          }
        } else if (docRes.error) {
          setDataError(`Doctors query error: ${docRes.error.message}`)
        }

        if (schedRes.data) {
          const grouped: Record<string, DoctorScheduleDay[]> = {}
          for (const row of schedRes.data as DbDoctorScheduleRow[]) {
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
          setDoctorSchedules(grouped)
        }

        if (blkRes.data) {
          setBlackoutDates(
            (blkRes.data as DbBlackoutDateRow[]).map((b) => ({
              id: b.id,
              doctorId: b.doctor_id,
              date: b.date,
              reason: b.reason,
              reasonBn: b.reason_bn || b.reason,
            }))
          )
        }

        if (revRes.data) {
          setReviews(
            (revRes.data as DbReviewRow[]).map((r) => ({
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
            }))
          )
        }

        // Unauthenticated visitors stop here
        if (!activeProfile) {
          clearPrivateCollections()
          return
        }

        // Best-effort cleanup of any expired (>30 min) unpaid booking/reschedule holds
        try {
          await supabase.rpc('expire_unpaid_appointments')
        } catch {
          // Safe before Migration 12 is applied
        }

        // Best-effort reconciliation of past-due appointments (COMPLETED / NO_SHOW)
        try {
          await supabase.rpc('reconcile_past_appointments')
        } catch {
          // Safe before Migration 23 is applied
        }

        // 5. Authenticated RLS-protected collections
        const [
          patientsRes,
          aptsRes,
          txnsRes,
          notifsRes,
          disputesRes,
          auditSessionsRes,
          recordsRes,
          auditLogsRes,
          doctorAppsRes,
          callScreenshotsRes,
        ] = await Promise.all([
          supabase
            .from('patients')
            .select(
              '*, profiles(id, full_name, full_name_bn, email, phone, avatar_url, age, account_status, preferred_language, created_at)'
            )
            .order('created_at', { ascending: false }),
          supabase
            .from('appointments')
            .select(
              '*, patients(id, custom_id, profiles(full_name, full_name_bn, phone)), doctors(id, custom_id, specialty, specialty_bn, profiles(full_name, full_name_bn))'
            )
            .order('appointment_date', { ascending: false })
            .order('start_time', { ascending: true }),
          supabase
            .from('payments_and_refunds')
            .select('*, appointments(custom_id), patients(profiles(full_name)), doctors(profiles(full_name))')
            .order('created_at', { ascending: false }),
          supabase
            .from('notifications')
            .select('*')
            .eq('recipient_id', activeProfile.id)
            .order('created_at', { ascending: false }),
          supabase
            .from('disputes')
            .select('*, appointments(custom_id), patients(profiles(full_name)), doctors(profiles(full_name))')
            .order('created_at', { ascending: false }),
          supabase.from('audit_sessions').select('*, appointments(custom_id)').order('created_at', { ascending: false }),
          // Admins are strictly blocked from private medical records by RLS (returns 0 rows)
          activeProfile.role === 'admin'
            ? Promise.resolve({ data: [] as DbMedicalRecordRow[], error: null })
            : supabase
                .from('medical_records')
                .select('*, appointments(custom_id)')
                .order('record_date', { ascending: false }),
          activeProfile.role === 'admin'
            ? supabase
                .from('audit_logs')
                .select('*')
                .order('created_at', { ascending: false })
                .limit(100)
            : Promise.resolve({ data: [] as DbAuditLogRow[], error: null }),
          activeProfile.role === 'admin'
            ? supabase
                .from('doctor_applications')
                .select('*')
                .order('created_at', { ascending: false })
            : Promise.resolve({ data: [] as DbDoctorApplicationRow[], error: null }),
          activeProfile.role === 'admin'
            ? supabase
                .from('call_screenshots')
                .select('*')
                .gt('expires_at', new Date().toISOString())
                .order('captured_at', { ascending: false })
                .limit(300)
            : Promise.resolve({ data: [] as DbCallScreenshotRow[], error: null }),
        ])

        if (patientsRes.error) {
          console.error('Patients query error:', patientsRes.error.message)
          setDataError((prev) => prev || `Patients query error: ${patientsRes.error.message}`)
        } else if (patientsRes.data) {
          setPatients((patientsRes.data as DbPatientRow[]).map(mapPatientRow))
        }
        if (aptsRes.error) {
          console.error('Appointments query error:', aptsRes.error.message)
        } else if (aptsRes.data) {
          setAppointments((aptsRes.data as DbAppointmentRow[]).map(mapAppointmentRow))
        }
        if (txnsRes.data) {
          setTransactions(
            (txnsRes.data as DbPaymentRow[]).map((t) => ({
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
            }))
          )
        }
        if (notifsRes.data) {
          setNotifications(
            (notifsRes.data as DbNotificationRow[]).map((n) => ({
              id: n.id,
              recipientRole: n.recipient_role,
              recipientId: n.recipient_id,
              title: n.title,
              titleBn: n.title_bn,
              message: n.message,
              messageBn: n.message_bn,
              timestamp: formatTimestamp(n.created_at),
              read: n.read,
              category: n.category,
              link: n.link || undefined,
            }))
          )
        }
        if (disputesRes.data) {
          setDisputes(
            (disputesRes.data as DbDisputeRow[]).map((d) => ({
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
            }))
          )
        }
        if (auditSessionsRes.data) {
          setAuditSessions(
            (auditSessionsRes.data as DbAuditSessionRow[]).map((s) => ({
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
            }))
          )
        }
        if (recordsRes.error) {
          console.error('Medical records query error:', recordsRes.error.message)
        } else if (recordsRes.data) {
          setMedicalRecords(
            (recordsRes.data as DbMedicalRecordRow[]).map((rec) => ({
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
            }))
          )
        }
        if (auditLogsRes.data) {
          setAuditLogs(
            (auditLogsRes.data as DbAuditLogRow[]).map((log) => ({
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
            }))
          )
        }
        if (doctorAppsRes.data) {
          setDoctorApplications(
            (doctorAppsRes.data as DbDoctorApplicationRow[]).map(mapDoctorApplicationRow)
          )
        }
        if (callScreenshotsRes.data) {
          setCallScreenshots(
            (callScreenshotsRes.data as DbCallScreenshotRow[]).map((cs) => ({
              id: cs.id,
              appointmentId: cs.appointment_id,
              meetingRoomId: cs.meeting_room_id,
              appointmentCustomId: cs.appointment_custom_id || undefined,
              doctorName: cs.doctor_name,
              patientName: cs.patient_name,
              capturedByRole: cs.captured_by_role,
              presentParticipants: cs.present_participants,
              doctorPresent: cs.doctor_present,
              patientPresent: cs.patient_present,
              elapsedSeconds: cs.elapsed_seconds,
              storagePath: cs.storage_path,
              captureSource: cs.capture_source,
              capturedDate: cs.captured_date,
              capturedAt: cs.captured_at,
              expiresAt: cs.expires_at,
            }))
          )
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unexpected database error'
        setDataError(msg)
      } finally {
        setDataLoading(false)
      }
    },
    [clearPrivateCollections]
  )

  const refreshAllData = useCallback(async () => {
    await loadAllData(authUser)
  }, [authUser, loadAllData])

  const syncPatientsFromSupabase = useCallback(async () => {
    if (!isSupabaseConfigured || !authUser) return
    const { data, error } = await supabase
      .from('patients')
      .select(
        '*, profiles(id, full_name, full_name_bn, email, phone, avatar_url, age, account_status, preferred_language, created_at)'
      )
      .order('created_at', { ascending: false })
    if (error) {
      console.error('Failed to sync patients from Supabase:', error.message)
      return
    }
    if (data) {
      setPatients((data as DbPatientRow[]).map(mapPatientRow))
    }
  }, [authUser])

  const accessToken = session?.access_token ?? null

  const processUpcoming1hMeetingReminders = useCallback(async () => {
    if (!isSupabaseConfigured || !authUser || !accessToken) return
    const now = Date.now()
    if (now - lastReminderCheckRef.current < 30_000) return
    lastReminderCheckRef.current = now

    try {
      await supabase.rpc('process_upcoming_1h_meeting_reminders')

      // Refresh notifications inbox so newly inserted 1h dashboard alerts appear immediately
      const { data: freshNotifs } = await supabase
        .from('notifications')
        .select('*')
        .eq('recipient_id', authUser.id)
        .order('created_at', { ascending: false })
      if (freshNotifs) {
        setNotifications(
          (freshNotifs as DbNotificationRow[]).map((n) => ({
            id: n.id,
            recipientRole: n.recipient_role,
            recipientId: n.recipient_id,
            title: n.title,
            titleBn: n.title_bn,
            message: n.message,
            messageBn: n.message_bn,
            timestamp: formatTimestamp(n.created_at),
            read: n.read,
            category: n.category,
            link: n.link || undefined,
          }))
        )
      }
    } catch {
      // Non-blocking background reminder check
    }
  }, [authUser, accessToken])

  const refreshMyDoctorApplication = useCallback(async () => {
    const uid = session?.user?.id
    if (!uid) return null
    const updatedApp = await loadApplicantStateForUser(uid)
    if (updatedApp?.status === 'APPROVED' && session) {
      const { profile } = await synchronizeAuthSession(session)
      if (profile) {
        await loadAllData(profile)
      }
    }
    return updatedApp
  }, [session, loadApplicantStateForUser, synchronizeAuthSession, loadAllData])

  // Bootstrap Supabase auth session + listener
  useEffect(() => {
    if (!isSupabaseConfigured) {
      return
    }

    let isMounted = true

    const init = async () => {
      setAuthLoading(true)
      const { data } = await supabase.auth.getSession()
      if (!isMounted) return
      const { profile } = await synchronizeAuthSession(data.session)
      if (!isMounted) return
      await loadAllData(profile)
      if (isMounted) setAuthLoading(false)
    }

    void init()

    const { data: authSub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      // Initial session is handled once by init()
      if (event === 'INITIAL_SESSION') {
        return
      }

      const nextUid = nextSession?.user?.id ?? null

      // Tab switch / window refocus / token refresh for the ALREADY-authenticated user:
      // Update token silently in place — NEVER toggle authLoading or unmount active pages!
      if (
        event === 'TOKEN_REFRESHED' ||
        event === 'USER_UPDATED' ||
        (nextUid !== null && nextUid === resolvedUserIdRef.current)
      ) {
        if (nextSession) {
          setSession(nextSession)
        }
        return
      }

      if (event === 'SIGNED_OUT' || !nextSession) {
        resolvedUserIdRef.current = null
        setSession(null)
        setAuthUser(null)
        setMyDoctorApplication(null)
        setApplicantNotifications([])
        clearPrivateCollections()
        void loadAllData(null)
        if (isMounted) setAuthLoading(false)
        return
      }

      // Genuinely new login session (only on fresh login)
      resolvedUserIdRef.current = nextUid
      setAuthLoading(true)
      void (async () => {
        const { profile } = await synchronizeAuthSession(nextSession)
        if (!isMounted) return
        await loadAllData(profile)
        if (isMounted) setAuthLoading(false)
      })()
    })

    return () => {
      isMounted = false
      authSub.subscription.unsubscribe()
    }
  }, [synchronizeAuthSession, loadAllData, clearPrivateCollections])

  // Live Realtime updates for doctor applicants waiting on /doctor-onboarding
  useEffect(() => {
    if (!isSupabaseConfigured || !session?.user?.id) return
    const uid = session.user.id
    const onboardingChannel = supabase
      .channel(`meetdoc-onboarding-${uid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'doctor_applications', filter: `user_id=eq.${uid}` },
        () => {
          void refreshMyDoctorApplication()
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${uid}` },
        () => {
          void loadApplicantStateForUser(uid)
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(onboardingChannel)
    }
  }, [session?.user?.id, refreshMyDoctorApplication, loadApplicantStateForUser])

  // Cross-platform Supabase Realtime subscriptions
  useEffect(() => {
    if (!isSupabaseConfigured || !authUser) return

    const syncChannel = supabase
      .channel(`meetdoc-live-${authUser.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments' }, () => {
        void loadAllData(authUser)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'doctor_schedules' }, () => {
        void loadAllData(authUser)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'blackout_dates' }, () => {
        void loadAllData(authUser)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'medical_records' }, () => {
        void loadAllData(authUser)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments_and_refunds' }, () => {
        void loadAllData(authUser)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reviews' }, () => {
        void loadAllData(authUser)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'disputes' }, () => {
        void loadAllData(authUser)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'doctor_applications' }, () => {
        void loadAllData(authUser)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'patients' }, () => {
        void syncPatientsFromSupabase()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => {
        void loadAllData(authUser)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'doctors' }, () => {
        void loadAllData(authUser)
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${authUser.id}`,
        },
        () => {
          void loadAllData(authUser)
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(syncChannel)
    }
  }, [authUser, loadAllData, syncPatientsFromSupabase])

  // Refresh Supabase data when tab regains focus/visibility so external DB edits reflect promptly
  useEffect(() => {
    if (!isSupabaseConfigured || !authUser) return
    const handleForegroundSync = () => {
      if (document.visibilityState === 'hidden') return
      const now = Date.now()
      if (now - lastFocusSyncRef.current < 5000) return
      lastFocusSyncRef.current = now
      void loadAllData(authUser)
      void processUpcoming1hMeetingReminders()
    }
    window.addEventListener('focus', handleForegroundSync)
    document.addEventListener('visibilitychange', handleForegroundSync)
    return () => {
      window.removeEventListener('focus', handleForegroundSync)
      document.removeEventListener('visibilitychange', handleForegroundSync)
    }
  }, [authUser, loadAllData, processUpcoming1hMeetingReminders])

  // Check for meetings starting within 1 hour on login and every 60s
  useEffect(() => {
    if (!isSupabaseConfigured || !authUser || !accessToken) return
    const initialTimerId = window.setTimeout(() => {
      void processUpcoming1hMeetingReminders()
    }, 0)
    const intervalId = window.setInterval(() => {
      void processUpcoming1hMeetingReminders()
    }, 60_000)
    return () => {
      window.clearTimeout(initialTimerId)
      window.clearInterval(intervalId)
    }
  }, [authUser, accessToken, processUpcoming1hMeetingReminders])

  // Derived active identities strictly from authenticated Supabase user
  const currentRole: Role = authUser?.role ?? 'patient'

  const accountPortal = useMemo<AccountPortal>(() => {
    if (authUser) {
      if (authUser.role === 'admin') return 'admin'
      if (authUser.role === 'doctor') return 'doctor'
      if (
        (myDoctorApplication && myDoctorApplication.status !== 'APPROVED') ||
        session?.user?.user_metadata?.signup_intent === 'doctor'
      ) {
        return 'doctor_pending'
      }
      return 'patient'
    }
    if (
      session?.user &&
      (Boolean(myDoctorApplication) || session.user.user_metadata?.signup_intent === 'doctor')
    ) {
      return myDoctorApplication?.status === 'APPROVED' ? 'doctor' : 'doctor_pending'
    }
    return null
  }, [authUser, session, myDoctorApplication])

  const currentPatient = useMemo<PatientProfile | null>(() => {
    if (!authUser || authUser.role !== 'patient') return null
    return patients.find((p) => p.userId === authUser.id) || null
  }, [authUser, patients])

  const currentDoctor = useMemo<Doctor | null>(() => {
    if (!authUser || authUser.role !== 'doctor') return null
    return doctors.find((d) => d.userId === authUser.id) || null
  }, [authUser, doctors])

  const getScheduleForDoctor = useCallback(
    (doctorId: string): DoctorScheduleDay[] => {
      return doctorSchedules[doctorId] || buildEmptyWeekSchedule(doctorId)
    },
    [doctorSchedules]
  )

  const schedule = useMemo<DoctorScheduleDay[]>(() => {
    if (!currentDoctor) return buildEmptyWeekSchedule()
    return getScheduleForDoctor(currentDoctor.id)
  }, [currentDoctor, getScheduleForDoctor])

  const fetchDoctorBookedSlots = useCallback(async (doctorId: string): Promise<DbBookedSlotRow[]> => {
    if (!isSupabaseConfigured || !doctorId) return []
    const startDate = getClinicDateIso(0)
    const endDate = getClinicDateIso(7)
    const { data, error } = await supabase.rpc('get_doctor_booked_slots', {
      p_doctor_id: doctorId,
      p_start_date: startDate,
      p_end_date: endDate,
    })
    if (error) {
      console.error('Failed to fetch doctor booked slots:', error.message)
      return []
    }
    return (data as DbBookedSlotRow[]) || []
  }, [])

  // --- Auth Actions ---
  const signIn = async (
    email: string,
    password: string,
    _preferredRole?: 'patient' | 'doctor'
  ): Promise<{
    success: boolean
    role?: Role
    error?: string
    needsDoctorOnboarding?: boolean
    infoRequestedApplication?: DoctorApplicationItem
  }> => {
    void _preferredRole
    if (!isSupabaseConfigured) {
      return {
        success: false,
        error: 'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to web/.env.',
      }
    }
    const cleanEmail = normalizeEmail(email)
    const emailIssue = validateEmailAddress(cleanEmail)
    if (emailIssue) {
      return { success: false, error: emailIssue }
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    })
    if (error || !data.session) {
      return {
        success: false,
        error: error?.message ? formatAuthErrorMessage(error.message) : 'Invalid credentials.',
      }
    }
    resolvedUserIdRef.current = data.session.user.id

    const { data: rawProfile, error: profError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', data.session.user.id)
      .maybeSingle()

    if (profError || !rawProfile) {
      return {
        success: false,
        error: profError?.message || 'Account authenticated, but no profile record was found in public.profiles.',
      }
    }

    const profile = mapProfile(rawProfile as DbProfileRow)
    if (profile.accountStatus === 'suspended') {
      resolvedUserIdRef.current = null
      await supabase.auth.signOut()
      setSession(null)
      setAuthUser(null)
      return {
        success: false,
        error: 'Your account has been suspended by platform administration.',
      }
    }

    const appState = await loadApplicantStateForUser(profile.id)
    const isDoctorPending =
      profile.role !== 'doctor' &&
      profile.role !== 'admin' &&
      (Boolean(appState && appState.status !== 'APPROVED') ||
        data.session.user.user_metadata?.signup_intent === 'doctor')

    // Unapproved Doctor accounts (inactive OR registered as doctor) go exclusively to /doctor-onboarding
    if (isDoctorPending) {
      setSession(data.session)
      setAuthUser(null)
      return {
        success: true,
        needsDoctorOnboarding: true,
        infoRequestedApplication:
          appState?.status === 'INFO_REQUESTED' ? appState : undefined,
      }
    }

    if (profile.accountStatus !== 'active') {
      resolvedUserIdRef.current = null
      await supabase.auth.signOut()
      setSession(null)
      setAuthUser(null)
      return {
        success: false,
        error: 'Your account is currently inactive. Please contact platform administration.',
      }
    }

    setSession(data.session)
    setAuthUser(profile)
    await loadAllData(profile)

    return { success: true, role: profile.role }
  }

  const signInWithGoogle = async (
    redirectPath?: string | null,
    registrationRole?: 'patient' | 'doctor'
  ): Promise<{ success: boolean; error?: string }> => {
    if (!isSupabaseConfigured) {
      return {
        success: false,
        error: 'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to web/.env.',
      }
    }

    const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '') || ''
    const rawKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || ''
    if (rawUrl && rawKey && typeof fetch === 'function') {
      try {
        const res = await fetch(`${rawUrl}/auth/v1/settings`, {
          headers: { apikey: rawKey },
        })
        if (res.ok) {
          const settings = (await res.json()) as { external?: { google?: boolean } }
          if (settings?.external?.google === false) {
            return {
              success: false,
              error:
                'Google sign-in is not enabled on this Supabase project yet. Enable Google under Authentication -> Sign In / Providers in Supabase Dashboard, or sign in with email & password.',
            }
          }
        }
      } catch {
        // Proceed to standard OAuth redirect if settings probe is unreachable
      }
    }

    try {
      window.sessionStorage.removeItem('meetdoc_oauth_role')
      if (registrationRole === 'doctor' || registrationRole === 'patient') {
        window.sessionStorage.setItem('meetdoc_oauth_intent', registrationRole)
      } else {
        window.sessionStorage.removeItem('meetdoc_oauth_intent')
      }
    } catch {
      // sessionStorage unavailable
    }

    const params = new URLSearchParams()
    if (redirectPath && redirectPath.startsWith('/')) {
      params.set('redirect', redirectPath)
    }
    if (registrationRole === 'doctor' || registrationRole === 'patient') {
      params.set('oauth_intent', registrationRole)
    }
    const qs = params.toString()
    const redirectTo = `${window.location.origin}/login${qs ? `?${qs}` : ''}`
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    })
    if (error) {
      return { success: false, error: error.message }
    }
    return { success: true }
  }

  const signUpDoctorAccount = async (
    params: DoctorAccountSignUpPayload
  ): Promise<{ success: boolean; requiresEmailVerification?: boolean; error?: string }> => {
    if (!isSupabaseConfigured) {
      return {
        success: false,
        error: 'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to web/.env.',
      }
    }

    const cleanEmail = normalizeEmail(params.email)
    const emailIssue = validateEmailAddress(cleanEmail, params.preferredLanguage || 'en')
    if (emailIssue) {
      return { success: false, error: emailIssue }
    }

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: params.password,
      options: {
        data: {
          full_name: params.fullName.trim(),
          phone: params.phone?.trim() || null,
          preferred_language: params.preferredLanguage || 'en',
          signup_intent: 'doctor',
        },
      },
    })

    if (error) {
      return {
        success: false,
        error: formatAuthErrorMessage(error.message, params.preferredLanguage || 'en'),
      }
    }
    if (!data.user) {
      return { success: false, error: 'Unable to create doctor account. Please try again.' }
    }
    if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        success: false,
        error: 'An account with this email already exists. Please sign in under the Doctor tab to continue.',
      }
    }

    if (data.session) {
      resolvedUserIdRef.current = data.session.user.id
      setSession(data.session)
      setAuthUser(null)
      await loadApplicantStateForUser(data.session.user.id)
      return { success: true, requiresEmailVerification: false }
    }

    return { success: true, requiresEmailVerification: true }
  }

  const submitDoctorOnboarding = async (params: DoctorOnboardingPayload): Promise<ActionResult> => {
    if (!isSupabaseConfigured) {
      return {
        success: false,
        error: 'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to web/.env.',
      }
    }

    const activeUser = session?.user
    if (!activeUser?.id || !activeUser.email) {
      return {
        success: false,
        error: 'Please sign in as a Doctor with Google or Email before uploading your certifications.',
      }
    }

    if (!params.bmdcRegNumber.trim()) {
      return { success: false, error: 'BMDC License / Registration ID is required.' }
    }
    if (!params.nidNumber.trim()) {
      return { success: false, error: 'National ID (NID) or Passport number is required.' }
    }
    if (!params.degrees.trim()) {
      return { success: false, error: 'Medical degree / qualification (e.g. MBBS, FCPS) is required.' }
    }

    const hasBmdc = params.credentialFiles.some((f) => f.type === 'bmdc_certificate')
    const hasNid = params.credentialFiles.some((f) => f.type === 'nid')
    const hasDegree = params.credentialFiles.some((f) => f.type === 'medical_degree')
    if (!hasBmdc || !hasNid || !hasDegree) {
      return {
        success: false,
        error:
          'All 3 certifications are required: BMDC Registration Certificate, Medical Degree (MBBS / relevant certification), and NID / Passport.',
      }
    }

    const uploadedDocuments: DoctorCredentialDocument[] = []
    try {
      for (const item of params.credentialFiles) {
        const uploaded = await uploadDoctorCredentialFile(
          activeUser.id,
          item.type,
          item.label,
          item.file
        )
        uploadedDocuments.push(uploaded)
      }
    } catch (uploadErr) {
      return {
        success: false,
        error: uploadErr instanceof Error ? uploadErr.message : 'Failed to upload verification document.',
      }
    }

    const rpcParams: RpcSubmitDoctorApplicationParams = {
      p_user_id: activeUser.id,
      p_email: activeUser.email,
      p_full_name: params.fullName.trim(),
      p_bmdc_reg_number: params.bmdcRegNumber.trim(),
      p_specialty: params.specialty.trim(),
      p_phone: params.phone?.trim() || null,
      p_degrees: params.degrees.trim(),
      p_affiliation: (params.affiliation || 'Independent Practice').trim() || 'Independent Practice',
      p_gender: params.gender || 'male',
      p_consultation_fee:
        params.consultationFee && params.consultationFee > 0 ? Math.round(params.consultationFee) : 800,
      p_full_name_bn: (params.fullNameBn || params.fullName).trim(),
      p_nid_number: params.nidNumber.trim(),
      p_documents: uploadedDocuments,
    }

    const { error: rpcError } = await supabase.rpc('submit_doctor_application', rpcParams)
    if (rpcError) {
      return { success: false, error: rpcError.message }
    }

    await loadApplicantStateForUser(activeUser.id)
    return {
      success: true,
      message:
        'Your doctor profile and certifications (BMDC, Medical Degree, NID/Passport) have been sent to Admin for approval. You will receive an in-app notification and email once reviewed.',
    }
  }

  const signUpPatient = async (params: {
    email: string
    password: string
    fullName: string
    phone?: string
    preferredLanguage?: 'en' | 'bn'
  }): Promise<{ success: boolean; requiresEmailVerification?: boolean; error?: string }> => {
    if (!isSupabaseConfigured) {
      return {
        success: false,
        error: 'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to web/.env.',
      }
    }
    const cleanEmail = normalizeEmail(params.email)
    const emailIssue = validateEmailAddress(cleanEmail, params.preferredLanguage || 'en')
    if (emailIssue) {
      return { success: false, error: emailIssue }
    }

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: params.password,
      options: {
        data: {
          full_name: params.fullName.trim(),
          phone: params.phone?.trim() || null,
          preferred_language: params.preferredLanguage || 'en',
          signup_intent: 'patient',
        },
      },
    })
    if (error) {
      return {
        success: false,
        error: formatAuthErrorMessage(error.message, params.preferredLanguage || 'en'),
      }
    }
    if (Array.isArray(data.user?.identities) && data.user.identities.length === 0) {
      return {
        success: false,
        error: 'An account with this email already exists. Please sign in to continue.',
      }
    }
    if (data.session) {
      const { profile } = await synchronizeAuthSession(data.session)
      await loadAllData(profile)
      return { success: true, requiresEmailVerification: false }
    }
    return { success: true, requiresEmailVerification: true }
  }

  const signUpDoctor = async (params: DoctorSignUpPayload): Promise<ActionResult> => {
    if (!isSupabaseConfigured) {
      return {
        success: false,
        error: 'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to web/.env.',
      }
    }

    const cleanEmail = normalizeEmail(params.email)
    const emailIssue = validateEmailAddress(cleanEmail, params.preferredLanguage || 'en')
    if (emailIssue) {
      return { success: false, error: emailIssue }
    }

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: params.password,
      options: {
        data: {
          full_name: params.fullName.trim(),
          phone: params.phone?.trim() || null,
          preferred_language: params.preferredLanguage || 'en',
          signup_intent: 'doctor',
        },
      },
    })

    if (error) {
      return {
        success: false,
        error: formatAuthErrorMessage(error.message, params.preferredLanguage || 'en'),
      }
    }

    if (!data.user) {
      return { success: false, error: 'Unable to create applicant account. Please try again.' }
    }

    if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        success: false,
        error: 'An account with this email already exists. Please sign in or use a different email address.',
      }
    }

    const uploadedDocuments: DoctorCredentialDocument[] = []
    if (params.credentialFiles && params.credentialFiles.length > 0) {
      try {
        for (const item of params.credentialFiles) {
          const uploaded = await uploadDoctorCredentialFile(
            data.user.id,
            item.type,
            item.label,
            item.file
          )
          uploadedDocuments.push(uploaded)
        }
      } catch (uploadErr) {
        if (data.session) {
          await supabase.auth.signOut()
          setSession(null)
          setAuthUser(null)
        }
        const msg = uploadErr instanceof Error ? uploadErr.message : 'Failed to upload verification document.'
        return { success: false, error: msg }
      }
    }

    const rpcParams: RpcSubmitDoctorApplicationParams = {
      p_user_id: data.user.id,
      p_email: cleanEmail,
      p_full_name: params.fullName.trim(),
      p_bmdc_reg_number: params.bmdcRegNumber.trim(),
      p_specialty: params.specialty.trim(),
      p_phone: params.phone?.trim() || null,
      p_degrees: (params.degrees || 'MBBS').trim() || 'MBBS',
      p_affiliation: (params.affiliation || 'Independent Practice').trim() || 'Independent Practice',
      p_gender: params.gender || 'male',
      p_consultation_fee:
        params.consultationFee && params.consultationFee > 0 ? Math.round(params.consultationFee) : 800,
      p_full_name_bn: (params.fullNameBn || params.fullName).trim(),
      p_nid_number: params.nidNumber?.trim() || null,
      p_documents: uploadedDocuments,
    }

    const { error: rpcError } = await supabase.rpc('submit_doctor_application', rpcParams)

    if (data.session) {
      await supabase.auth.signOut()
      setSession(null)
      setAuthUser(null)
    }

    if (rpcError) {
      return { success: false, error: rpcError.message }
    }

    return {
      success: true,
      message:
        'Your doctor registration request and documents have been submitted! An administrator will review your BMDC credentials and approve your account.',
    }
  }

  const resubmitDoctorApplication = async (
    payload: ResubmitDoctorApplicationPayload
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) {
      return { success: false, error: 'Supabase is not configured.' }
    }

    const mergedDocs: DoctorCredentialDocument[] = [...payload.existingDocuments]
    if (payload.newCredentialFiles && payload.newCredentialFiles.length > 0) {
      try {
        for (const item of payload.newCredentialFiles) {
          const uploaded = await uploadDoctorCredentialFile(
            payload.userId,
            item.type,
            item.label,
            item.file
          )
          mergedDocs.push(uploaded)
        }
      } catch (err) {
        return {
          success: false,
          error: err instanceof Error ? err.message : 'Document upload failed.',
        }
      }
    }

    const { error } = await supabase.rpc('resubmit_doctor_application', {
      p_application_id: payload.applicationId,
      p_applicant_response: payload.applicantResponse.trim() || null,
      p_phone: payload.phone?.trim() ?? null,
      p_bmdc_reg_number: payload.bmdcRegNumber?.trim() || null,
      p_nid_number: payload.nidNumber?.trim() ?? null,
      p_degrees: payload.degrees?.trim() || null,
      p_specialty: payload.specialty?.trim() || null,
      p_affiliation: payload.affiliation?.trim() || null,
      p_documents: mergedDocs,
    })

    if (error) {
      return { success: false, error: error.message }
    }

    await loadApplicantStateForUser(payload.userId)
    return {
      success: true,
      message:
        'Your updated certifications and response have been resubmitted to Admin for review. You will be notified as soon as Admin responds.',
    }
  }

  const signOut = async (): Promise<void> => {
    resolvedUserIdRef.current = null
    if (isSupabaseConfigured) {
      await supabase.auth.signOut()
    }
    setSession(null)
    setAuthUser(null)
    clearPrivateCollections()
    await loadAllData(null)
  }

  // --- Patient Actions ---
  const bookAppointment = async ({
    doctorId,
    date,
    time,
    reason,
    symptoms = [],
    paymentMethod,
    customerPhone,
  }: {
    doctorId: string
    date: string
    time: string
    reason: string
    symptoms?: string[]
    paymentMethod: 'bKash' | 'Nagad' | 'Visa/Mastercard'
    customerPhone?: string
  }): Promise<BookAppointmentResult> => {
    if (!isSupabaseConfigured) {
      return { success: false, error: 'Supabase is not configured.' }
    }
    if (!authUser) {
      return { success: false, error: 'Please sign in as a patient to book an appointment.' }
    }

    const doc = doctors.find((d) => d.id === doctorId)
    if (!doc) {
      return { success: false, error: 'Selected doctor was not found.' }
    }

    let paymentResult
    try {
      paymentResult = await initiatePayment({
        amount: doc.consultationFee,
        currency: doc.currency || '৳',
        method: paymentMethod as DbPaymentMethod,
        customerPhone,
        description: `MeetDoc consultation with ${doc.name} on ${date} at ${time}`,
      })
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Payment gateway initialization failed.',
      }
    }

    const { data, error } = await supabase.rpc('book_appointment_slot', {
      p_doctor_id: doctorId,
      p_date: date,
      p_start_time: time.length === 5 ? `${time}:00` : time,
      p_reason: reason || 'Telemedicine health consultation',
      p_symptoms: symptoms,
      p_payment_method: paymentMethod,
      p_payment_reference: paymentResult.transactionReference,
    })

    if (error) {
      return { success: false, error: error.message }
    }

    const rpcResult = data as {
      appointment_id?: string
      custom_id?: string
      payment_status?: 'PAID' | 'PENDING'
    } | null

    await refreshAllData()

    return {
      success: true,
      appointmentId: rpcResult?.appointment_id,
      customId: rpcResult?.custom_id,
      paymentStatus: rpcResult?.payment_status ?? paymentResult.status,
      paymentNotice: paymentResult.notice,
    }
  }

  const rescheduleAppointment = async (
    appointmentId: string,
    newDate: string,
    newTime: string
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const { error } = await supabase.rpc('reschedule_appointment', {
      p_appointment_id: appointmentId,
      p_new_date: newDate,
      p_new_start_time: newTime.length === 5 ? `${newTime}:00` : newTime,
    })
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const cancelAppointment = async (
    appointmentId: string,
    reason: string
  ): Promise<CancelAppointmentResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const { data, error } = await supabase.rpc('cancel_appointment_patient', {
      p_appointment_id: appointmentId,
      p_reason: reason,
    })
    if (error) return { success: false, error: error.message }
    const res = data as { refund_type?: 'full' | 'partial' | 'forfeited'; refund_amount?: number } | null
    await refreshAllData()
    return {
      success: true,
      refundType: res?.refund_type ?? 'forfeited',
      refundAmount: res?.refund_amount ?? 0,
    }
  }

  const submitReview = async (params: {
    appointmentId: string
    rating: number
    comment: string
    commentBn?: string
  }): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const { error } = await supabase.rpc('submit_review', {
      p_appointment_id: params.appointmentId,
      p_rating: params.rating,
      p_comment: params.comment,
      p_comment_bn: params.commentBn || params.comment,
    })
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const createDispute = async (params: {
    appointmentId: string
    doctorId: string
    reason: string
  }): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    if (!currentPatient) return { success: false, error: 'Only patients can file disputes.' }
    const { error } = await supabase.from('disputes').insert({
      appointment_id: params.appointmentId,
      patient_id: currentPatient.id,
      doctor_id: params.doctorId,
      reason: params.reason.trim(),
    })
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  // --- Medical Records & Storage Actions ---
  const uploadMedicalRecord = async (params: {
    title: string
    type: DbMedicalRecordType
    file: File
    doctorId?: string
    appointmentId?: string
  }): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    if (!authUser || !currentPatient) {
      return { success: false, error: 'Authenticated patient profile required to upload medical documents.' }
    }

    try {
      const uploaded = await uploadMedicalVaultFile(authUser.id, params.file)

      const { error } = await supabase.from('medical_records').insert({
        patient_id: currentPatient.id,
        doctor_id: params.doctorId || null,
        appointment_id: params.appointmentId || null,
        title: params.title.trim(),
        title_bn: params.title.trim(),
        type: params.type,
        doctor_name: 'Uploaded by Patient',
        file_name: uploaded.fileName,
        file_size: uploaded.fileSize,
        file_url: uploaded.storagePath,
        interpretation: {
          summary: 'Patient-uploaded clinical document stored in private Supabase Storage vault.',
          summaryBn: 'রোগী কর্তৃক আপলোডকৃত স্বাস্থ্য নথি সুরক্ষিত স্টোরেজ ভল্টে সংরক্ষিত।',
          findings: ['Private storage path protected by Supabase RLS'],
          findingsBn: ['সুপাবেজ আরএলএস দ্বারা সুরক্ষিত ব্যক্তিগত নথি'],
          medicines: [],
        },
      })

      if (error) {
        // Roll back storage upload if DB insert fails
        await deleteMedicalVaultFile(uploaded.storagePath).catch(() => undefined)
        return { success: false, error: error.message }
      }

      await refreshAllData()
      return { success: true }
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to upload medical document.',
      }
    }
  }

  const deleteMedicalRecord = async (recordId: string): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const target = medicalRecords.find((r) => r.id === recordId)
    const { error } = await supabase.from('medical_records').delete().eq('id', recordId)
    if (error) return { success: false, error: error.message }
    if (target?.fileUrl) {
      await deleteMedicalVaultFile(target.fileUrl).catch(() => undefined)
    }
    await refreshAllData()
    return { success: true }
  }

  const getMedicalRecordDownloadUrl = async (storagePath: string): Promise<string> => {
    return createMedicalVaultSignedUrl(storagePath, 300)
  }

  const uploadUserAvatar = async (
    file: File
  ): Promise<{ success: boolean; url?: string; error?: string }> => {
    if (!isSupabaseConfigured || !authUser) {
      return { success: false, error: 'Authentication required to upload avatar.' }
    }
    try {
      const publicUrl = await uploadAvatarFile(authUser.id, file)
      const { error } = await supabase
        .from('profiles')
        .update({ avatar_url: publicUrl })
        .eq('id', authUser.id)
      if (error) return { success: false, error: error.message }
      const { profile: refreshed } = await synchronizeAuthSession(session)
      await loadAllData(refreshed)
      return { success: true, url: publicUrl }
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to upload avatar.',
      }
    }
  }

  // --- Doctor Actions ---
  const updateSchedule = async (newSchedule: DoctorScheduleDay[]): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    if (!currentDoctor) return { success: false, error: 'Authenticated doctor profile required.' }

    const rows = newSchedule.map((day) => ({
      doctor_id: currentDoctor.id,
      day_of_week: day.day,
      is_available: day.isAvailable,
      slot_duration_minutes: 20,
      intervals: day.isAvailable
        ? day.intervals.map((iv) => ({ startTime: iv.startTime, endTime: iv.endTime }))
        : [],
    }))

    const { error } = await supabase
      .from('doctor_schedules')
      .upsert(rows, { onConflict: 'doctor_id,day_of_week' })

    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const addBlackoutDate = async (
    date: string,
    reason: string,
    reasonBn?: string
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    if (!currentDoctor) return { success: false, error: 'Authenticated doctor profile required.' }

    const { error } = await supabase.from('blackout_dates').insert({
      doctor_id: currentDoctor.id,
      date,
      reason: reason.trim(),
      reason_bn: (reasonBn || reason).trim(),
    })

    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const removeBlackoutDate = async (id: string): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const { error } = await supabase.from('blackout_dates').delete().eq('id', id)
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const doctorDelayAppointments = async (
    appointmentIds: string[],
    delayMinutes: number,
    reason: string
  ): Promise<DelayAppointmentsResult> => {
    if (!isSupabaseConfigured) {
      return {
        success: false,
        delayedCount: 0,
        conflictCount: 0,
        message: 'Supabase is not configured.',
        error: 'Supabase is not configured.',
      }
    }

    const { data, error } = await supabase.rpc('doctor_delay_appointments', {
      p_appointment_ids: appointmentIds,
      p_delay_minutes: delayMinutes,
      p_reason: reason,
    })

    if (error) {
      return {
        success: false,
        delayedCount: 0,
        conflictCount: 0,
        message: error.message,
        error: error.message,
      }
    }

    const res = data as { delayed_count?: number; conflict_count?: number } | null
    const delayedCount = res?.delayed_count ?? 0
    const conflictCount = res?.conflict_count ?? 0

    await refreshAllData()

    return {
      success: true,
      delayedCount,
      conflictCount,
      message: `Adjusted ${delayedCount} appointment(s). ${
        conflictCount > 0
          ? `${conflictCount} appointment(s) exceeded the 11:00 PM buffer.`
          : 'All appointments shifted cleanly in Supabase.'
      }`,
    }
  }

  const doctorCancelAppointment = async (
    appointmentId: string,
    reason: string
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const { error } = await supabase.rpc('cancel_appointment_doctor', {
      p_appointment_id: appointmentId,
      p_reason: reason,
    })
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const updateAppointmentStatus = async (
    appointmentId: string,
    status: AppointmentStatus
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const { error } = await supabase.rpc('update_appointment_status', {
      p_appointment_id: appointmentId,
      p_status: status,
    })
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const enterConsultationCall = async (
    appointmentId: string,
    role: 'doctor' | 'patient'
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const { error } = await supabase.rpc('enter_consultation_call', {
      p_appointment_id: appointmentId,
      p_role: role,
    })
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const heartbeatConsultationCall = async (
    appointmentId: string,
    role: 'doctor' | 'patient'
  ): Promise<void> => {
    if (!isSupabaseConfigured) return
    await supabase.rpc('heartbeat_consultation_call', {
      p_appointment_id: appointmentId,
      p_role: role,
    })
  }

  const leaveConsultationCall = async (
    appointmentId: string,
    role: 'doctor' | 'patient'
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const { error } = await supabase.rpc('leave_consultation_call', {
      p_appointment_id: appointmentId,
      p_role: role,
    })
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const uploadCallScreenshot = async (input: {
    appointmentId: string
    meetingRoomId: string
    appointmentCustomId?: string
    doctorName: string
    patientName: string
    capturedByRole: 'doctor' | 'patient'
    doctorPresent: boolean
    patientPresent: boolean
    elapsedSeconds: number
    captureSource: string
    blob: Blob
  }): Promise<ActionResult> => {
    if (!isSupabaseConfigured || !authUser) {
      return { success: false, error: 'Authenticated Supabase session required.' }
    }
    const capturedDate = getClinicScreenshotDateIso()
    let storagePath: string | null = null
    try {
      storagePath = await uploadCallScreenshotJpg({
        meetingRoomId: input.meetingRoomId,
        capturedDate,
        role: input.capturedByRole,
        blob: input.blob,
      })
      const presentParticipants = describePresentParticipants(
        input.doctorPresent,
        input.patientPresent,
        input.doctorName,
        input.patientName
      )
      const { error } = await supabase.from('call_screenshots').insert({
        appointment_id: input.appointmentId,
        meeting_room_id: input.meetingRoomId,
        appointment_custom_id: input.appointmentCustomId || null,
        doctor_name: input.doctorName,
        patient_name: input.patientName,
        captured_by_role: input.capturedByRole,
        captured_by_user_id: authUser.id,
        present_participants: presentParticipants,
        doctor_present: input.doctorPresent,
        patient_present: input.patientPresent,
        elapsed_seconds: Math.max(0, Math.floor(input.elapsedSeconds)),
        storage_path: storagePath,
        capture_source: input.captureSource,
        captured_date: capturedDate,
      })
      if (error) {
        await supabase.storage.from(CALL_SCREENSHOTS_BUCKET).remove([storagePath]).catch(() => undefined)
        return { success: false, error: error.message }
      }
      return { success: true }
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Unable to upload call screenshot.',
      }
    }
  }

  const getCallScreenshotUrl = useCallback(async (storagePath: string): Promise<string | null> => {
    if (!isSupabaseConfigured || !storagePath) return null
    try {
      return await createCallScreenshotSignedUrl(storagePath, 300)
    } catch {
      return null
    }
  }, [])

  const purgeExpiredCallScreenshots = useCallback(async (): Promise<number> => {
    if (!isSupabaseConfigured || !authUser || authUser.role !== 'admin') return 0
    try {
      const { data: fnData, error: fnErr } = await supabase.functions.invoke(
        'purge-expired-call-screenshots'
      )
      if (!fnErr && typeof fnData?.deleted === 'number') {
        if (fnData.deleted > 0) {
          await refreshAllData()
        }
        return fnData.deleted
      }
    } catch {
      // Fall back to admin RPC + Storage removal below
    }
    try {
      const { data: expiredRows } = await supabase.rpc('list_expired_call_screenshots', {
        p_limit: 200,
      })
      const rows = Array.isArray(expiredRows)
        ? (expiredRows as Array<{ id: string; storage_path: string }>)
        : []
      if (rows.length === 0) return 0
      const paths = rows.map((r) => r.storage_path).filter(Boolean)
      if (paths.length > 0) {
        const { error: rmErr } = await supabase.storage.from(CALL_SCREENSHOTS_BUCKET).remove(paths)
        if (rmErr) return 0
      }
      const { data: deletedCount } = await supabase.rpc('delete_expired_call_screenshot_rows', {
        p_ids: rows.map((r) => r.id),
      })
      await refreshAllData()
      return Number(deletedCount || 0)
    } catch {
      return 0
    }
  }, [authUser, refreshAllData])

  const saveClinicalNotes = async (
    appointmentId: string,
    notes: string,
    prescription?: DbPrescription
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const payload: { clinical_notes: string; prescription?: DbPrescription } = {
      clinical_notes: notes,
    }
    if (prescription) payload.prescription = prescription
    const { error } = await supabase.from('appointments').update(payload).eq('id', appointmentId)
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const completeConsultation = async (
    appointmentId: string,
    notes: string,
    prescription: DbPrescription
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const { error } = await supabase.rpc('complete_consultation', {
      p_appointment_id: appointmentId,
      p_clinical_notes: notes,
      p_prescription: prescription,
    })
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const respondToReview = async (reviewId: string, responseText: string): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const { error } = await supabase
      .from('reviews')
      .update({ doctor_response: responseText.trim() })
      .eq('id', reviewId)
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const updateDoctorProfile = async (
    doctorId: string,
    updates: Partial<Doctor>
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const doc = doctors.find((d) => d.id === doctorId)

    const doctorUpdate: Record<string, unknown> = {}
    if (updates.degrees !== undefined) doctorUpdate.degrees = updates.degrees
    if (updates.affiliation !== undefined) doctorUpdate.affiliation = updates.affiliation
    if (updates.affiliationBn !== undefined) doctorUpdate.affiliation_bn = updates.affiliationBn
    if (updates.about !== undefined) doctorUpdate.about = updates.about
    if (updates.aboutBn !== undefined) doctorUpdate.about_bn = updates.aboutBn
    if (updates.isOnline !== undefined) doctorUpdate.is_online = updates.isOnline
    if (updates.languages !== undefined) doctorUpdate.languages = updates.languages
    if (updates.languagesBn !== undefined) doctorUpdate.languages_bn = updates.languagesBn
    if (updates.experienceYears !== undefined) doctorUpdate.experience_years = updates.experienceYears
    if (updates.specialty !== undefined) doctorUpdate.specialty = updates.specialty
    if (updates.specialtyBn !== undefined) doctorUpdate.specialty_bn = updates.specialtyBn
    // Admin-only guarded columns (database trigger blocks non-admins!)
    if (authUser?.role === 'admin') {
      if (updates.consultationFee !== undefined) doctorUpdate.consultation_fee = updates.consultationFee
      if (updates.isVerified !== undefined) doctorUpdate.is_verified = updates.isVerified
      if (updates.status !== undefined) doctorUpdate.status = updates.status
      if (updates.bmdcRegNumber !== undefined) doctorUpdate.bmdc_reg_number = updates.bmdcRegNumber
    }

    if (Object.keys(doctorUpdate).length > 0) {
      const { error } = await supabase.from('doctors').update(doctorUpdate).eq('id', doctorId)
      if (error) return { success: false, error: error.message }
    }

    const profileUserId = doc?.userId
    if (profileUserId) {
      const profileUpdate: Record<string, unknown> = {}
      if (updates.name !== undefined) profileUpdate.full_name = updates.name
      if (updates.nameBn !== undefined) profileUpdate.full_name_bn = updates.nameBn
      if (updates.phone !== undefined) profileUpdate.phone = updates.phone
      if (updates.age !== undefined && updates.age > 0) profileUpdate.age = updates.age
      if (Object.keys(profileUpdate).length > 0) {
        const { error } = await supabase.from('profiles').update(profileUpdate).eq('id', profileUserId)
        if (error) return { success: false, error: error.message }
      }
    }

    await refreshAllData()
    return { success: true }
  }

  // --- Admin Actions ---
  const addDoctor = async (payload: CreateDoctorPayload): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const { error } = await supabase.rpc('admin_create_doctor', {
      p_email: payload.email.trim(),
      p_password: payload.password,
      p_full_name: payload.fullName.trim(),
      p_full_name_bn: (payload.fullNameBn || payload.fullName).trim(),
      p_bmdc_reg_number: payload.bmdcRegNumber.trim(),
      p_degrees: payload.degrees.trim(),
      p_specialty: payload.specialty,
      p_consultation_fee: payload.consultationFee,
      p_affiliation: payload.affiliation.trim(),
      p_gender: payload.gender,
    })
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const dispatchDoctorDecisionEmail = async (payload: {
    to?: string
    doctorName?: string
    decision: 'APPROVED' | 'REJECTED' | 'INFO_REQUESTED'
    message?: string
    consultationFee?: number
    bmdcRegNumber?: string
  }): Promise<{ sent: boolean; note: string }> => {
    if (!payload.to || !session?.access_token || typeof fetch !== 'function') {
      return { sent: false, note: 'In-app notification delivered.' }
    }
    try {
      const res = await fetch('/api/notifications/doctor-decision', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(payload),
      })
      const data = (await res.json().catch(() => ({}))) as {
        sent?: boolean
        provider?: string
        reason?: string
        error?: string
      }
      if (res.ok && data.sent) {
        return {
          sent: true,
          note: `In-app notification and confirmation email sent to ${payload.to}.`,
        }
      }
      return {
        sent: false,
        note:
          data.reason ||
          data.error ||
          'In-app notification delivered (configure RESEND_API_KEY in Vercel for external email delivery).',
      }
    } catch {
      return {
        sent: false,
        note: 'In-app notification delivered (email service unreachable).',
      }
    }
  }

  const approveDoctorApplication = async (
    applicationId: string,
    consultationFee?: number
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const targetApp = doctorApplications.find((a) => a.id === applicationId)
    const { error } = await supabase.rpc('admin_approve_doctor_application', {
      p_application_id: applicationId,
      p_consultation_fee: consultationFee && consultationFee > 0 ? Math.round(consultationFee) : null,
    })
    if (error) return { success: false, error: error.message }

    const emailRes = await dispatchDoctorDecisionEmail({
      to: targetApp?.email,
      doctorName: targetApp?.fullName,
      decision: 'APPROVED',
      consultationFee: consultationFee || targetApp?.consultationFee,
      bmdcRegNumber: targetApp?.bmdcRegNumber,
    })

    await refreshAllData()
    return { success: true, message: emailRes.note }
  }

  const rejectDoctorApplication = async (
    applicationId: string,
    reason?: string
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const targetApp = doctorApplications.find((a) => a.id === applicationId)
    const { error } = await supabase.rpc('admin_reject_doctor_application', {
      p_application_id: applicationId,
      p_reason: reason?.trim() || null,
    })
    if (error) return { success: false, error: error.message }

    const emailRes = await dispatchDoctorDecisionEmail({
      to: targetApp?.email,
      doctorName: targetApp?.fullName,
      decision: 'REJECTED',
      message: reason?.trim() || undefined,
      bmdcRegNumber: targetApp?.bmdcRegNumber,
    })

    await refreshAllData()
    return { success: true, message: emailRes.note }
  }

  const requestMoreInfoDoctorApplication = async (
    applicationId: string,
    message: string
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    if (!message.trim()) {
      return { success: false, error: 'Please enter the details or documents needed from the doctor.' }
    }
    const targetApp = doctorApplications.find((a) => a.id === applicationId)
    const { error } = await supabase.rpc('admin_request_more_info', {
      p_application_id: applicationId,
      p_message: message.trim(),
    })
    if (error) return { success: false, error: error.message }

    const emailRes = await dispatchDoctorDecisionEmail({
      to: targetApp?.email,
      doctorName: targetApp?.fullName,
      decision: 'INFO_REQUESTED',
      message: message.trim(),
      bmdcRegNumber: targetApp?.bmdcRegNumber,
    })

    await refreshAllData()
    return { success: true, message: emailRes.note }
  }

  const updateDoctorApplication = async (
    applicationId: string,
    updates: UpdateDoctorApplicationPayload
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const targetApp = doctorApplications.find((a) => a.id === applicationId)
    if (!targetApp) {
      return { success: false, error: 'Doctor application not found.' }
    }

    let finalDocuments: DoctorCredentialDocument[] | null = null
    if (updates.existingDocuments !== undefined || (updates.newCredentialFiles && updates.newCredentialFiles.length > 0)) {
      const merged: DoctorCredentialDocument[] = [
        ...(updates.existingDocuments ?? targetApp.documents),
      ]
      if (updates.newCredentialFiles && updates.newCredentialFiles.length > 0) {
        try {
          for (const item of updates.newCredentialFiles) {
            const uploaded = await uploadDoctorCredentialFile(
              targetApp.userId,
              item.type,
              item.label,
              item.file
            )
            merged.push(uploaded)
          }
        } catch (err) {
          return {
            success: false,
            error: err instanceof Error ? err.message : 'Failed to upload credential document.',
          }
        }
      }
      finalDocuments = merged
    }

    const { error } = await supabase.rpc('admin_update_doctor_application', {
      p_application_id: applicationId,
      p_full_name: updates.fullName?.trim() || null,
      p_full_name_bn: updates.fullNameBn?.trim() || null,
      p_phone: updates.phone !== undefined ? updates.phone.trim() : null,
      p_bmdc_reg_number: updates.bmdcRegNumber?.trim() || null,
      p_nid_number: updates.nidNumber !== undefined ? updates.nidNumber.trim() : null,
      p_degrees: updates.degrees?.trim() || null,
      p_specialty: updates.specialty?.trim() || null,
      p_affiliation: updates.affiliation?.trim() || null,
      p_gender: updates.gender || null,
      p_consultation_fee:
        updates.consultationFee && updates.consultationFee > 0
          ? Math.round(updates.consultationFee)
          : null,
      p_admin_notes: updates.adminNotes !== undefined ? updates.adminNotes.trim() : null,
      p_documents: finalDocuments,
    })

    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const getDoctorCredentialUrl = async (storagePath: string): Promise<string> => {
    return createDoctorCredentialSignedUrl(storagePath)
  }

  const updateDoctor = async (doctorId: string, updates: Partial<Doctor>): Promise<ActionResult> => {
    return updateDoctorProfile(doctorId, updates)
  }

  const toggleDoctorStatus = async (doctorId: string): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const doc = doctors.find((d) => d.id === doctorId)
    if (!doc) return { success: false, error: 'Doctor not found.' }
    const nextStatus = doc.status === 'inactive' ? 'active' : 'inactive'
    const { error } = await supabase.from('doctors').update({ status: nextStatus }).eq('id', doctorId)
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const toggleDoctorVerification = async (doctorId: string): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const doc = doctors.find((d) => d.id === doctorId)
    if (!doc) return { success: false, error: 'Doctor not found.' }
    const { error } = await supabase
      .from('doctors')
      .update({ is_verified: !doc.isVerified })
      .eq('id', doctorId)
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const updatePatientStatus = async (
    patientId: string,
    status: 'active' | 'suspended'
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const pat = patients.find((p) => p.id === patientId)
    if (!pat?.userId) return { success: false, error: 'Patient user ID not found.' }
    const { error } = await supabase
      .from('profiles')
      .update({ account_status: status })
      .eq('id', pat.userId)
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const updatePatientProfile = async (
    patientId: string,
    updates: Partial<PatientProfile>
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const pat = patients.find((p) => p.id === patientId)

    const patientUpdate: Record<string, unknown> = {}
    if (updates.name !== undefined) patientUpdate.patient_name = updates.name
    if (updates.age !== undefined) patientUpdate.age = updates.age
    if (updates.gender !== undefined) patientUpdate.gender = updates.gender
    if (updates.bloodGroup !== undefined && updates.bloodGroup !== '') {
      patientUpdate.blood_group = updates.bloodGroup
    }
    if (updates.address !== undefined) patientUpdate.address = updates.address
    if (updates.emergencyContact !== undefined) {
      patientUpdate.emergency_contact = updates.emergencyContact
    }
    if (updates.allergies !== undefined) patientUpdate.allergies = updates.allergies
    if (updates.chronicConditions !== undefined) {
      patientUpdate.chronic_conditions = updates.chronicConditions
    }

    if (Object.keys(patientUpdate).length > 0) {
      const { error } = await supabase.from('patients').update(patientUpdate).eq('id', patientId)
      if (error) return { success: false, error: error.message }
    }

    const userId = pat?.userId || authUser?.id
    if (userId) {
      const profileUpdate: Record<string, unknown> = {}
      if (updates.name !== undefined) profileUpdate.full_name = updates.name
      if (updates.nameBn !== undefined) profileUpdate.full_name_bn = updates.nameBn
      if (updates.phone !== undefined) profileUpdate.phone = updates.phone
      if (updates.age !== undefined && updates.age > 0) profileUpdate.age = updates.age
      if (updates.preferredLanguage !== undefined) {
        profileUpdate.preferred_language = updates.preferredLanguage
      }
      if (Object.keys(profileUpdate).length > 0) {
        const { error } = await supabase.from('profiles').update(profileUpdate).eq('id', userId)
        if (error) return { success: false, error: error.message }
      }
    }

    const { profile: refreshed } = await synchronizeAuthSession(session)
    await loadAllData(refreshed)
    return { success: true }
  }

  const moderateReview = async (
    reviewId: string,
    status: 'visible' | 'hidden' | 'under_review'
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const { error } = await supabase.from('reviews').update({ status }).eq('id', reviewId)
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const resolveDispute = async (
    disputeId: string,
    notes: string,
    grantRefund: boolean
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const { error } = await supabase.rpc('admin_resolve_dispute', {
      p_dispute_id: disputeId,
      p_notes: notes,
      p_grant_refund: grantRefund,
    })
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  const processRefund = async (
    transactionId: string,
    refundReason: string
  ): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const { error } = await supabase.rpc('admin_process_refund', {
      p_transaction_id: transactionId,
      p_refund_reason: refundReason,
    })
    if (error) return { success: false, error: error.message }
    await refreshAllData()
    return { success: true }
  }

  // --- Notifications ---
  const markNotificationAsRead = async (id: string): Promise<ActionResult> => {
    if (!isSupabaseConfigured) return { success: false, error: 'Supabase is not configured.' }
    const { error } = await supabase.from('notifications').update({ read: true }).eq('id', id)
    if (error) return { success: false, error: error.message }
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
    return { success: true }
  }

  const markAllNotificationsAsRead = async (): Promise<ActionResult> => {
    if (!isSupabaseConfigured || !authUser) {
      return { success: false, error: 'Authentication required.' }
    }
    const { error } = await supabase
      .from('notifications')
      .update({ read: true })
      .eq('recipient_id', authUser.id)
      .eq('read', false)
    if (error) return { success: false, error: error.message }
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
    return { success: true }
  }

  const unreadNotificationCount = notifications.filter((n) => !n.read).length

  return (
    <AppContext.Provider
      value={{
        isSupabaseReady: isSupabaseConfigured,
        session,
        authUser,
        isAuthenticated: Boolean(session && authUser),
        authLoading,
        dataLoading,
        dataError,
        accountPortal,
        currentRole,
        currentPatient,
        currentDoctor,
        myDoctorApplication,
        applicantNotifications,
        signIn,
        signInWithGoogle,
        signUpPatient,
        signUpDoctorAccount,
        signUpDoctor,
        submitDoctorOnboarding,
        resubmitDoctorApplication,
        refreshMyDoctorApplication,
        signOut,
        refreshAllData,
        syncPatientsFromSupabase,
        specialties,
        doctors,
        doctorApplications,
        patients,
        appointments,
        doctorSchedules,
        schedule,
        blackoutDates,
        transactions,
        notifications,
        reviews,
        disputes,
        auditSessions,
        auditLogs,
        medicalRecords,
        callScreenshots,
        getScheduleForDoctor,
        fetchDoctorBookedSlots,
        bookAppointment,
        rescheduleAppointment,
        cancelAppointment,
        submitReview,
        createDispute,
        uploadMedicalRecord,
        deleteMedicalRecord,
        getMedicalRecordDownloadUrl,
        uploadUserAvatar,
        updateSchedule,
        addBlackoutDate,
        removeBlackoutDate,
        doctorDelayAppointments,
        doctorCancelAppointment,
        updateAppointmentStatus,
        enterConsultationCall,
        heartbeatConsultationCall,
        leaveConsultationCall,
        uploadCallScreenshot,
        getCallScreenshotUrl,
        purgeExpiredCallScreenshots,
        saveClinicalNotes,
        completeConsultation,
        respondToReview,
        updateDoctorProfile,
        addDoctor,
        approveDoctorApplication,
        rejectDoctorApplication,
        requestMoreInfoDoctorApplication,
        updateDoctorApplication,
        getDoctorCredentialUrl,
        updateDoctor,
        toggleDoctorStatus,
        toggleDoctorVerification,
        updatePatientStatus,
        updatePatientProfile,
        moderateReview,
        resolveDispute,
        processRefund,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        unreadNotificationCount,
      }}
    >
      {children}
    </AppContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useOptionalApp = () => {
  return useContext(AppContext)
}

// eslint-disable-next-line react-refresh/only-export-components
export const useApp = () => {
  const context = useContext(AppContext)
  if (!context) {
    throw new Error('useApp must be used within an AppProvider')
  }
  return context
}
