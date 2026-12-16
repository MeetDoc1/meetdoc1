import { postApiJson } from './apiConfig'
import type { VoiceCommandResult, VoiceRole } from '../types/voice'

export interface AskTriageRequestPayload {
  session_id: string
  message: string
  is_first_message: boolean
}

export interface AskTriageResponsePayload {
  session_id?: string
  status: string
  reply?: string
  final_answer?: string
  followup_question?: string
  followup_count?: number
  max_followups?: number
  disease?: string | null
  recommended_specialty?: string | null
  recommended_specialist?: string | null
  confidence?: string | null
  citation?: string | null
  is_emergency?: boolean
  specialist_reason?: string | null
  knowledge_source?: string | null
  present_symptoms?: string[]
  ruled_out_symptoms?: string[]
}

export interface DraftSoapRequestPayload {
  patient_name: string
  chief_complaint: string
  chat_transcript: Array<{
    senderRole: string
    senderName?: string
    text: string
    time?: string
  }>
  current_notes: string
  shared_records: string[]
  language?: 'en' | 'bn'
}

export interface DraftSoapResponsePayload {
  status: string
  soap_notes: string
  suggested_diagnosis: string
  patient_advice: string
  patient_advice_bn: string
  provider: string
}

export interface InterpretRecordRequestPayload {
  title: string
  record_type: string
  file_name?: string
  file_base64?: string
  mime_type?: string
  text_excerpt?: string
}

export interface InterpretRecordResponsePayload {
  status: string
  summary: string
  summary_bn: string
  findings: string[]
  findings_bn: string[]
  disclaimer: string
  provider: string
}

export function askMedicalTriageWithAi(payload: AskTriageRequestPayload): Promise<AskTriageResponsePayload> {
  return postApiJson<AskTriageResponsePayload>('/ask', payload)
}

export async function resetTriageSessionWithAi(sessionId: string): Promise<void> {
  try {
    await postApiJson<{ status: string }>('/reset-session', { session_id: sessionId })
  } catch {
    // Ignore network errors when resetting ephemeral AI session
  }
}

export function draftSoapNotesWithAi(payload: DraftSoapRequestPayload): Promise<DraftSoapResponsePayload> {
  return postApiJson<DraftSoapResponsePayload>('/draft-soap', payload)
}

export function interpretMedicalRecordWithAi(
  payload: InterpretRecordRequestPayload
): Promise<InterpretRecordResponsePayload> {
  return postApiJson<InterpretRecordResponsePayload>('/interpret-record', payload)
}

export interface TranscribeAudioRequestPayload {
  audio_base64: string
  mime_type: string
  language: 'en' | 'bn'
  mode: 'command' | 'dictation'
}

export interface TranscribeAudioResponsePayload {
  status: string
  transcript: string
  provider: string
  model: string
  language: string
  mode: string
}

export interface VoiceCommandRequestPayload {
  transcript: string
  role: VoiceRole
  language: 'en' | 'bn'
  current_route?: string
}

export function transcribeVoiceAudioWithAi(
  payload: TranscribeAudioRequestPayload
): Promise<TranscribeAudioResponsePayload> {
  return postApiJson<TranscribeAudioResponsePayload>('/transcribe', payload)
}

export function parseVoiceCommandWithAi(
  payload: VoiceCommandRequestPayload
): Promise<VoiceCommandResult> {
  return postApiJson<VoiceCommandResult>('/voice-command', payload)
}
