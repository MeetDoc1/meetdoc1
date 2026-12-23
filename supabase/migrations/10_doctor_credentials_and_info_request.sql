-- ============================================================================
-- MeetDoc — Migration 10: Doctor Credential Uploads, Admin Edit & Info Requests
-- Architecture: Safe, Non-Destructive, Idempotent Migration
-- Purpose:
--   1. Create private storage bucket `doctor_credentials` (BMDC certificates,
--      NID scans, medical degree certificates) with strict owner + admin RLS.
--   2. Extend public.doctor_applications with nid_number, documents (jsonb),
--      info_request_message, info_requested_at, applicant_response,
--      resubmitted_at, admin_notes, and status = 'INFO_REQUESTED'.
--   3. Update submit_doctor_application(...) and admin_approve_doctor_application(...)
--      to support credential documents, NID numbers, and INFO_REQUESTED approval.
--   4. Add RPCs:
--        - admin_request_more_info(p_application_id, p_message)
--        - admin_update_doctor_application(...)
--        - resubmit_doctor_application(...)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Private Storage Bucket: doctor_credentials (Admin + Applicant Only)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'doctor_credentials',
  'doctor_credentials',
  false,
  10485760, -- 10 MB per document
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Helper: allows newly signed-up doctor applicants to upload documents immediately
-- after auth.signUp() even when Supabase Email Confirmation is enabled (anon role).
CREATE OR REPLACE FUNCTION public.is_fresh_doctor_applicant_folder(p_folder text)
RETURNS boolean
STABLE
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid;
BEGIN
  IF p_folder IS NULL OR trim(p_folder) = '' THEN
    RETURN false;
  END IF;

  BEGIN
    v_uid := trim(p_folder)::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN false;
  END;

  RETURN EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = v_uid
      AND COALESCE(u.raw_user_meta_data->>'signup_intent', '') = 'doctor'
      AND u.created_at >= (now() - interval '15 minutes')
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_fresh_doctor_applicant_folder(text) TO anon, authenticated;

-- Storage RLS: Only Admin or authenticated owner can view/download credentials
DROP POLICY IF EXISTS "doctor_credentials_select" ON storage.objects;
CREATE POLICY "doctor_credentials_select" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'doctor_credentials'
    AND (
      public.is_admin()
      OR (
        auth.role() = 'authenticated'
        AND (storage.foldername(name))[1] = auth.uid()::text
      )
    )
  );

-- Storage RLS: Admin, authenticated owner, or freshly signed-up doctor applicant can upload
DROP POLICY IF EXISTS "doctor_credentials_insert" ON storage.objects;
CREATE POLICY "doctor_credentials_insert" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'doctor_credentials'
    AND (
      public.is_admin()
      OR (
        auth.role() = 'authenticated'
        AND (storage.foldername(name))[1] = auth.uid()::text
      )
      OR public.is_fresh_doctor_applicant_folder((storage.foldername(name))[1])
    )
  );

DROP POLICY IF EXISTS "doctor_credentials_update" ON storage.objects;
CREATE POLICY "doctor_credentials_update" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'doctor_credentials'
    AND (
      public.is_admin()
      OR (
        auth.role() = 'authenticated'
        AND (storage.foldername(name))[1] = auth.uid()::text
      )
    )
  );

DROP POLICY IF EXISTS "doctor_credentials_delete" ON storage.objects;
CREATE POLICY "doctor_credentials_delete" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'doctor_credentials'
    AND (
      public.is_admin()
      OR (
        auth.role() = 'authenticated'
        AND (storage.foldername(name))[1] = auth.uid()::text
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 2. Extend public.doctor_applications Schema & Status Check Constraint
-- ----------------------------------------------------------------------------
ALTER TABLE public.doctor_applications
  ADD COLUMN IF NOT EXISTS nid_number text,
  ADD COLUMN IF NOT EXISTS documents jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS info_request_message text,
  ADD COLUMN IF NOT EXISTS info_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS applicant_response text,
  ADD COLUMN IF NOT EXISTS resubmitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS admin_notes text;

-- Replace status CHECK constraint idempotently to allow INFO_REQUESTED
DO $$
DECLARE
  v_constraint record;
BEGIN
  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.doctor_applications'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.doctor_applications DROP CONSTRAINT IF EXISTS %I', v_constraint.conname);
  END LOOP;

  ALTER TABLE public.doctor_applications
    ADD CONSTRAINT doctor_applications_status_check
    CHECK (status IN ('PENDING', 'INFO_REQUESTED', 'APPROVED', 'REJECTED'));
END $$;

-- ----------------------------------------------------------------------------
-- 3. Updated RPC: submit_doctor_application (supports NID & uploaded documents)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.submit_doctor_application(
  uuid, text, text, text, text, text, text, text, text, integer, text
);
DROP FUNCTION IF EXISTS public.submit_doctor_application(
  uuid, text, text, text, text, text, text, text, text, integer, text, text, jsonb
);

CREATE OR REPLACE FUNCTION public.submit_doctor_application(
  p_user_id uuid,
  p_email text,
  p_full_name text,
  p_bmdc_reg_number text,
  p_specialty text,
  p_phone text DEFAULT NULL,
  p_degrees text DEFAULT 'MBBS',
  p_affiliation text DEFAULT 'Independent Practice',
  p_gender text DEFAULT 'male',
  p_consultation_fee integer DEFAULT 800,
  p_full_name_bn text DEFAULT NULL,
  p_nid_number text DEFAULT NULL,
  p_documents jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_auth_user record;
  v_existing_profile record;
  v_existing_app record;
  v_email text := lower(trim(COALESCE(p_email, '')));
  v_full_name text := trim(COALESCE(p_full_name, ''));
  v_full_name_bn text := COALESCE(NULLIF(trim(COALESCE(p_full_name_bn, '')), ''), trim(COALESCE(p_full_name, '')));
  v_bmdc text := trim(COALESCE(p_bmdc_reg_number, ''));
  v_specialty text := trim(COALESCE(p_specialty, ''));
  v_phone text := NULLIF(trim(COALESCE(p_phone, '')), '');
  v_nid text := NULLIF(trim(COALESCE(p_nid_number, '')), '');
  v_degrees text := COALESCE(NULLIF(trim(COALESCE(p_degrees, '')), ''), 'MBBS');
  v_affiliation text := COALESCE(NULLIF(trim(COALESCE(p_affiliation, '')), ''), 'Independent Practice');
  v_gender text := CASE WHEN lower(trim(COALESCE(p_gender, 'male'))) = 'female' THEN 'female' ELSE 'male' END;
  v_fee integer := COALESCE(p_consultation_fee, 800);
  v_docs jsonb := CASE WHEN jsonb_typeof(COALESCE(p_documents, '[]'::jsonb)) = 'array' THEN COALESCE(p_documents, '[]'::jsonb) ELSE '[]'::jsonb END;
  v_app_id uuid;
  v_admin record;
BEGIN
  IF p_user_id IS NULL OR v_email = '' OR v_full_name = '' OR v_bmdc = '' OR v_specialty = '' THEN
    RAISE EXCEPTION 'Full name, email, BMDC registration number, and specialty are required.';
  END IF;

  IF v_fee <= 0 THEN
    v_fee := 800;
  END IF;

  SELECT id, email, created_at, raw_user_meta_data
  INTO v_auth_user
  FROM auth.users
  WHERE id = p_user_id
    AND lower(email) = v_email;

  IF v_auth_user.id IS NULL THEN
    RAISE EXCEPTION 'Unable to verify newly created account. Please retry signup.';
  END IF;

  IF auth.uid() IS DISTINCT FROM p_user_id THEN
    IF COALESCE(v_auth_user.raw_user_meta_data->>'signup_intent', '') <> 'doctor'
       OR v_auth_user.created_at < (now() - interval '15 minutes') THEN
      RAISE EXCEPTION 'Unauthorized: Doctor application must be submitted immediately after signup.';
    END IF;
  END IF;

  SELECT id, role INTO v_existing_profile
  FROM public.profiles
  WHERE id = p_user_id;

  IF v_existing_profile.role IN ('doctor', 'admin')
     OR EXISTS (SELECT 1 FROM public.doctors WHERE user_id = p_user_id) THEN
    RAISE EXCEPTION 'This account is already registered with elevated privileges.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.doctors
    WHERE lower(bmdc_reg_number) = lower(v_bmdc)
  ) THEN
    RAISE EXCEPTION 'A registered doctor with BMDC number % already exists.', v_bmdc;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.doctor_applications
    WHERE lower(bmdc_reg_number) = lower(v_bmdc)
      AND status IN ('PENDING', 'INFO_REQUESTED')
      AND user_id <> p_user_id
  ) THEN
    RAISE EXCEPTION 'An active doctor application with BMDC number % already exists.', v_bmdc;
  END IF;

  SELECT * INTO v_existing_app
  FROM public.doctor_applications
  WHERE user_id = p_user_id;

  IF v_existing_app.id IS NOT NULL AND v_existing_app.status = 'APPROVED' THEN
    RAISE EXCEPTION 'Your doctor application has already been approved. Please sign in.';
  END IF;

  INSERT INTO public.doctor_applications (
    user_id,
    full_name,
    full_name_bn,
    email,
    phone,
    bmdc_reg_number,
    nid_number,
    degrees,
    specialty,
    affiliation,
    gender,
    consultation_fee,
    documents,
    status,
    rejection_reason,
    info_request_message,
    info_requested_at,
    reviewed_by,
    reviewed_at
  ) VALUES (
    p_user_id,
    v_full_name,
    v_full_name_bn,
    v_email,
    v_phone,
    v_bmdc,
    v_nid,
    v_degrees,
    v_specialty,
    v_affiliation,
    v_gender,
    v_fee,
    v_docs,
    'PENDING',
    NULL,
    NULL,
    NULL,
    NULL,
    NULL
  )
  ON CONFLICT (user_id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    full_name_bn = EXCLUDED.full_name_bn,
    email = EXCLUDED.email,
    phone = EXCLUDED.phone,
    bmdc_reg_number = EXCLUDED.bmdc_reg_number,
    nid_number = COALESCE(EXCLUDED.nid_number, public.doctor_applications.nid_number),
    degrees = EXCLUDED.degrees,
    specialty = EXCLUDED.specialty,
    affiliation = EXCLUDED.affiliation,
    gender = EXCLUDED.gender,
    consultation_fee = EXCLUDED.consultation_fee,
    documents = CASE
      WHEN jsonb_array_length(EXCLUDED.documents) > 0 THEN EXCLUDED.documents
      ELSE public.doctor_applications.documents
    END,
    status = 'PENDING',
    rejection_reason = NULL,
    reviewed_by = NULL,
    reviewed_at = NULL
  RETURNING id INTO v_app_id;

  FOR v_admin IN
    SELECT id FROM public.profiles WHERE role = 'admin' AND account_status = 'active'
  LOOP
    INSERT INTO public.notifications (
      recipient_role,
      recipient_id,
      title,
      title_bn,
      message,
      message_bn,
      category,
      link
    ) VALUES (
      'admin',
      v_admin.id,
      'New Doctor Registration Request',
      'নতুন ডাক্তার নিবন্ধন আবেদন',
      v_full_name || ' (' || v_specialty || ', BMDC: ' || v_bmdc || ') submitted a doctor application with ' || jsonb_array_length(v_docs)::text || ' document(s).',
      v_full_name || ' (' || v_specialty || ', বিএমডিসি: ' || v_bmdc || ') ' || jsonb_array_length(v_docs)::text || 'টি নথিসহ ডাক্তার নিবন্ধন আবেদন জমা দিয়েছেন।',
      'system',
      '/admin/doctors'
    );
  END LOOP;

  INSERT INTO public.audit_logs (
    action,
    actor_id,
    actor_name,
    actor_role,
    target,
    details,
    status
  ) VALUES (
    'Doctor Application Submitted',
    p_user_id,
    v_full_name,
    'doctor',
    v_full_name || ' (' || v_bmdc || ')',
    jsonb_build_object(
      'application_id', v_app_id,
      'email', v_email,
      'specialty', v_specialty,
      'bmdc_reg_number', v_bmdc,
      'nid_provided', v_nid IS NOT NULL,
      'document_count', jsonb_array_length(v_docs)
    ),
    'SUCCESS'
  );

  RETURN jsonb_build_object(
    'success', true,
    'application_id', v_app_id,
    'status', 'PENDING'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_doctor_application(
  uuid, text, text, text, text, text, text, text, text, integer, text, text, jsonb
) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. New RPC: admin_request_more_info (Admin requests extra docs/clarification)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_request_more_info(
  p_application_id uuid,
  p_message text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_app record;
  v_msg text := trim(COALESCE(p_message, ''));
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only platform administrators can request additional information.';
  END IF;

  IF v_msg = '' THEN
    RAISE EXCEPTION 'Please specify what additional information or documents are required from the doctor.';
  END IF;

  SELECT * INTO v_app
  FROM public.doctor_applications
  WHERE id = p_application_id
  FOR UPDATE;

  IF v_app.id IS NULL THEN
    RAISE EXCEPTION 'Doctor application not found.';
  END IF;

  IF v_app.status = 'APPROVED' THEN
    RAISE EXCEPTION 'Cannot request more information on an already approved application.';
  END IF;

  UPDATE public.doctor_applications
  SET status = 'INFO_REQUESTED',
      info_request_message = v_msg,
      info_requested_at = now(),
      reviewed_by = auth.uid(),
      reviewed_at = now()
  WHERE id = p_application_id;

  -- Notify the applicant (profiles.role is still 'patient' until approval)
  INSERT INTO public.notifications (
    recipient_role,
    recipient_id,
    title,
    title_bn,
    message,
    message_bn,
    category,
    link
  ) VALUES (
    'patient',
    v_app.user_id,
    'Additional Information Needed for Doctor Registration',
    'ডাক্তার নিবন্ধনের জন্য অতিরিক্ত তথ্য প্রয়োজন',
    'Admin requested additional details for your doctor application: ' || v_msg,
    'আপনার ডাক্তার নিবন্ধন আবেদনের জন্য অ্যাডমিন অতিরিক্ত তথ্য চেয়েছেন: ' || v_msg,
    'system',
    '/login'
  );

  INSERT INTO public.audit_logs (
    action,
    actor_id,
    actor_name,
    actor_role,
    target,
    details,
    status
  ) VALUES (
    'Doctor Application Info Requested',
    auth.uid(),
    'Platform Administrator',
    'admin',
    v_app.full_name || ' (' || v_app.bmdc_reg_number || ')',
    jsonb_build_object(
      'application_id', p_application_id,
      'user_id', v_app.user_id,
      'message', v_msg
    ),
    'SUCCESS'
  );

  RETURN jsonb_build_object(
    'success', true,
    'application_id', p_application_id,
    'status', 'INFO_REQUESTED'
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_request_more_info(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_request_more_info(uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. New RPC: admin_update_doctor_application (Admin edits/updates request)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_doctor_application(
  p_application_id uuid,
  p_full_name text DEFAULT NULL,
  p_full_name_bn text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_bmdc_reg_number text DEFAULT NULL,
  p_nid_number text DEFAULT NULL,
  p_degrees text DEFAULT NULL,
  p_specialty text DEFAULT NULL,
  p_affiliation text DEFAULT NULL,
  p_gender text DEFAULT NULL,
  p_consultation_fee integer DEFAULT NULL,
  p_admin_notes text DEFAULT NULL,
  p_documents jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_app record;
  v_bmdc text;
  v_fee integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only platform administrators can update doctor applications.';
  END IF;

  SELECT * INTO v_app
  FROM public.doctor_applications
  WHERE id = p_application_id
  FOR UPDATE;

  IF v_app.id IS NULL THEN
    RAISE EXCEPTION 'Doctor application not found.';
  END IF;

  v_bmdc := COALESCE(NULLIF(trim(COALESCE(p_bmdc_reg_number, '')), ''), v_app.bmdc_reg_number);
  v_fee := COALESCE(p_consultation_fee, v_app.consultation_fee);

  IF v_fee <= 0 THEN
    RAISE EXCEPTION 'Consultation fee must be greater than zero.';
  END IF;

  IF lower(v_bmdc) <> lower(v_app.bmdc_reg_number) THEN
    IF EXISTS (
      SELECT 1 FROM public.doctors
      WHERE lower(bmdc_reg_number) = lower(v_bmdc)
        AND user_id <> v_app.user_id
    ) THEN
      RAISE EXCEPTION 'Another registered doctor already uses BMDC number %.', v_bmdc;
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.doctor_applications
      WHERE lower(bmdc_reg_number) = lower(v_bmdc)
        AND id <> p_application_id
        AND status IN ('PENDING', 'INFO_REQUESTED')
    ) THEN
      RAISE EXCEPTION 'Another active application already uses BMDC number %.', v_bmdc;
    END IF;
  END IF;

  UPDATE public.doctor_applications
  SET full_name = COALESCE(NULLIF(trim(COALESCE(p_full_name, '')), ''), full_name),
      full_name_bn = COALESCE(NULLIF(trim(COALESCE(p_full_name_bn, '')), ''), full_name_bn),
      phone = CASE WHEN p_phone IS NOT NULL THEN NULLIF(trim(p_phone), '') ELSE phone END,
      bmdc_reg_number = v_bmdc,
      nid_number = CASE WHEN p_nid_number IS NOT NULL THEN NULLIF(trim(p_nid_number), '') ELSE nid_number END,
      degrees = COALESCE(NULLIF(trim(COALESCE(p_degrees, '')), ''), degrees),
      specialty = COALESCE(NULLIF(trim(COALESCE(p_specialty, '')), ''), specialty),
      affiliation = COALESCE(NULLIF(trim(COALESCE(p_affiliation, '')), ''), affiliation),
      gender = CASE
        WHEN p_gender IS NOT NULL AND lower(trim(p_gender)) IN ('male', 'female')
          THEN lower(trim(p_gender))
        ELSE gender
      END,
      consultation_fee = v_fee,
      admin_notes = CASE WHEN p_admin_notes IS NOT NULL THEN NULLIF(trim(p_admin_notes), '') ELSE admin_notes END,
      documents = CASE
        WHEN p_documents IS NOT NULL AND jsonb_typeof(p_documents) = 'array' THEN p_documents
        ELSE documents
      END
  WHERE id = p_application_id;

  INSERT INTO public.audit_logs (
    action,
    actor_id,
    actor_name,
    actor_role,
    target,
    details,
    status
  ) VALUES (
    'Doctor Application Updated',
    auth.uid(),
    'Platform Administrator',
    'admin',
    COALESCE(NULLIF(trim(COALESCE(p_full_name, '')), ''), v_app.full_name) || ' (' || v_bmdc || ')',
    jsonb_build_object(
      'application_id', p_application_id,
      'consultation_fee', v_fee
    ),
    'SUCCESS'
  );

  RETURN jsonb_build_object(
    'success', true,
    'application_id', p_application_id
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_update_doctor_application(
  uuid, text, text, text, text, text, text, text, text, text, integer, text, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_doctor_application(
  uuid, text, text, text, text, text, text, text, text, text, integer, text, jsonb
) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. New RPC: resubmit_doctor_application (Doctor replies to INFO_REQUESTED)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resubmit_doctor_application(
  p_application_id uuid,
  p_applicant_response text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_bmdc_reg_number text DEFAULT NULL,
  p_nid_number text DEFAULT NULL,
  p_degrees text DEFAULT NULL,
  p_specialty text DEFAULT NULL,
  p_affiliation text DEFAULT NULL,
  p_documents jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_app record;
  v_bmdc text;
  v_docs jsonb;
  v_admin record;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to update your doctor application.';
  END IF;

  SELECT * INTO v_app
  FROM public.doctor_applications
  WHERE id = p_application_id
  FOR UPDATE;

  IF v_app.id IS NULL THEN
    RAISE EXCEPTION 'Doctor application not found.';
  END IF;

  IF v_app.user_id <> v_caller_id THEN
    RAISE EXCEPTION 'Unauthorized: You can only update your own doctor application.';
  END IF;

  IF v_app.status <> 'INFO_REQUESTED' THEN
    RAISE EXCEPTION 'Only applications with requested information can be resubmitted.';
  END IF;

  v_bmdc := COALESCE(NULLIF(trim(COALESCE(p_bmdc_reg_number, '')), ''), v_app.bmdc_reg_number);

  IF lower(v_bmdc) <> lower(v_app.bmdc_reg_number) THEN
    IF EXISTS (SELECT 1 FROM public.doctors WHERE lower(bmdc_reg_number) = lower(v_bmdc))
       OR EXISTS (
         SELECT 1 FROM public.doctor_applications
         WHERE lower(bmdc_reg_number) = lower(v_bmdc)
           AND id <> p_application_id
           AND status IN ('PENDING', 'INFO_REQUESTED')
       ) THEN
      RAISE EXCEPTION 'BMDC number % is already in use.', v_bmdc;
    END IF;
  END IF;

  v_docs := CASE
    WHEN p_documents IS NOT NULL AND jsonb_typeof(p_documents) = 'array' THEN p_documents
    ELSE v_app.documents
  END;

  UPDATE public.doctor_applications
  SET phone = CASE WHEN p_phone IS NOT NULL THEN NULLIF(trim(p_phone), '') ELSE phone END,
      bmdc_reg_number = v_bmdc,
      nid_number = CASE WHEN p_nid_number IS NOT NULL THEN NULLIF(trim(p_nid_number), '') ELSE nid_number END,
      degrees = COALESCE(NULLIF(trim(COALESCE(p_degrees, '')), ''), degrees),
      specialty = COALESCE(NULLIF(trim(COALESCE(p_specialty, '')), ''), specialty),
      affiliation = COALESCE(NULLIF(trim(COALESCE(p_affiliation, '')), ''), affiliation),
      documents = v_docs,
      applicant_response = COALESCE(NULLIF(trim(COALESCE(p_applicant_response, '')), ''), applicant_response),
      resubmitted_at = now(),
      status = 'PENDING'
  WHERE id = p_application_id;

  FOR v_admin IN
    SELECT id FROM public.profiles WHERE role = 'admin' AND account_status = 'active'
  LOOP
    INSERT INTO public.notifications (
      recipient_role,
      recipient_id,
      title,
      title_bn,
      message,
      message_bn,
      category,
      link
    ) VALUES (
      'admin',
      v_admin.id,
      'Doctor Application Resubmitted',
      'ডাক্তার আবেদন পুনরায় জমা হয়েছে',
      v_app.full_name || ' (' || v_bmdc || ') provided the requested information and resubmitted their application for review.',
      v_app.full_name || ' (' || v_bmdc || ') চাহিদাকৃত তথ্য প্রদান করে পুনরায় আবেদন জমা দিয়েছেন।',
      'system',
      '/admin/doctors'
    );
  END LOOP;

  INSERT INTO public.audit_logs (
    action,
    actor_id,
    actor_name,
    actor_role,
    target,
    details,
    status
  ) VALUES (
    'Doctor Application Resubmitted',
    v_caller_id,
    v_app.full_name,
    'doctor',
    v_app.full_name || ' (' || v_bmdc || ')',
    jsonb_build_object(
      'application_id', p_application_id,
      'document_count', jsonb_array_length(v_docs)
    ),
    'SUCCESS'
  );

  RETURN jsonb_build_object(
    'success', true,
    'application_id', p_application_id,
    'status', 'PENDING'
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.resubmit_doctor_application(
  uuid, text, text, text, text, text, text, text, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resubmit_doctor_application(
  uuid, text, text, text, text, text, text, text, jsonb
) TO authenticated;
