import { supabase, isSupabaseConfigured } from './supabase'

export const AVATARS_BUCKET = 'avatars'
export const MEDICAL_VAULT_BUCKET = 'medical_vault'

const MAX_AVATAR_BYTES = 5 * 1024 * 1024 // 5 MB (matches 04_storage.sql)
const MAX_MEDICAL_BYTES = 20 * 1024 * 1024 // 20 MB (matches 04_storage.sql)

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
