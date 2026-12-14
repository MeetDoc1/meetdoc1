-- ============================================================================
-- MeetDoc — Migration 24: Consultation Call Heartbeat & Stale Call Cleanup
-- Description: Tracks live heartbeat timestamps for active consultation calls
--              so abrupt tab/app closures do not trap past-due IN_PROGRESS
--              appointments in Upcoming forever.
-- ============================================================================

ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS call_last_heartbeat_at timestamptz;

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
        call_last_heartbeat_at = now()
    WHERE id = p_appointment_id;
  ELSE
    UPDATE public.appointments
    SET status = 'IN_PROGRESS',
        doctor_in_call = true,
        doctor_ever_joined = true,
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

CREATE OR REPLACE FUNCTION public.heartbeat_consultation_call(
  p_appointment_id uuid,
  p_role text
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_apt record;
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
    RAISE EXCEPTION 'Unauthorized: only the assigned doctor can heartbeat as doctor.';
  END IF;

  IF p_role = 'patient' AND v_apt.patient_user_id <> v_caller_id THEN
    RAISE EXCEPTION 'Unauthorized: only the assigned patient can heartbeat as patient.';
  END IF;

  IF v_apt.status = 'IN_PROGRESS' AND NOT v_apt.call_closed THEN
    IF p_role = 'doctor' THEN
      UPDATE public.appointments
      SET doctor_in_call = true,
          call_last_heartbeat_at = now()
      WHERE id = p_appointment_id;
    ELSE
      UPDATE public.appointments
      SET patient_in_call = true,
          call_last_heartbeat_at = now()
      WHERE id = p_appointment_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'appointment_id', p_appointment_id,
    'role', p_role
  );
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.heartbeat_consultation_call(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.heartbeat_consultation_call(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.reconcile_past_appointments()
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_clinic_now timestamp := (now() AT TIME ZONE 'Asia/Dhaka');
  v_completed_count integer := 0;
  v_noshow_count integer := 0;
BEGIN
  IF auth.uid() IS NULL AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  WITH settled_in_progress AS (
    UPDATE public.appointments
    SET status = CASE
          WHEN doctor_ever_joined OR patient_ever_joined THEN 'COMPLETED'
          ELSE 'NO_SHOW'
        END,
        doctor_in_call = false,
        patient_in_call = false,
        call_closed = true
    WHERE status = 'IN_PROGRESS'
      AND (appointment_date + end_time) < v_clinic_now
      AND (
        call_closed = true
        OR (NOT doctor_in_call AND NOT patient_in_call)
        OR COALESCE(call_last_heartbeat_at, updated_at) < (now() - interval '3 minutes')
      )
    RETURNING id, status
  ),
  ended_in_progress_audits AS (
    UPDATE public.audit_sessions
    SET status = 'ENDED'
    WHERE appointment_id IN (SELECT id FROM settled_in_progress)
      AND status <> 'ENDED'
  )
  SELECT count(*) FILTER (WHERE status = 'COMPLETED')
  INTO v_completed_count
  FROM settled_in_progress;

  WITH noshow_rows AS (
    UPDATE public.appointments
    SET status = 'NO_SHOW'
    WHERE status IN ('UPCOMING', 'RESCHEDULED', 'PENDING')
      AND (appointment_date + end_time) < v_clinic_now
    RETURNING id
  ),
  ended_noshow_audits AS (
    UPDATE public.audit_sessions
    SET status = 'ENDED'
    WHERE appointment_id IN (SELECT id FROM noshow_rows)
      AND status <> 'ENDED'
  )
  SELECT count(*) INTO v_noshow_count FROM noshow_rows;

  RETURN jsonb_build_object(
    'success', true,
    'completed_count', v_completed_count,
    'no_show_count', v_noshow_count
  );
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.reconcile_past_appointments() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reconcile_past_appointments() TO authenticated;

SELECT public.reconcile_past_appointments();
