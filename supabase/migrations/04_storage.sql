-- ============================================================================
-- MeetDoc — Migration 04: Storage Buckets & File Privacy Policies
-- Architecture: Supabase Storage (Public Avatars & HIPAA-Grade Private Medical Vault)
-- Idempotent: Can be safely re-run without duplicate policy errors
-- ============================================================================

-- 1. Create Storage Buckets
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES 
  ('avatars', 'avatars', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']),
  ('medical_vault', 'medical_vault', false, 20971520, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ----------------------------------------------------------------------------
-- 2. Avatars Bucket Policies (Public Read, Owner Write)
-- ----------------------------------------------------------------------------
-- Public read access for profile pictures
DROP POLICY IF EXISTS "avatars_public_select" ON storage.objects;
CREATE POLICY "avatars_public_select" ON storage.objects
  FOR SELECT USING (bucket_id = 'avatars');

-- Users can upload/update avatars in their own designated folder: avatars/{user_id}/*
DROP POLICY IF EXISTS "avatars_user_insert" ON storage.objects;
CREATE POLICY "avatars_user_insert" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'avatars'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "avatars_user_update" ON storage.objects;
CREATE POLICY "avatars_user_update" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'avatars'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "avatars_user_delete" ON storage.objects;
CREATE POLICY "avatars_user_delete" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'avatars'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ----------------------------------------------------------------------------
-- 3. Medical Vault Bucket Policies (Strict Clinical Privacy)
-- Path Structure: medical_vault/{patient_user_id}/*
-- ESTABLISHED RULE: Admins DO NOT have unrestricted access to private patient medical documents
-- ----------------------------------------------------------------------------
-- Patient reads own files; Attending doctor reads if authorized consultation exists; ADMINS ARE BLOCKED
DROP POLICY IF EXISTS "medical_vault_select" ON storage.objects;
CREATE POLICY "medical_vault_select" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'medical_vault'
    AND (
      -- Patient owner
      (storage.foldername(name))[1] = auth.uid()::text
      OR
      -- Attending doctor with scheduled or completed consultation
      EXISTS (
        SELECT 1 FROM public.appointments a
        JOIN public.doctors d ON d.id = a.doctor_id
        JOIN public.patients p ON p.id = a.patient_id
        WHERE p.user_id::text = (storage.foldername(storage.objects.name))[1]
          AND d.user_id = auth.uid()
          AND a.status IN ('UPCOMING', 'IN_PROGRESS', 'COMPLETED')
      )
    )
  );

-- Patient can upload to their own folder; Doctor can upload e-prescription to patient folder
DROP POLICY IF EXISTS "medical_vault_insert" ON storage.objects;
CREATE POLICY "medical_vault_insert" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'medical_vault'
    AND (
      -- Patient uploading own record
      (storage.foldername(name))[1] = auth.uid()::text
      OR
      -- Consulting doctor writing e-prescription to patient's folder
      EXISTS (
        SELECT 1 FROM public.appointments a
        JOIN public.doctors d ON d.id = a.doctor_id
        JOIN public.patients p ON p.id = a.patient_id
        WHERE p.user_id::text = (storage.foldername(storage.objects.name))[1]
          AND d.user_id = auth.uid()
          AND a.status IN ('UPCOMING', 'IN_PROGRESS', 'COMPLETED')
      )
    )
  );

-- Patient can delete their own uploaded documents
DROP POLICY IF EXISTS "medical_vault_delete" ON storage.objects;
CREATE POLICY "medical_vault_delete" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'medical_vault'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
