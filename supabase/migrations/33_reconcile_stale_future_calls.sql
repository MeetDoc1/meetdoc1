-- ============================================================================
-- MeetDoc — Migration 33: Reconcile Stale Future/Abandoned Calls
-- Description: Resets early-entered or current IN_PROGRESS appointments whose
--              call_last_heartbeat_at is older than 3 minutes back to
--              UPCOMING / RESCHEDULED (with doctor_in_call/patient_in_call = false)
--              and clears stray in-call flags on terminal appointments so Admin
--              does not see "Enter Call" when no call is actually running.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.reconcile_past_appointments()
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_clinic_now timestamp := (now() AT TIME ZONE 'Asia/Dhaka');
  v_today date := (now() AT TIME ZONE 'Asia/Dhaka')::date;
  v_completed_count integer := 0;
  v_noshow_count integer := 0;
  v_auto_delayed_count integer := 0;
  v_reset_stale_count integer := 0;
  v_miss record;
  v_res jsonb;
  v_floor time;
BEGIN
  IF auth.uid() IS NULL AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  -- A. Settle past-due IN_PROGRESS consultations with ended/stale heartbeats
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

  -- A2. Reset abandoned early/current calls with stale heartbeats (> 3 minutes) before slot end
  WITH stale_future_calls AS (
    UPDATE public.appointments
    SET status = CASE
          WHEN rescheduled_from_id IS NOT NULL THEN 'RESCHEDULED'
          ELSE 'UPCOMING'
        END,
        doctor_in_call = false,
        patient_in_call = false
    WHERE (
      status = 'IN_PROGRESS'
      OR doctor_in_call = true
      OR patient_in_call = true
    )
    AND status NOT IN ('COMPLETED', 'CANCELLED', 'NO_SHOW')
    AND (appointment_date + end_time) >= v_clinic_now
    AND NOT call_closed
    AND COALESCE(call_last_heartbeat_at, call_started_at, updated_at) < (now() - interval '3 minutes')
    RETURNING id
  ),
  ended_stale_future_audits AS (
    UPDATE public.audit_sessions
    SET status = 'ENDED'
    WHERE appointment_id IN (SELECT id FROM stale_future_calls)
      AND status = 'ACTIVE'
  )
  SELECT count(*) INTO v_reset_stale_count FROM stale_future_calls;

  -- A3. Clear stray in-call flags on already terminal appointments
  UPDATE public.appointments
  SET doctor_in_call = false,
      patient_in_call = false
  WHERE status IN ('COMPLETED', 'CANCELLED', 'NO_SHOW')
    AND (doctor_in_call = true OR patient_in_call = true);

  -- B. Auto-push PAID active appointments today when doctor has not entered past +20m
  FOR v_miss IN
    SELECT a.doctor_id, a.appointment_date, MIN(a.start_time) AS first_missed_start
    FROM public.appointments a
    WHERE a.status IN ('UPCOMING', 'RESCHEDULED')
      AND a.payment_status = 'PAID'
      AND COALESCE(a.doctor_ever_joined, false) = false
      AND COALESCE(a.delay_overflow, false) = false
      AND a.appointment_date = v_today
      AND (a.appointment_date + a.start_time + interval '20 minutes') <= v_clinic_now
    GROUP BY a.doctor_id, a.appointment_date
  LOOP
    v_floor := GREATEST(
      CASE
        WHEN v_miss.first_missed_start >= '23:40:00'::time THEN '23:59:00'::time
        ELSE (v_miss.first_missed_start + interval '20 minutes')::time
      END,
      date_trunc('minute', v_clinic_now)::time
    );
    v_res := public._cascade_push_doctor_appointments(
      v_miss.doctor_id,
      v_miss.appointment_date,
      v_miss.first_missed_start,
      v_floor,
      'Doctor did not enter consultation room within 20 minutes — auto-pushed to next open slot'
    );
    v_auto_delayed_count := v_auto_delayed_count + COALESCE((v_res->>'delayed_count')::integer, 0);
  END LOOP;

  -- C. Remaining expired unpaid or prior-day unjoined appointments settle as NO_SHOW
  WITH noshow_rows AS (
    UPDATE public.appointments
    SET status = 'NO_SHOW'
    WHERE status IN ('UPCOMING', 'RESCHEDULED', 'PENDING')
      AND (appointment_date + end_time) < v_clinic_now
      AND (
        payment_status <> 'PAID'
        OR appointment_date < v_today
        OR COALESCE(delay_overflow, false) = true
      )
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
    'no_show_count', v_noshow_count,
    'auto_delayed_count', v_auto_delayed_count,
    'reset_stale_count', v_reset_stale_count
  );
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.reconcile_past_appointments() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reconcile_past_appointments() TO authenticated;

SELECT public.reconcile_past_appointments();
