-- ============================================================================
-- MeetDoc — Migration 09: Doctor Signup Applications & Admin Approval Workflow
-- Architecture: Safe, Non-Destructive, Idempotent Migration
-- Purpose:
--   1. Create public.doctor_applications table to store pending doctor
--      registration requests (never storing plaintext passwords).
--   2. Update handle_new_user() (preserving 07_oauth_profile_metadata.sql) so
--      self-registered doctor applicants start with account_status = 'inactive'
--      (role = 'patient', zero privilege escalation, no orphan patient row)
--      until an administrator approves their credentials.
--   3. Add atomic RPCs:
--        - submit_doctor_application(...)        (anon, authenticated)
--        - admin_approve_doctor_application(...) (authenticated admin only)
--        - admin_reject_doctor_application(...)  (authenticated admin only)
--   4. Configure RLS policies and enable Supabase Realtime on doctor_applications.
-- ============================================================================

CREATE SEQUENCE IF NOT EXISTS public.seq_patient_custom_id START WITH 1001;
CREATE SEQUENCE IF NOT EXISTS public.seq_doctor_custom_id START WITH 101;

-- ----------------------------------------------------------------------------
-- 1. Table: public.doctor_applications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.doctor_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  full_name_bn text,
  email text NOT NULL,
  phone text,
  bmdc_reg_number text NOT NULL,
  degrees text NOT NULL DEFAULT 'MBBS',
  specialty text NOT NULL,
  affiliation text NOT NULL DEFAULT 'Independent Practice',
  gender text NOT NULL DEFAULT 'male' CHECK (gender IN ('male', 'female')),
  consultation_fee integer NOT NULL DEFAULT 800 CHECK (consultation_fee > 0),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  rejection_reason text,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_doctor_applications_updated_at ON public.doctor_applications;
CREATE TRIGGER trg_doctor_applications_updated_at
  BEFORE UPDATE ON public.doctor_applications
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_doctor_applications_status
  ON public.doctor_applications(status);
CREATE INDEX IF NOT EXISTS idx_doctor_applications_user_id
  ON public.doctor_applications(user_id);
CREATE INDEX IF NOT EXISTS idx_doctor_applications_bmdc
  ON public.doctor_applications(lower(bmdc_reg_number));

-- ----------------------------------------------------------------------------
-- 2. Row Level Security on public.doctor_applications
-- ----------------------------------------------------------------------------
ALTER TABLE public.doctor_applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "doctor_applications_select_policy" ON public.doctor_applications;
CREATE POLICY "doctor_applications_select_policy" ON public.doctor_applications
  FOR SELECT USING (
    public.is_admin()
    OR user_id = auth.uid()
  );

DROP POLICY IF EXISTS "doctor_applications_admin_update_policy" ON public.doctor_applications;
CREATE POLICY "doctor_applications_admin_update_policy" ON public.doctor_applications
  FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "doctor_applications_admin_delete_policy" ON public.doctor_applications;
CREATE POLICY "doctor_applications_admin_delete_policy" ON public.doctor_applications
  FOR DELETE USING (public.is_admin());

-- Direct client INSERT is intentionally disallowed; all applications must pass
-- through public.submit_doctor_application(...) SECURITY DEFINER RPC.

-- ----------------------------------------------------------------------------
-- 3. Update handle_new_user() (Preserves 07_oauth_profile_metadata.sql)
--    Doctor self-signups pass signup_intent = 'doctor' in user metadata:
--      - Role remains 'patient' (strictly non-escalatable)
--      - account_status starts as 'inactive' so they cannot access Patient
--        Dashboard prior to Admin approval
--      - Skips creating an orphan row in public.patients
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role text;
  v_is_doctor_applicant boolean := false;
  v_account_status text := 'active';
  v_full_name text;
  v_phone text;
  v_avatar_url text;
  v_language text;
  v_custom_id text;
BEGIN
  -- Security hardening: Public / OAuth sign-ups can ONLY ever be 'patient'.
  -- Admin-created doctors/admins pass 'provisioned_role' inside raw_app_meta_data.
  IF NEW.raw_app_meta_data IS NOT NULL
     AND NEW.raw_app_meta_data ? 'provisioned_role'
     AND NEW.raw_app_meta_data->>'provisioned_role' IN ('doctor', 'admin') THEN
    v_role := NEW.raw_app_meta_data->>'provisioned_role';
  ELSE
    v_role := 'patient';
  END IF;

  IF v_role = 'patient'
     AND COALESCE(NEW.raw_user_meta_data->>'signup_intent', '') = 'doctor' THEN
    v_is_doctor_applicant := true;
    v_account_status := 'inactive';
  END IF;

  v_full_name := COALESCE(
    NULLIF(NEW.raw_user_meta_data->>'full_name', ''),
    NULLIF(NEW.raw_user_meta_data->>'name', ''),
    split_part(NEW.email, '@', 1)
  );

  v_phone := NULLIF(NEW.raw_user_meta_data->>'phone', '');

  v_avatar_url := COALESCE(
    NULLIF(NEW.raw_user_meta_data->>'avatar_url', ''),
    NULLIF(NEW.raw_user_meta_data->>'picture', '')
  );

  v_language := CASE
    WHEN NEW.raw_user_meta_data->>'preferred_language' IN ('en', 'bn')
      THEN NEW.raw_user_meta_data->>'preferred_language'
    ELSE 'en'
  END;

  INSERT INTO public.profiles (
    id,
    full_name,
    full_name_bn,
    email,
    phone,
    avatar_url,
    role,
    account_status,
    preferred_language
  )
  VALUES (
    NEW.id,
    v_full_name,
    v_full_name,
    NEW.email,
    v_phone,
    v_avatar_url,
    v_role,
    v_account_status,
    v_language
  )
  ON CONFLICT (id) DO UPDATE SET
    role = v_role,
    full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name),
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
    email = EXCLUDED.email;

  -- Automatically create patient row only for regular patients (not pending doctor applicants)
  IF v_role = 'patient' AND NOT v_is_doctor_applicant THEN
    v_custom_id := 'pat-' || nextval('public.seq_patient_custom_id')::text;
    INSERT INTO public.patients (
      user_id,
      custom_id,
      address,
      emergency_contact,
      allergies,
      chronic_conditions
    )
    VALUES (
      NEW.id,
      v_custom_id,
      '',
      '{"name": "", "relationship": "", "phone": ""}'::jsonb,
      '{}',
      '{}'
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 4. RPC: submit_doctor_application (Callable immediately after auth.signUp)
--    Works whether Supabase Email Confirmation is ON (anon) or OFF (authenticated).
-- ----------------------------------------------------------------------------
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
  p_full_name_bn text DEFAULT NULL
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
  v_degrees text := COALESCE(NULLIF(trim(COALESCE(p_degrees, '')), ''), 'MBBS');
  v_affiliation text := COALESCE(NULLIF(trim(COALESCE(p_affiliation, '')), ''), 'Independent Practice');
  v_gender text := CASE WHEN lower(trim(COALESCE(p_gender, 'male'))) = 'female' THEN 'female' ELSE 'male' END;
  v_fee integer := COALESCE(p_consultation_fee, 800);
  v_app_id uuid;
  v_admin record;
BEGIN
  IF p_user_id IS NULL OR v_email = '' OR v_full_name = '' OR v_bmdc = '' OR v_specialty = '' THEN
    RAISE EXCEPTION 'Full name, email, BMDC registration number, and specialty are required.';
  END IF;

  IF v_fee <= 0 THEN
    v_fee := 800;
  END IF;

  -- Verify the user exists in auth.users and email matches exactly
  SELECT id, email, created_at, raw_user_meta_data
  INTO v_auth_user
  FROM auth.users
  WHERE id = p_user_id
    AND lower(email) = v_email;

  IF v_auth_user.id IS NULL THEN
    RAISE EXCEPTION 'Unable to verify newly created account. Please retry signup.';
  END IF;

  -- Security check: if caller is not authenticated as p_user_id (e.g. Email Confirmation is ON),
  -- require doctor signup_intent metadata and a fresh signup window (15 minutes).
  IF auth.uid() IS DISTINCT FROM p_user_id THEN
    IF COALESCE(v_auth_user.raw_user_meta_data->>'signup_intent', '') <> 'doctor'
       OR v_auth_user.created_at < (now() - interval '15 minutes') THEN
      RAISE EXCEPTION 'Unauthorized: Doctor application must be submitted immediately after signup.';
    END IF;
  END IF;

  -- Prevent existing doctors or admins from creating duplicate applications
  SELECT id, role INTO v_existing_profile
  FROM public.profiles
  WHERE id = p_user_id;

  IF v_existing_profile.role IN ('doctor', 'admin')
     OR EXISTS (SELECT 1 FROM public.doctors WHERE user_id = p_user_id) THEN
    RAISE EXCEPTION 'This account is already registered with elevated privileges.';
  END IF;

  -- Reject duplicate BMDC numbers across active doctors or other pending applications
  IF EXISTS (
    SELECT 1 FROM public.doctors
    WHERE lower(bmdc_reg_number) = lower(v_bmdc)
  ) THEN
    RAISE EXCEPTION 'A registered doctor with BMDC number % already exists.', v_bmdc;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.doctor_applications
    WHERE lower(bmdc_reg_number) = lower(v_bmdc)
      AND status = 'PENDING'
      AND user_id <> p_user_id
  ) THEN
    RAISE EXCEPTION 'A pending doctor application with BMDC number % already exists.', v_bmdc;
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
    degrees,
    specialty,
    affiliation,
    gender,
    consultation_fee,
    status,
    rejection_reason,
    reviewed_by,
    reviewed_at
  ) VALUES (
    p_user_id,
    v_full_name,
    v_full_name_bn,
    v_email,
    v_phone,
    v_bmdc,
    v_degrees,
    v_specialty,
    v_affiliation,
    v_gender,
    v_fee,
    'PENDING',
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
    degrees = EXCLUDED.degrees,
    specialty = EXCLUDED.specialty,
    affiliation = EXCLUDED.affiliation,
    gender = EXCLUDED.gender,
    consultation_fee = EXCLUDED.consultation_fee,
    status = 'PENDING',
    rejection_reason = NULL,
    reviewed_by = NULL,
    reviewed_at = NULL
  RETURNING id INTO v_app_id;

  -- Notify all platform administrators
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
      v_full_name || ' (' || v_specialty || ', BMDC: ' || v_bmdc || ') has requested doctor account approval.',
      v_full_name || ' (' || v_specialty || ', বিএমডিসি: ' || v_bmdc || ') ডাক্তার অ্যাকাউন্ট অনুমোদনের জন্য আবেদন করেছেন।',
      'system',
      '/admin/doctors'
    );
  END LOOP;

  -- Record compliance audit entry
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
      'bmdc_reg_number', v_bmdc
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
  uuid, text, text, text, text, text, text, text, text, integer, text
) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. RPC: admin_approve_doctor_application (Admin Only)
--    Atomically confirms auth user, upgrades role to 'doctor', activates profile,
--    cleans up any empty patient row, inserts verified doctor + 7 schedules,
--    marks application APPROVED, notifies doctor, and logs to audit_logs.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_approve_doctor_application(
  p_application_id uuid,
  p_consultation_fee integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_app record;
  v_spec record;
  v_fee integer;
  v_pat_id uuid;
  v_doc_id uuid;
  v_custom_doc_id text;
  v_day text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only platform administrators can approve doctor applications.';
  END IF;

  SELECT * INTO v_app
  FROM public.doctor_applications
  WHERE id = p_application_id
  FOR UPDATE;

  IF v_app.id IS NULL THEN
    RAISE EXCEPTION 'Doctor application not found.';
  END IF;

  IF v_app.status = 'APPROVED' THEN
    RAISE EXCEPTION 'This doctor application has already been approved.';
  END IF;

  v_fee := COALESCE(p_consultation_fee, v_app.consultation_fee, 800);
  IF v_fee <= 0 THEN
    RAISE EXCEPTION 'Consultation fee must be greater than zero.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.doctors
    WHERE lower(bmdc_reg_number) = lower(v_app.bmdc_reg_number)
      AND user_id <> v_app.user_id
  ) THEN
    RAISE EXCEPTION 'Another doctor is already registered with BMDC number %.', v_app.bmdc_reg_number;
  END IF;

  -- Confirm email (if still unconfirmed) & record provisioned_role in auth.users
  UPDATE auth.users
  SET email_confirmed_at = COALESCE(email_confirmed_at, now()),
      raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"provisioned_role": "doctor"}'::jsonb,
      updated_at = now()
  WHERE id = v_app.user_id;

  -- Upgrade & activate public.profiles row
  INSERT INTO public.profiles (
    id,
    full_name,
    full_name_bn,
    email,
    phone,
    role,
    account_status
  ) VALUES (
    v_app.user_id,
    v_app.full_name,
    COALESCE(NULLIF(trim(v_app.full_name_bn), ''), v_app.full_name),
    v_app.email,
    v_app.phone,
    'doctor',
    'active'
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    full_name_bn = EXCLUDED.full_name_bn,
    phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
    role = 'doctor',
    account_status = 'active';

  -- Remove any empty auto-created patient row if no clinical/financial records reference it
  SELECT id INTO v_pat_id FROM public.patients WHERE user_id = v_app.user_id;
  IF v_pat_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.appointments WHERE patient_id = v_pat_id)
       AND NOT EXISTS (SELECT 1 FROM public.medical_records WHERE patient_id = v_pat_id)
       AND NOT EXISTS (SELECT 1 FROM public.payments_and_refunds WHERE patient_id = v_pat_id)
       AND NOT EXISTS (SELECT 1 FROM public.reviews WHERE patient_id = v_pat_id)
       AND NOT EXISTS (SELECT 1 FROM public.disputes WHERE patient_id = v_pat_id) THEN
      DELETE FROM public.patients WHERE id = v_pat_id;
    END IF;
  END IF;

  -- Match specialty row (exact case-insensitive match first, then partial fallback)
  SELECT id, name, name_bn
  INTO v_spec
  FROM public.specialties
  WHERE lower(name) = lower(v_app.specialty)
  LIMIT 1;

  IF v_spec.id IS NULL THEN
    SELECT id, name, name_bn
    INTO v_spec
    FROM public.specialties
    WHERE lower(name) LIKE '%' || lower(v_app.specialty) || '%'
    LIMIT 1;
  END IF;

  SELECT id INTO v_doc_id FROM public.doctors WHERE user_id = v_app.user_id;

  IF v_doc_id IS NULL THEN
    v_custom_doc_id := 'doc-' || nextval('public.seq_doctor_custom_id')::text;

    INSERT INTO public.doctors (
      user_id,
      custom_id,
      degrees,
      specialty_id,
      specialty,
      specialty_bn,
      affiliation,
      affiliation_bn,
      consultation_fee,
      is_online,
      is_verified,
      status,
      bmdc_reg_number,
      gender
    ) VALUES (
      v_app.user_id,
      v_custom_doc_id,
      v_app.degrees,
      v_spec.id,
      COALESCE(v_spec.name, v_app.specialty),
      COALESCE(v_spec.name_bn, v_app.specialty),
      v_app.affiliation,
      v_app.affiliation,
      v_fee,
      true,
      true,
      'active',
      v_app.bmdc_reg_number,
      v_app.gender
    )
    RETURNING id INTO v_doc_id;
  ELSE
    UPDATE public.doctors
    SET degrees = v_app.degrees,
        specialty_id = COALESCE(v_spec.id, specialty_id),
        specialty = COALESCE(v_spec.name, v_app.specialty),
        specialty_bn = COALESCE(v_spec.name_bn, v_app.specialty),
        affiliation = v_app.affiliation,
        consultation_fee = v_fee,
        is_verified = true,
        status = 'active',
        bmdc_reg_number = v_app.bmdc_reg_number,
        gender = v_app.gender
    WHERE id = v_doc_id;

    SELECT custom_id INTO v_custom_doc_id FROM public.doctors WHERE id = v_doc_id;
  END IF;

  -- Seed default 7-day weekly consultation schedule (Mon-Thu, Sat-Sun open; Friday off)
  FOREACH v_day IN ARRAY ARRAY['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Saturday', 'Sunday']
  LOOP
    INSERT INTO public.doctor_schedules (
      doctor_id, day_of_week, is_available, slot_duration_minutes, intervals
    ) VALUES (
      v_doc_id, v_day, true, 20,
      '[{"startTime": "10:00", "endTime": "13:00"}, {"startTime": "17:00", "endTime": "20:00"}]'::jsonb
    ) ON CONFLICT (doctor_id, day_of_week) DO NOTHING;
  END LOOP;

  INSERT INTO public.doctor_schedules (
    doctor_id, day_of_week, is_available, slot_duration_minutes, intervals
  ) VALUES (
    v_doc_id, 'Friday', false, 20, '[]'::jsonb
  ) ON CONFLICT (doctor_id, day_of_week) DO NOTHING;

  -- Mark application APPROVED
  UPDATE public.doctor_applications
  SET status = 'APPROVED',
      consultation_fee = v_fee,
      rejection_reason = NULL,
      reviewed_by = auth.uid(),
      reviewed_at = now()
  WHERE id = p_application_id;

  -- Notify the newly approved doctor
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
    'doctor',
    v_app.user_id,
    'Doctor Account Approved',
    'ডাক্তার অ্যাকাউন্ট অনুমোদিত হয়েছে',
    'Welcome to MeetDoc, ' || v_app.full_name || '! Your BMDC credentials have been verified and your doctor portal is now active.',
    'মিটডক-এ স্বাগতম, ' || v_app.full_name || '! আপনার বিএমডিসি তথ্য যাচাই সম্পন্ন হয়েছে এবং আপনার ডাক্তার পোর্টাল এখন সক্রিয়।',
    'system',
    '/doctor/dashboard'
  );

  -- Compliance audit log
  INSERT INTO public.audit_logs (
    action,
    actor_id,
    actor_name,
    actor_role,
    target,
    details,
    status
  ) VALUES (
    'Doctor Application Approved',
    auth.uid(),
    'Platform Administrator',
    'admin',
    v_app.full_name || ' (' || v_app.bmdc_reg_number || ')',
    jsonb_build_object(
      'application_id', p_application_id,
      'doctor_id', v_doc_id,
      'user_id', v_app.user_id,
      'consultation_fee', v_fee,
      'specialty', COALESCE(v_spec.name, v_app.specialty)
    ),
    'SUCCESS'
  );

  RETURN jsonb_build_object(
    'success', true,
    'application_id', p_application_id,
    'doctor_id', v_doc_id,
    'user_id', v_app.user_id,
    'custom_id', v_custom_doc_id
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_approve_doctor_application(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_approve_doctor_application(uuid, integer) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. RPC: admin_reject_doctor_application (Admin Only)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_reject_doctor_application(
  p_application_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_app record;
  v_reason text := COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'BMDC credentials could not be verified at this time.');
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only platform administrators can reject doctor applications.';
  END IF;

  SELECT * INTO v_app
  FROM public.doctor_applications
  WHERE id = p_application_id
  FOR UPDATE;

  IF v_app.id IS NULL THEN
    RAISE EXCEPTION 'Doctor application not found.';
  END IF;

  IF v_app.status = 'APPROVED' THEN
    RAISE EXCEPTION 'Cannot reject an application that has already been approved.';
  END IF;

  UPDATE public.doctor_applications
  SET status = 'REJECTED',
      rejection_reason = v_reason,
      reviewed_by = auth.uid(),
      reviewed_at = now()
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
    'Doctor Application Rejected',
    auth.uid(),
    'Platform Administrator',
    'admin',
    v_app.full_name || ' (' || v_app.bmdc_reg_number || ')',
    jsonb_build_object(
      'application_id', p_application_id,
      'user_id', v_app.user_id,
      'reason', v_reason
    ),
    'SUCCESS'
  );

  RETURN jsonb_build_object(
    'success', true,
    'application_id', p_application_id,
    'status', 'REJECTED'
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_reject_doctor_application(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reject_doctor_application(uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. Enable Supabase Realtime for Live Admin Application Updates (Idempotent)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'doctor_applications'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.doctor_applications;
    END IF;
  END IF;
END $$;
