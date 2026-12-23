-- ============================================================================
-- MeetDoc — Migration 11: Role-Based Doctor Onboarding, Mandatory Certifications
--                         & Complete Notification Coverage
-- Architecture: Safe, Non-Destructive, Idempotent Migration
-- Purpose:
--   1. Allow authenticated Google or Email users to submit their Doctor profile
--      and mandatory certifications (BMDC, NID/Passport, MBBS/Degree) on the
--      post-signin /doctor-onboarding page.
--   2. Enforce mandatory NID/Passport number and required verification documents
--      (bmdc_certificate, nid, medical_degree) when creating a doctor application.
--   3. Add missing in-app notification on admin_reject_doctor_application(...)
--      and route applicant notifications to /doctor-onboarding.
--   4. Allow resubmission from both INFO_REQUESTED and REJECTED states.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Update submit_doctor_application: enforce mandatory NID & 3 certifications
--    and support authenticated Google OAuth + Email sign-ins seamlessly.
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
  v_has_bmdc_doc boolean := false;
  v_has_nid_doc boolean := false;
  v_has_degree_doc boolean := false;
  v_app_id uuid;
  v_admin record;
BEGIN
  IF p_user_id IS NULL OR v_email = '' OR v_full_name = '' OR v_bmdc = '' OR v_specialty = '' THEN
    RAISE EXCEPTION 'Full name, email, BMDC registration number, and specialty are required.';
  END IF;

  IF v_nid IS NULL THEN
    RAISE EXCEPTION 'NID or Passport number is required to apply as a doctor.';
  END IF;

  -- Verify mandatory certifications are uploaded: BMDC, NID/Passport, and MBBS/Medical Degree
  SELECT
    EXISTS (SELECT 1 FROM jsonb_array_elements(v_docs) elem WHERE elem->>'type' = 'bmdc_certificate'),
    EXISTS (SELECT 1 FROM jsonb_array_elements(v_docs) elem WHERE elem->>'type' = 'nid'),
    EXISTS (SELECT 1 FROM jsonb_array_elements(v_docs) elem WHERE elem->>'type' = 'medical_degree')
  INTO v_has_bmdc_doc, v_has_nid_doc, v_has_degree_doc;

  IF NOT (v_has_bmdc_doc AND v_has_nid_doc AND v_has_degree_doc) THEN
    RAISE EXCEPTION 'BMDC Registration Certificate, Medical Degree (MBBS / relevant certification), and NID/Passport documents are all required.';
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
    RAISE EXCEPTION 'Unable to verify signed-in account. Please sign in again.';
  END IF;

  -- Require caller to be authenticated as p_user_id (or fresh email signup window)
  IF auth.uid() IS DISTINCT FROM p_user_id THEN
    IF COALESCE(v_auth_user.raw_user_meta_data->>'signup_intent', '') <> 'doctor'
       OR v_auth_user.created_at < (now() - interval '15 minutes') THEN
      RAISE EXCEPTION 'Unauthorized: You must be signed in as this account to submit doctor certifications.';
    END IF;
  END IF;

  SELECT id, role INTO v_existing_profile
  FROM public.profiles
  WHERE id = p_user_id;

  IF v_existing_profile.role IN ('doctor', 'admin')
     OR EXISTS (SELECT 1 FROM public.doctors WHERE user_id = p_user_id) THEN
    RAISE EXCEPTION 'This account is already registered as an active doctor or administrator.';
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
    RAISE EXCEPTION 'Your doctor application has already been approved. Please open your Doctor Dashboard.';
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
    documents = EXCLUDED.documents,
    status = 'PENDING',
    rejection_reason = NULL,
    info_request_message = NULL,
    reviewed_by = NULL,
    reviewed_at = NULL
  RETURNING id INTO v_app_id;

  -- Notify all active admins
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
      'New Doctor Certification Submission',
      'নতুন ডাক্তার সনদপত্র আবেদন',
      v_full_name || ' (' || v_specialty || ', BMDC: ' || v_bmdc || ') submitted BMDC, medical degree, and NID/Passport documents for approval.',
      v_full_name || ' (' || v_specialty || ', বিএমডিসি: ' || v_bmdc || ') অনুমোদনের জন্য বিএমডিসি, মেডিকেল ডিগ্রি ও এনআইডি/পাসপোর্ট জমা দিয়েছেন।',
      'system',
      '/admin/doctors'
    );
  END LOOP;

  -- Confirmation notification for the applicant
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
    p_user_id,
    'Doctor Application Submitted for Verification',
    'ডাক্তার আবেদন যাচাইয়ের জন্য জমা হয়েছে',
    'Your BMDC, medical degree, and NID/Passport certifications have been sent to MeetDoc Administration for review.',
    'আপনার বিএমডিসি, মেডিকেল ডিগ্রি এবং এনআইডি/পাসপোর্ট সনদপত্র যাচাইয়ের জন্য মিটডক অ্যাডমিনের কাছে পাঠানো হয়েছে।',
    'system',
    '/doctor-onboarding'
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
      'nid_provided', true,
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
-- 2. Update admin_reject_doctor_application: notify the doctor applicant in-app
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
  v_reason text := COALESCE(
    NULLIF(trim(COALESCE(p_reason, '')), ''),
    'BMDC or supporting credentials could not be verified at this time.'
  );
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

  -- Notify the doctor applicant in-app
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
    'Doctor Application Not Approved',
    'ডাক্তার আবেদন অনুমোদিত হয়নি',
    'Your MeetDoc doctor verification request was declined: ' || v_reason,
    'আপনার মিটডক ডাক্তার যাচাইকরণ আবেদনটি অনুমোদিত হয়নি: ' || v_reason,
    'system',
    '/doctor-onboarding'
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
-- 3. Update admin_request_more_info: point notification link to /doctor-onboarding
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
    'More Certification / Details Needed',
    'অতিরিক্ত সনদপত্র বা তথ্য প্রয়োজন',
    'Admin requested additional details for your doctor application: ' || v_msg,
    'আপনার ডাক্তার আবেদনের জন্য অ্যাডমিন অতিরিক্ত তথ্য চেয়েছেন: ' || v_msg,
    'system',
    '/doctor-onboarding'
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
-- 4. Update resubmit_doctor_application: allow resubmit from INFO_REQUESTED or REJECTED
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

  IF v_app.status NOT IN ('INFO_REQUESTED', 'REJECTED') THEN
    RAISE EXCEPTION 'Only applications requesting more info or previously declined can be resubmitted.';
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
      rejection_reason = NULL,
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
      v_app.full_name || ' (' || v_bmdc || ') provided updated details/certifications and resubmitted for review.',
      v_app.full_name || ' (' || v_bmdc || ') আপডেটেড তথ্য ও সনদপত্রসহ পুনরায় আবেদন জমা দিয়েছেন।',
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
