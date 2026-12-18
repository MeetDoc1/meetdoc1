export type VoiceRole = 'public' | 'patient' | 'doctor' | 'admin'

export type VoiceActionType =
  | 'navigate'
  | 'find_doctors'
  | 'ask_ai'
  | 'set_language'
  | 'set_theme'
  | 'refresh'
  | 'open_help'
  | 'reply'
  | 'emergency_alert'
  | 'unknown'

export type VoiceTarget =
  | 'home'
  | 'doctors'
  | 'about'
  | 'faq'
  | 'login'
  | 'register'
  | 'dashboard'
  | 'find_doctors'
  | 'appointments'
  | 'ai_assistant'
  | 'medical_records'
  | 'notifications'
  | 'profile'
  | 'schedule'
  | 'patients'
  | 'consultations'
  | 'admin_doctors'
  | 'admin_patients'
  | 'admin_appointments'
  | 'admin_transactions'
  | 'admin_reviews'
  | 'admin_audit'
  | 'admin_security'
  | 'admin_records'
  | 'admin_reports'

export interface VoiceCommandParams {
  specialty?: string | null
  query?: string | null
  prompt?: string | null
  language?: 'en' | 'bn' | null
  theme?: 'light' | 'dark' | null
}

export interface VoiceCommandResult {
  action: VoiceActionType
  target: VoiceTarget | null
  params: VoiceCommandParams
  confidence: 'high' | 'medium' | 'low'
  reply_en: string
  reply_bn: string
  requires_confirmation: boolean
  source: 'local' | 'ai'
}

export type VoiceEngineMode = 'whisper' | 'native'
