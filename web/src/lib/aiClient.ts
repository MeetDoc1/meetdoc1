const API_BASE_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '') || '/api'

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

async function postAiJson<TRes>(path: string, body: unknown): Promise<TRes> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    let detail = `AI service returned HTTP ${response.status}`
    try {
      const errJson = (await response.json()) as { detail?: string }
      if (errJson?.detail) detail = errJson.detail
    } catch {
      // Keep default status message
    }
    throw new Error(detail)
  }

  return (await response.json()) as TRes
}

export function draftSoapNotesWithAi(payload: DraftSoapRequestPayload): Promise<DraftSoapResponsePayload> {
  return postAiJson<DraftSoapResponsePayload>('/draft-soap', payload)
}

export function interpretMedicalRecordWithAi(
  payload: InterpretRecordRequestPayload
): Promise<InterpretRecordResponsePayload> {
  return postAiJson<InterpretRecordResponsePayload>('/interpret-record', payload)
}
