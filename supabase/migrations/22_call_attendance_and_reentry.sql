-- ============================================================================
-- MeetDoc — Migration 22: Consultation Call Attendance & Re-entry Lock
-- Description: Tracks live doctor/patient call occupancy so calls do not abort
--              at slot end while either party is inside, and prevents re-entry
--              once both doctor and patient have entered and exited.
-- ============================================================================

ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS doctor_in_call boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS patient_in_call boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS doctor_ever_joined boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS patient_ever_joined boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS call_closed boolean NOT NULL DEFAULT false;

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
        patient_ever_joined = true
    WHERE id = p_appointment_id;
  ELSE
    UPDATE public.appointments
    SET status = 'IN_PROGRESS',
        doctor_in_call = true,
        doctor_ever_joined = true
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

CREATE OR REPLACE FUNCTION public.leave_consultation_call(
  p_appointment_id uuid,
  p_role text
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_apt record;
  v_close boolean := false;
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
    RAISE EXCEPTION 'Unauthorized.';
  END IF;

  IF p_role = 'patient' AND v_apt.patient_user_id <> v_caller_id THEN
    RAISE EXCEPTION 'Unauthorized.';
  END IF;

  IF p_role = 'doctor' THEN
    UPDATE public.appointments
    SET doctor_in_call = false,
        call_closed = CASE
          WHEN call_closed THEN true
          WHEN doctor_ever_joined AND patient_ever_joined AND NOT patient_in_call THEN true
          ELSE false
        END
    WHERE id = p_appointment_id
    RETURNING call_closed INTO v_close;
  ELSE
    UPDATE public.appointments
    SET patient_in_call = false,
        call_closed = CASE
          WHEN call_closed THEN true
          WHEN doctor_ever_joined AND patient_ever_joined AND NOT doctor_in_call THEN true
          ELSE false
        END
    WHERE id = p_appointment_id
    RETURNING call_closed INTO v_close;
  END IF;

  IF v_close THEN
    UPDATE public.audit_sessions
    SET status = 'ENDED'
    WHERE appointment_id = p_appointment_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'appointment_id', p_appointment_id,
    'call_closed', v_close
  );
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.leave_consultation_call(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_consultation_call(uuid, text) TO authenticated;
