-- ============================================================================
-- MeetDoc — Migration 25: Video Call Proof Screenshots & 7-Day Auto-Retention
-- Description:
--   - Adds call_started_at to appointments so elapsed call time is consistent
--   - Creates private Storage bucket 'call_screenshots' (image/jpeg only)
--   - Creates public.call_screenshots table organized by meeting_room_id & date
--   - Enforces strict 7-day retention (expires_at = captured_at + 7 days)
--   - Provides admin/edge cleanup RPCs to purge expired blobs + rows
-- ============================================================================

ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS call_started_at timestamptz;

CREATE OR REPLACE FUNCTION public.enter_consultation_call(
  p_appointment_id uuid,
  p_role text
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_apt record;
  v_clinic_now timestamp;
  v_start_ts timestamp;
  v_end_ts timestamp;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_role NOT IN ('doctor', 'patient') THEN
    RAISE EXCEPTION 'Invalid role: %.', p_role;
  END IF;

  SELECT
    a.*,
    d.user_id AS doctor_user_id,
    p.user_id AS patient_user_id
  INTO v_apt
  FROM public.appointments a
  JOIN public.doctors d ON d.id = a.doctor_id
  JOIN public.patients p ON p.id = a.patient_id
  WHERE a.id = p_appointment_id;

  IF v_apt.id IS NULL THEN
    RAISE EXCEPTION 'Appointment not found.';
  END IF;

  IF p_role = 'doctor' AND v_apt.doctor_user_id <> v_caller_id THEN
    RAISE EXCEPTION 'Unauthorized: only the assigned doctor can enter as doctor.';
  END IF;

  IF p_role = 'patient' AND v_apt.patient_user_id <> v_caller_id THEN
    RAISE EXCEPTION 'Unauthorized: only the assigned patient can enter as patient.';
  END IF;

  IF v_apt.status NOT IN ('UPCOMING', 'RESCHEDULED', 'IN_PROGRESS') THEN
    RAISE EXCEPTION 'Consultation is not active (status: %).', v_apt.status;
  END IF;

  IF v_apt.call_closed THEN
    RAISE EXCEPTION 'This video consultation has ended after both participants exited and cannot be re-entered.';
  END IF;

  v_clinic_now := (now() AT TIME ZONE 'Asia/Dhaka');
  v_start_ts := (v_apt.appointment_date + v_apt.start_time);
  v_end_ts := (v_apt.appointment_date + v_apt.end_time);

  IF v_clinic_now < v_start_ts THEN
    RAISE EXCEPTION 'Appointment time has not arrived yet.';
  END IF;

  IF p_role = 'patient' THEN
    IF v_apt.payment_status = 'PENDING' THEN
      RAISE EXCEPTION 'Complete consultation payment before joining the call.';
    END IF;
    IF v_apt.status <> 'IN_PROGRESS' AND v_clinic_now > v_end_ts THEN
      RAISE EXCEPTION 'Appointment time has passed and the doctor has not entered.';
    END IF;

    UPDATE public.appointments
    SET patient_in_call = true,
        patient_ever_joined = true,
        call_started_at = COALESCE(call_started_at, now()),
        call_last_heartbeat_at = now()
    WHERE id = p_appointment_id;
  ELSE
    UPDATE public.appointments
    SET status = 'IN_PROGRESS',
        doctor_in_call = true,
        doctor_ever_joined = true,
        call_started_at = COALESCE(call_started_at, now()),
        call_last_heartbeat_at = now()
    WHERE id = p_appointment_id;

    UPDATE public.audit_sessions
    SET status = 'ACTIVE'
    WHERE appointment_id = p_appointment_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'appointment_id', p_appointment_id,
    'role', p_role
  );
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.enter_consultation_call(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enter_consultation_call(uuid, text) TO authenticated;

-- 1. Private Storage Bucket for Call Screenshots (JPG only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('call_screenshots', 'call_screenshots', false, 5242880, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Call Screenshots Metadata Table
CREATE TABLE IF NOT EXISTS public.call_screenshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  meeting_room_id text NOT NULL,
  appointment_custom_id text,
  doctor_name text NOT NULL,
  patient_name text NOT NULL,
  captured_by_role text NOT NULL CHECK (captured_by_role IN ('doctor', 'patient')),
  captured_by_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  present_participants text NOT NULL,
  doctor_present boolean NOT NULL DEFAULT false,
  patient_present boolean NOT NULL DEFAULT false,
  elapsed_seconds integer NOT NULL CHECK (elapsed_seconds >= 0),
  storage_path text NOT NULL UNIQUE,
  capture_source text NOT NULL DEFAULT 'VIDEO_CALL_SNAPSHOT',
  captured_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Dhaka')::date),
  captured_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days')
);

CREATE INDEX IF NOT EXISTS idx_call_screenshots_date_at
  ON public.call_screenshots (captured_date DESC, captured_at DESC);

CREATE INDEX IF NOT EXISTS idx_call_screenshots_apt_at
  ON public.call_screenshots (appointment_id, captured_at DESC);

CREATE INDEX IF NOT EXISTS idx_call_screenshots_room_at
  ON public.call_screenshots (meeting_room_id, captured_at DESC);

CREATE INDEX IF NOT EXISTS idx_call_screenshots_expires_at
  ON public.call_screenshots (expires_at);

GRANT SELECT, INSERT, DELETE ON public.call_screenshots TO authenticated;
ALTER TABLE public.call_screenshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "call_screenshots_select" ON public.call_screenshots;
CREATE POLICY "call_screenshots_select" ON public.call_screenshots
  FOR SELECT TO authenticated
  USING (
    expires_at > now()
    AND (
      public.is_admin()
      OR EXISTS (
        SELECT 1
        FROM public.appointments a
        LEFT JOIN public.doctors d ON d.id = a.doctor_id
        LEFT JOIN public.patients p ON p.id = a.patient_id
        WHERE a.id = appointment_id
          AND ((select auth.uid()) = d.user_id OR (select auth.uid()) = p.user_id)
      )
    )
  );

DROP POLICY IF EXISTS "call_screenshots_insert" ON public.call_screenshots;
CREATE POLICY "call_screenshots_insert" ON public.call_screenshots
  FOR INSERT TO authenticated
  WITH CHECK (
    captured_by_user_id = (select auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.appointments a
      JOIN public.doctors d ON d.id = a.doctor_id
      JOIN public.patients p ON p.id = a.patient_id
      WHERE a.id = appointment_id
        AND a.meeting_room_id = meeting_room_id
        AND a.status IN ('UPCOMING', 'RESCHEDULED', 'IN_PROGRESS')
        AND NOT a.call_closed
        AND (
          (captured_by_role = 'doctor' AND d.user_id = (select auth.uid()))
          OR (captured_by_role = 'patient' AND p.user_id = (select auth.uid()))
        )
    )
  );

DROP POLICY IF EXISTS "call_screenshots_admin_delete" ON public.call_screenshots;
CREATE POLICY "call_screenshots_admin_delete" ON public.call_screenshots
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- 3. Storage Policies for call_screenshots bucket ({meeting_room_id}/{date}/file.jpg)
DROP POLICY IF EXISTS "call_screenshots_storage_select" ON storage.objects;
CREATE POLICY "call_screenshots_storage_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'call_screenshots'
    AND (
      public.is_admin()
      OR EXISTS (
        SELECT 1
        FROM public.appointments a
        JOIN public.doctors d ON d.id = a.doctor_id
        JOIN public.patients p ON p.id = a.patient_id
        WHERE a.meeting_room_id = (storage.foldername(storage.objects.name))[1]
          AND ((select auth.uid()) = d.user_id OR (select auth.uid()) = p.user_id)
      )
    )
  );

DROP POLICY IF EXISTS "call_screenshots_storage_insert" ON storage.objects;
CREATE POLICY "call_screenshots_storage_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'call_screenshots'
    AND EXISTS (
      SELECT 1
      FROM public.appointments a
      JOIN public.doctors d ON d.id = a.doctor_id
      JOIN public.patients p ON p.id = a.patient_id
      WHERE a.meeting_room_id = (storage.foldername(storage.objects.name))[1]
        AND a.status IN ('UPCOMING', 'RESCHEDULED', 'IN_PROGRESS')
        AND NOT a.call_closed
        AND ((select auth.uid()) = d.user_id OR (select auth.uid()) = p.user_id)
    )
  );

DROP POLICY IF EXISTS "call_screenshots_storage_delete" ON storage.objects;
CREATE POLICY "call_screenshots_storage_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'call_screenshots'
    AND public.is_admin()
  );

-- 4. 7-Day Expiration Cleanup RPCs (called by Edge Function and Admin UI)
CREATE OR REPLACE FUNCTION public.list_expired_call_screenshots(
  p_limit integer DEFAULT 200
)
RETURNS TABLE (
  id uuid,
  storage_path text
)
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required.';
  END IF;

  RETURN QUERY
  SELECT cs.id, cs.storage_path
  FROM public.call_screenshots cs
  WHERE cs.expires_at <= now()
  ORDER BY cs.expires_at ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 1000);
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.list_expired_call_screenshots(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_expired_call_screenshots(integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.delete_expired_call_screenshot_rows(
  p_ids uuid[]
)
RETURNS integer
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required.';
  END IF;

  DELETE FROM public.call_screenshots
  WHERE id = ANY(COALESCE(p_ids, ARRAY[]::uuid[]))
    AND expires_at <= now();

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.delete_expired_call_screenshot_rows(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_expired_call_screenshot_rows(uuid[]) TO authenticated, service_role;
