import { supabase, isSupabaseConfigured } from './supabase'

export const AVATARS_BUCKET = 'avatars'
export const MEDICAL_VAULT_BUCKET = 'medical_vault'
export const DOCTOR_CREDENTIALS_BUCKET = 'doctor_credentials'
export const CALL_SCREENSHOTS_BUCKET = 'call_screenshots'
export const CALL_AUDIO_BUCKET = 'call_audio_recordings'

const MAX_AVATAR_BYTES = 5 * 1024 * 1024 // 5 MB (matches 04_storage.sql)
const MAX_MEDICAL_BYTES = 20 * 1024 * 1024 // 20 MB (matches 04_storage.sql)
const MAX_CREDENTIAL_BYTES = 10 * 1024 * 1024 // 10 MB (matches 10_doctor_credentials_and_info_request.sql)

const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']
const ALLOWED_MEDICAL_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']

function sanitizeFileName(name: string): string {
  return name
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 120)
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

/**
 * Uploads a user's avatar to the public `avatars` bucket at `{userId}/{timestamp}_{file}`.
 * Returns the public URL stored in `profiles.avatar_url`.
 */
export async function uploadAvatarFile(userId: string, file: File): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to web/.env.')
  }
  if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
    throw new Error('Unsupported avatar format. Allowed: JPEG, PNG, WebP, SVG.')
  }
  if (file.size > MAX_AVATAR_BYTES) {
    throw new Error('Avatar image exceeds the 5 MB limit.')
  }

  const path = `${userId}/${Date.now()}_${sanitizeFileName(file.name)}`
  const { error } = await supabase.storage.from(AVATARS_BUCKET).upload(path, file, {
    cacheControl: '3600',
    upsert: true,
    contentType: file.type,
  })
  if (error) {
    throw new Error(`Avatar upload failed: ${error.message}`)
  }

  const { data } = supabase.storage.from(AVATARS_BUCKET).getPublicUrl(path)
  return data.publicUrl
}

/**
 * Uploads a private medical document to `medical_vault/{patientUserId}/{timestamp}_{file}`.
 * Medical vault files are NEVER publicly accessible; downloads require short-lived signed URLs.
 */
export async function uploadMedicalVaultFile(
  patientUserId: string,
  file: File
): Promise<{ storagePath: string; fileName: string; fileSize: string }> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to web/.env.')
  }
  if (!ALLOWED_MEDICAL_TYPES.includes(file.type)) {
    throw new Error('Unsupported file format. Allowed: PDF, JPEG, PNG, WebP.')
  }
  if (file.size > MAX_MEDICAL_BYTES) {
    throw new Error('Medical document exceeds the 20 MB limit.')
  }

  const cleanName = sanitizeFileName(file.name)
  const storagePath = `${patientUserId}/${Date.now()}_${cleanName}`

  const { error } = await supabase.storage.from(MEDICAL_VAULT_BUCKET).upload(storagePath, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type,
  })
  if (error) {
    throw new Error(`Medical file upload failed: ${error.message}`)
  }

  return {
    storagePath,
    fileName: file.name,
    fileSize: formatFileSize(file.size),
  }
}

/**
 * Creates a short-lived signed URL (default 5 minutes) for private medical documents.
 * Enforced by `medical_vault_select` RLS policy in 04_storage.sql.
 */
export async function createMedicalVaultSignedUrl(
  storagePath: string,
  expiresInSeconds = 300
): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured.')
  }
  const { data, error } = await supabase.storage
    .from(MEDICAL_VAULT_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds)

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Unable to generate secure download link.')
  }
  return data.signedUrl
}

/**
 * Deletes a private medical file from `medical_vault`.
 */
export async function deleteMedicalVaultFile(storagePath: string): Promise<void> {
  if (!isSupabaseConfigured) return
  const { error } = await supabase.storage.from(MEDICAL_VAULT_BUCKET).remove([storagePath])
  if (error) {
    throw new Error(`Failed to remove stored file: ${error.message}`)
  }
}

export interface UploadedCredentialDocument {
  type: 'bmdc_certificate' | 'nid' | 'medical_degree' | 'other'
  label: string
  fileName: string
  fileSize: string
  storagePath: string
  uploadedAt: string
}

/**
 * Uploads a doctor verification document (BMDC Certificate, NID, Degree)
 * to private bucket `doctor_credentials/{userId}/{type}_{timestamp}_{file}`.
 */
export async function uploadDoctorCredentialFile(
  userId: string,
  docType: UploadedCredentialDocument['type'],
  label: string,
  file: File
): Promise<UploadedCredentialDocument> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to web/.env.')
  }
  if (!ALLOWED_MEDICAL_TYPES.includes(file.type)) {
    throw new Error(`Unsupported format for ${label}. Allowed: PDF, JPEG, PNG, WebP.`)
  }
  if (file.size > MAX_CREDENTIAL_BYTES) {
    throw new Error(`${label} exceeds the 10 MB file size limit.`)
  }

  const cleanName = sanitizeFileName(file.name)
  const storagePath = `${userId}/${docType}_${Date.now()}_${cleanName}`

  const { error } = await supabase.storage.from(DOCTOR_CREDENTIALS_BUCKET).upload(storagePath, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type,
  })
  if (error) {
    throw new Error(`Failed to upload ${label}: ${error.message}`)
  }

  return {
    type: docType,
    label,
    fileName: file.name,
    fileSize: formatFileSize(file.size),
    storagePath,
    uploadedAt: new Date().toISOString(),
  }
}

/**
 * Generates a short-lived signed URL (default 5 minutes) for inspecting a
 * doctor's private verification document (Admin or document owner only).
 */
export async function createDoctorCredentialSignedUrl(
  storagePath: string,
  expiresInSeconds = 300
): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured.')
  }
  const { data, error } = await supabase.storage
    .from(DOCTOR_CREDENTIALS_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds)

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Unable to generate secure document preview link.')
  }
  return data.signedUrl
}

/**
 * Uploads a randomized consultation proof JPG image to `call_screenshots` bucket
 * organized by `{meetingRoomId}/{capturedDate}/{timestamp}_{role}_{rand}.jpg`.
 */
export async function uploadCallScreenshotJpg(params: {
  meetingRoomId: string
  capturedDate: string
  role: 'doctor' | 'patient' | 'admin'
  blob: Blob
}): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured.')
  }
  const suffix = Math.random().toString(36).slice(2, 8)
  const storagePath = `${params.meetingRoomId}/${params.capturedDate}/${Date.now()}_${params.role}_${suffix}.jpg`
  const { error } = await supabase.storage
    .from(CALL_SCREENSHOTS_BUCKET)
    .upload(storagePath, params.blob, {
      cacheControl: '3600',
      upsert: false,
      contentType: 'image/jpeg',
    })
  if (error) {
    throw new Error(`Screenshot upload failed: ${error.message}`)
  }
  return storagePath
}

export async function createCallScreenshotSignedUrl(
  storagePath: string,
  expiresInSeconds = 300
): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured.')
  }
  const { data, error } = await supabase.storage
    .from(CALL_SCREENSHOTS_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds)
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Unable to generate screenshot preview URL.')
  }
  return data.signedUrl
}

/**
 * Uploads an ultra-compressed Opus consultation audio clip (~16 kbps mono) to
 * `call_audio_recordings/{meetingRoomId}/{recordedDate}/{timestamp}_{role}_{rand}.{ext}`.
 */
export async function uploadCallAudioBlob(params: {
  meetingRoomId: string
  recordedDate: string
  role: 'doctor' | 'patient'
  blob: Blob
  mimeType: string
}): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured.')
  }
  const cleanMime = (params.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase()
  const ext = cleanMime === 'audio/ogg' ? 'ogg' : cleanMime === 'audio/mp4' ? 'm4a' : 'webm'
  const suffix = Math.random().toString(36).slice(2, 8)
  const storagePath = `${params.meetingRoomId}/${params.recordedDate}/${Date.now()}_${params.role}_${suffix}.${ext}`
  const { error } = await supabase.storage
    .from(CALL_AUDIO_BUCKET)
    .upload(storagePath, params.blob, {
      cacheControl: '3600',
      upsert: false,
      contentType: cleanMime,
    })
  if (error) {
    throw new Error(`Audio upload failed: ${error.message}`)
  }
  return storagePath
}

export async function createCallAudioSignedUrl(
  storagePath: string,
  expiresInSeconds = 600
): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured.')
  }
  const { data, error } = await supabase.storage
    .from(CALL_AUDIO_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds)
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Unable to generate secure audio playback URL.')
  }
  return data.signedUrl
}
