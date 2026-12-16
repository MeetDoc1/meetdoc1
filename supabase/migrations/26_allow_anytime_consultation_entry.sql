-- ============================================================================
-- MeetDoc — Migration 26: Allow Anytime Consultation Entry ("Consult Now")
-- Description:
--   - Removes scheduled start/end time gating from enter_consultation_call so
--     doctors can start "Consult Now" and paid patients can join at any time
--     while an appointment is active (UPCOMING, RESCHEDULED, IN_PROGRESS) and
--     not call_closed.
--   - Preserves authentication, role ownership, payment verification, and
--     re-entry lock (call_closed) checks.
-- ============================================================================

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

  IF p_role = 'patient' THEN
    IF v_apt.payment_status = 'PENDING' THEN
      RAISE EXCEPTION 'Complete consultation payment before joining the call.';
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
