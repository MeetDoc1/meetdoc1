-- ============================================================================
-- MeetDoc — Migration 23: Reconcile Past Appointments (COMPLETED / NO_SHOW)
-- Description: Transitions past-due appointments in Asia/Dhaka time:
--   - IN_PROGRESS past end_time (with no active participant in call or call_closed)
--     -> COMPLETED
--   - UPCOMING / RESCHEDULED / PENDING past end_time -> NO_SHOW
-- ============================================================================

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

  WITH completed_rows AS (
    UPDATE public.appointments
    SET status = 'COMPLETED',
        call_closed = true
    WHERE status = 'IN_PROGRESS'
      AND (appointment_date + end_time) < v_clinic_now
      AND (call_closed = true OR (NOT doctor_in_call AND NOT patient_in_call))
    RETURNING id
  ),
  ended_completed_audits AS (
    UPDATE public.audit_sessions
    SET status = 'ENDED'
    WHERE appointment_id IN (SELECT id FROM completed_rows)
      AND status <> 'ENDED'
  )
  SELECT count(*) INTO v_completed_count FROM completed_rows;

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

-- Backfill existing past appointments immediately
SELECT public.reconcile_past_appointments();
