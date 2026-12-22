-- ============================================================================
-- MeetDoc — Migration 28: Auto 20-Min Schedule Cascade, Per-Doctor Grace Period,
--                         Delayed Free Reschedule/100% Refund, & Admin Call Entry
-- ============================================================================

-- 1. Per-Doctor Grace Period (Default 10:00 PM - 11:00 PM / 22:00 - 23:00)
ALTER TABLE public.doctors
  ADD COLUMN IF NOT EXISTS grace_start_time time NOT NULL DEFAULT '22:00:00',
  ADD COLUMN IF NOT EXISTS grace_end_time time NOT NULL DEFAULT '23:00:00';

ALTER TABLE public.doctors
  DROP CONSTRAINT IF EXISTS chk_doctors_grace_window;

ALTER TABLE public.doctors
  ADD CONSTRAINT chk_doctors_grace_window
  CHECK (grace_end_time > grace_start_time);

-- 2. Appointment Delay Tracking Fields
ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS original_appointment_date date,
  ADD COLUMN IF NOT EXISTS original_start_time time,
  ADD COLUMN IF NOT EXISTS delay_in_grace_period boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS delay_overflow boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS delay_pushed_at timestamptz;

-- 3. Allow Admin role in call_screenshots & storage policies
ALTER TABLE public.call_screenshots
  DROP CONSTRAINT IF EXISTS call_screenshots_captured_by_role_check;

ALTER TABLE public.call_screenshots
  ADD CONSTRAINT call_screenshots_captured_by_role_check
  CHECK (captured_by_role IN ('doctor', 'patient', 'admin'));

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
          OR (captured_by_role = 'admin' AND public.is_admin())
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
        AND (
          (select auth.uid()) = d.user_id
          OR (select auth.uid()) = p.user_id
          OR public.is_admin()
        )
    )
  );

-- 4. Update get_public_doctors() to expose per-doctor grace period
DROP FUNCTION IF EXISTS public.get_public_doctors();

CREATE OR REPLACE FUNCTION public.get_public_doctors()
RETURNS TABLE (
  id uuid,
  user_id uuid,
  custom_id text,
  full_name text,
  full_name_bn text,
  avatar_url text,
  degrees text,
  specialty_id uuid,
  specialty text,
  specialty_bn text,
  experience_years integer,
  affiliation text,
  affiliation_bn text,
  rating numeric,
  review_count integer,
  languages text[],
  languages_bn text[],
  consultation_fee integer,
  currency text,
  is_online boolean,
  is_verified boolean,
  status text,
  bmdc_reg_number text,
  about text,
  about_bn text,
  gender text,
  grace_start_time time,
  grace_end_time time
)
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
  SELECT
    d.id,
    d.user_id,
    d.custom_id,
    pr.full_name,
    COALESCE(pr.full_name_bn, pr.full_name) AS full_name_bn,
    pr.avatar_url,
    d.degrees,
    d.specialty_id,
    d.specialty,
    COALESCE(d.specialty_bn, d.specialty) AS specialty_bn,
    d.experience_years,
    d.affiliation,
    COALESCE(d.affiliation_bn, d.affiliation) AS affiliation_bn,
    d.rating,
    d.review_count,
    d.languages,
    d.languages_bn,
    d.consultation_fee,
    d.currency,
    d.is_online,
    d.is_verified,
    d.status,
    d.bmdc_reg_number,
    COALESCE(d.about, '') AS about,
    COALESCE(d.about_bn, d.about, '') AS about_bn,
    d.gender,
    d.grace_start_time,
    d.grace_end_time
  FROM public.doctors d
  JOIN public.profiles pr ON pr.id = d.user_id
  WHERE d.status = 'active' AND d.is_verified = true
  ORDER BY d.rating DESC, d.review_count DESC;
$$ LANGUAGE sql;

GRANT EXECUTE ON FUNCTION public.get_public_doctors() TO anon, authenticated;

-- 5. RPC: Update per-doctor Grace Period (Doctor owner or Admin)
CREATE OR REPLACE FUNCTION public.update_doctor_grace_period(
  p_doctor_id uuid,
  p_grace_start time,
  p_grace_end time
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_doc_user_id uuid;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT user_id INTO v_doc_user_id
  FROM public.doctors
  WHERE id = p_doctor_id;

  IF v_doc_user_id IS NULL THEN
    RAISE EXCEPTION 'Doctor not found.';
  END IF;

  IF v_doc_user_id <> v_caller_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: only the assigned doctor or an admin can update grace period.';
  END IF;

  IF p_grace_start IS NULL OR p_grace_end IS NULL OR p_grace_end <= p_grace_start THEN
    RAISE EXCEPTION 'Grace end time must be after grace start time.';
  END IF;

  IF EXTRACT(EPOCH FROM (p_grace_end - p_grace_start)) < 1200 THEN
    RAISE EXCEPTION 'Grace window must be at least 20 minutes long.';
  END IF;

  IF p_grace_end > '23:40:00'::time THEN
    RAISE EXCEPTION 'Grace end time cannot exceed 23:40.';
  END IF;

  UPDATE public.doctors
  SET grace_start_time = p_grace_start,
      grace_end_time = p_grace_end
  WHERE id = p_doctor_id;

  RETURN jsonb_build_object(
    'success', true,
    'doctor_id', p_doctor_id,
    'grace_start_time', to_char(p_grace_start, 'HH24:MI'),
    'grace_end_time', to_char(p_grace_end, 'HH24:MI')
  );
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.update_doctor_grace_period(uuid, time, time) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_doctor_grace_period(uuid, time, time) TO authenticated;

-- 6. Helper: Find the next open 20-min slot for a doctor (schedule + grace window)
CREATE OR REPLACE FUNCTION public.find_doctor_next_open_slot(
  p_doctor_id uuid,
  p_from_date date,
  p_after_time time,
  p_exclude_ids uuid[] DEFAULT ARRAY[]::uuid[],
  p_blocked_ranges tsrange[] DEFAULT ARRAY[]::tsrange[]
)
RETURNS TABLE (
  slot_date date,
  slot_start time,
  slot_end time,
  in_grace_period boolean,
  is_overflow boolean
)
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_doc record;
  v_offset integer;
  v_target_date date;
  v_day_name text;
  v_schedule record;
  v_interval jsonb;
  v_int_start time;
  v_int_end time;
  v_cand time;
  v_cand_end time;
  v_cand_range tsrange;
  v_min_time time;
  v_in_grace boolean;
  v_conflict boolean;
  v_blocked tsrange;
BEGIN
  SELECT grace_start_time, grace_end_time
  INTO v_doc
  FROM public.doctors
  WHERE id = p_doctor_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  FOR v_offset IN 0..14 LOOP
    v_target_date := p_from_date + v_offset;

    IF EXISTS (
      SELECT 1 FROM public.blackout_dates b
      WHERE b.doctor_id = p_doctor_id AND b.date = v_target_date
    ) THEN
      CONTINUE;
    END IF;

    v_day_name := trim(to_char(v_target_date, 'Day'));
    SELECT * INTO v_schedule
    FROM public.doctor_schedules ds
    WHERE ds.doctor_id = p_doctor_id
      AND ds.day_of_week = v_day_name
      AND ds.is_available = true;

    v_min_time := CASE WHEN v_offset = 0 THEN p_after_time ELSE '00:00:00'::time END;

    -- Build deduplicated sorted 20-minute candidate slots from:
    --   a) Doctor regular weekly intervals for this day
    --   b) Doctor assigned grace period [grace_start_time, grace_end_time]
    CREATE TEMP TABLE IF NOT EXISTS _tmp_doc_candidates (
      cand_start time PRIMARY KEY,
      is_grace boolean NOT NULL
    ) ON COMMIT DROP;
    TRUNCATE _tmp_doc_candidates;

    IF v_schedule.id IS NOT NULL THEN
      FOR v_interval IN SELECT * FROM jsonb_array_elements(v_schedule.intervals) LOOP
        v_int_start := (v_interval->>'startTime')::time;
        v_int_end := LEAST((v_interval->>'endTime')::time, '23:40:00'::time);
        v_cand := v_int_start;
        WHILE (v_cand + interval '20 minutes')::time <= v_int_end AND v_cand <= '23:20:00'::time LOOP
          INSERT INTO _tmp_doc_candidates(cand_start, is_grace)
          VALUES (v_cand, false)
          ON CONFLICT (cand_start) DO NOTHING;
          v_cand := (v_cand + interval '20 minutes')::time;
        END LOOP;
      END LOOP;
    END IF;

    -- Include doctor grace window slots on the same day (v_offset = 0) or available practice days
    IF (v_offset = 0 OR v_schedule.id IS NOT NULL) AND v_doc.grace_end_time > v_doc.grace_start_time THEN
      v_cand := v_doc.grace_start_time;
      v_int_end := LEAST(v_doc.grace_end_time, '23:40:00'::time);
      WHILE (v_cand + interval '20 minutes')::time <= v_int_end AND v_cand <= '23:20:00'::time LOOP
        INSERT INTO _tmp_doc_candidates(cand_start, is_grace)
        VALUES (v_cand, true)
        ON CONFLICT (cand_start) DO NOTHING;
        v_cand := (v_cand + interval '20 minutes')::time;
      END LOOP;
    END IF;

    FOR v_cand, v_in_grace IN
      SELECT cand_start, is_grace FROM _tmp_doc_candidates
      WHERE cand_start >= v_min_time
      ORDER BY cand_start ASC
    LOOP
      v_cand_end := (v_cand + interval '20 minutes')::time;
      v_cand_range := tsrange((v_target_date + v_cand), (v_target_date + v_cand_end), '[)');

      -- Check existing non-excluded appointments for this doctor
      SELECT EXISTS (
        SELECT 1 FROM public.appointments a
        WHERE a.doctor_id = p_doctor_id
          AND a.status NOT IN ('CANCELLED', 'NO_SHOW', 'COMPLETED')
          AND NOT (a.id = ANY(COALESCE(p_exclude_ids, ARRAY[]::uuid[])))
          AND a.slot_interval && v_cand_range
      ) INTO v_conflict;

      IF NOT v_conflict AND p_blocked_ranges IS NOT NULL THEN
        FOREACH v_blocked IN ARRAY p_blocked_ranges LOOP
          IF v_blocked && v_cand_range THEN
            v_conflict := true;
            EXIT;
          END IF;
        END LOOP;
      END IF;

      IF NOT v_conflict THEN
        slot_date := v_target_date;
        slot_start := v_cand;
        slot_end := v_cand_end;
        in_grace_period := v_in_grace;
        is_overflow := (v_offset > 0);
        RETURN NEXT;
        RETURN;
      END IF;
    END LOOP;
  END LOOP;

  RETURN;
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.find_doctor_next_open_slot(uuid, date, time, uuid[], tsrange[]) FROM PUBLIC, anon;

-- 7. Helper: Cascade-shift active appointments for one doctor starting from earliest target
CREATE OR REPLACE FUNCTION public._cascade_push_doctor_appointments(
  p_doctor_id uuid,
  p_target_date date,
  p_min_start_time time,
  p_floor_start_time time,
  p_reason text
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_doc record;
  v_ids uuid[] := ARRAY[]::uuid[];
  v_orig_dates date[] := ARRAY[]::date[];
  v_orig_times time[] := ARRAY[]::time[];
  v_new_dates date[] := ARRAY[]::date[];
  v_new_starts time[] := ARRAY[]::time[];
  v_new_ends time[] := ARRAY[]::time[];
  v_in_grace boolean[] := ARRAY[]::boolean[];
  v_is_overflow boolean[] := ARRAY[]::boolean[];
  v_patient_users uuid[] := ARRAY[]::uuid[];
  v_blocked tsrange[] := ARRAY[]::tsrange[];
  v_cursor_date date;
  v_cursor_time time;
  v_row record;
  v_slot record;
  v_n integer := 0;
  v_i integer;
  v_shifted integer := 0;
  v_grace_count integer := 0;
  v_overflow_count integer := 0;
  v_orig_ts timestamp;
  v_new_ts timestamp;
  v_delay_mins integer;
  v_note_msg text;
  v_note_msg_bn text;
BEGIN
  SELECT d.id, d.user_id, pr.full_name AS doc_name, COALESCE(pr.full_name_bn, pr.full_name) AS doc_name_bn,
         d.grace_start_time, d.grace_end_time
  INTO v_doc
  FROM public.doctors d
  JOIN public.profiles pr ON pr.id = d.user_id
  WHERE d.id = p_doctor_id;

  IF v_doc.id IS NULL THEN
    RETURN jsonb_build_object('delayed_count', 0, 'grace_count', 0, 'overflow_count', 0);
  END IF;

  FOR v_row IN
    SELECT a.id, a.appointment_date, a.start_time, a.end_time,
           a.original_appointment_date, a.original_start_time,
           p.user_id AS patient_user_id
    FROM public.appointments a
    JOIN public.patients p ON p.id = a.patient_id
    WHERE a.doctor_id = p_doctor_id
      AND a.appointment_date = p_target_date
      AND a.status IN ('UPCOMING', 'RESCHEDULED')
      AND a.start_time >= p_min_start_time
    ORDER BY a.start_time ASC
  LOOP
    v_n := v_n + 1;
    v_ids := array_append(v_ids, v_row.id);
    v_orig_dates := array_append(v_orig_dates, COALESCE(v_row.original_appointment_date, v_row.appointment_date));
    v_orig_times := array_append(v_orig_times, COALESCE(v_row.original_start_time, v_row.start_time));
    v_patient_users := array_append(v_patient_users, v_row.patient_user_id);
  END LOOP;

  IF v_n = 0 THEN
    RETURN jsonb_build_object('delayed_count', 0, 'grace_count', 0, 'overflow_count', 0);
  END IF;

  v_cursor_date := p_target_date;
  v_cursor_time := p_floor_start_time;

  FOR v_i IN 1..v_n LOOP
    SELECT start_time INTO v_row FROM public.appointments WHERE id = v_ids[v_i];
    IF v_cursor_date = p_target_date THEN
      v_cursor_time := GREATEST(v_cursor_time, (v_row.start_time + interval '20 minutes')::time);
    END IF;

    SELECT * INTO v_slot
    FROM public.find_doctor_next_open_slot(
      p_doctor_id,
      v_cursor_date,
      v_cursor_time,
      v_ids,
      v_blocked
    );

    IF v_slot.slot_date IS NULL THEN
      -- Fallback overflow to next day grace start if no slots found in 14-day scan
      v_new_dates := array_append(v_new_dates, v_cursor_date + 1);
      v_new_starts := array_append(v_new_starts, v_doc.grace_start_time);
      v_new_ends := array_append(v_new_ends, (v_doc.grace_start_time + interval '20 minutes')::time);
      v_in_grace := array_append(v_in_grace, true);
      v_is_overflow := array_append(v_is_overflow, true);
    ELSE
      v_new_dates := array_append(v_new_dates, v_slot.slot_date);
      v_new_starts := array_append(v_new_starts, v_slot.slot_start);
      v_new_ends := array_append(v_new_ends, v_slot.slot_end);
      v_in_grace := array_append(v_in_grace, v_slot.in_grace_period);
      v_is_overflow := array_append(v_is_overflow, v_slot.is_overflow);

      v_blocked := array_append(
        v_blocked,
        tsrange((v_slot.slot_date + v_slot.slot_start), (v_slot.slot_date + v_slot.slot_end), '[)')
      );
      v_cursor_date := v_slot.slot_date;
      v_cursor_time := v_slot.slot_end;
    END IF;
  END LOOP;

  -- Update in reverse chronological order so moving slots forward never triggers GIST exclusion collisions
  FOR v_i IN REVERSE v_n..1 LOOP
    v_orig_ts := (v_orig_dates[v_i] + v_orig_times[v_i]);
    v_new_ts := (v_new_dates[v_i] + v_new_starts[v_i]);
    v_delay_mins := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (v_new_ts - v_orig_ts)) / 60.0)::integer);

    UPDATE public.appointments
    SET appointment_date = v_new_dates[v_i],
        start_time = v_new_starts[v_i],
        end_time = v_new_ends[v_i],
        original_appointment_date = COALESCE(original_appointment_date, v_orig_dates[v_i]),
        original_start_time = COALESCE(original_start_time, v_orig_times[v_i]),
        is_delayed = true,
        delay_minutes = v_delay_mins,
        delay_reason = COALESCE(NULLIF(trim(p_reason), ''), 'Doctor schedule delayed — shifted to next open slot'),
        delay_in_grace_period = v_in_grace[v_i],
        delay_overflow = v_is_overflow[v_i],
        delay_pushed_at = now()
    WHERE id = v_ids[v_i];

    v_shifted := v_shifted + 1;
    IF v_in_grace[v_i] THEN v_grace_count := v_grace_count + 1; END IF;
    IF v_is_overflow[v_i] THEN v_overflow_count := v_overflow_count + 1; END IF;

    v_note_msg := 'Dr. ' || v_doc.doc_name || ' delayed your consultation (' ||
      COALESCE(NULLIF(trim(p_reason), ''), 'Schedule delay') || '). New slot: ' ||
      v_new_dates[v_i] || ' at ' || to_char(v_new_starts[v_i], 'HH12:MI AM') ||
      CASE
        WHEN v_is_overflow[v_i] THEN ' (Overflow past grace window)'
        WHEN v_in_grace[v_i] THEN ' (Doctor grace window)'
        ELSE ' (Next open slot)'
      END ||
      '. You can enter the room at the allotted time, reschedule free (৳0), or claim a 100% refund.';

    v_note_msg_bn := 'ডা. ' || v_doc.doc_name_bn || ' শিডিউল পিছিয়েছেন (' ||
      COALESCE(NULLIF(trim(p_reason), ''), 'বিলম্ব') || ')। নতুন সময়: ' ||
      v_new_dates[v_i] || ' ' || to_char(v_new_starts[v_i], 'HH12:MI AM') ||
      '। আপনি নির্ধারিত সময়ে প্রবেশ করতে, বিনামূল্যে রিস্কেডিউল করতে বা ১০০% রিফান্ড নিতে পারবেন।';

    INSERT INTO public.notifications (
      recipient_role, recipient_id, title, title_bn, message, message_bn, category, link
    ) VALUES (
      'patient',
      v_patient_users[v_i],
      'Schedule Pushed (+' || v_delay_mins || 'm) — Join, Reschedule Free, or Refund',
      'শিডিউল পরিবর্তিত (+' || v_delay_mins || ' মি.) — যোগ দিন, রিস্কেডিউল বা রিফান্ড',
      v_note_msg,
      v_note_msg_bn,
      'reschedule',
      '/patient/appointments'
    );
  END LOOP;

  RETURN jsonb_build_object(
    'delayed_count', v_shifted,
    'grace_count', v_grace_count,
    'overflow_count', v_overflow_count
  );
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public._cascade_push_doctor_appointments(uuid, date, time, time, text) FROM PUBLIC, anon, authenticated;

-- 8. Upgraded Manual Doctor Delay Push RPC (Cascades Subsequent Slots + Per-Doctor Grace Window)
CREATE OR REPLACE FUNCTION public.doctor_delay_appointments(
  p_appointment_ids uuid[],
  p_delay_minutes integer,
  p_reason text
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_grp record;
  v_res jsonb;
  v_total_delayed integer := 0;
  v_total_conflicts integer := 0;
  v_floor time;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_appointment_ids IS NULL OR array_length(p_appointment_ids, 1) IS NULL THEN
    RETURN jsonb_build_object('success', true, 'delayed_count', 0, 'conflict_count', 0);
  END IF;

  FOR v_grp IN
    SELECT a.doctor_id, a.appointment_date, MIN(a.start_time) AS earliest_start, d.user_id AS doctor_user_id
    FROM public.appointments a
    JOIN public.doctors d ON d.id = a.doctor_id
    WHERE a.id = ANY(p_appointment_ids)
      AND a.status IN ('UPCOMING', 'RESCHEDULED')
    GROUP BY a.doctor_id, a.appointment_date, d.user_id
  LOOP
    IF v_grp.doctor_user_id <> v_caller_id AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'Unauthorized to delay appointments for another doctor.';
    END IF;

    v_floor := LEAST((v_grp.earliest_start + (GREATEST(COALESCE(p_delay_minutes, 20), 20) || ' minutes')::interval)::time, '23:20:00'::time);
    v_res := public._cascade_push_doctor_appointments(
      v_grp.doctor_id,
      v_grp.appointment_date,
      v_grp.earliest_start,
      v_floor,
      p_reason
    );
    v_total_delayed := v_total_delayed + COALESCE((v_res->>'delayed_count')::integer, 0);
    v_total_conflicts := v_total_conflicts + COALESCE((v_res->>'overflow_count')::integer, 0);
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'delayed_count', v_total_delayed,
    'conflict_count', v_total_conflicts
  );
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.doctor_delay_appointments(uuid[], integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.doctor_delay_appointments(uuid[], integer, text) TO authenticated;

-- 9. Upgraded Reconcile RPC: Auto-Cascade Doctor No-Entry Past 20 Minutes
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
    'auto_delayed_count', v_auto_delayed_count
  );
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.reconcile_past_appointments() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reconcile_past_appointments() TO authenticated;

-- 10. Patient Delayed Appointment RPCs: Free Reschedule (৳0) & 100% Full Refund
CREATE OR REPLACE FUNCTION public.patient_reschedule_delayed_appointment(
  p_appointment_id uuid,
  p_new_date date,
  p_new_start_time time
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_apt record;
  v_today_dhaka date := (now() AT TIME ZONE 'Asia/Dhaka')::date;
  v_new_end_time time;
  v_day_name text;
  v_schedule record;
  v_interval jsonb;
  v_has_interval boolean := false;
  v_doctor record;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT a.*, p.user_id AS patient_user_id
  INTO v_apt
  FROM public.appointments a
  JOIN public.patients p ON p.id = a.patient_id
  WHERE a.id = p_appointment_id;

  IF v_apt.id IS NULL THEN
    RAISE EXCEPTION 'Appointment not found.';
  END IF;

  IF v_apt.patient_user_id <> v_caller_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized to reschedule this appointment.';
  END IF;

  IF NOT COALESCE(v_apt.is_delayed, false) THEN
    RAISE EXCEPTION 'Free delay rescheduling is only available for delayed appointments.';
  END IF;

  IF v_apt.status NOT IN ('UPCOMING', 'RESCHEDULED') THEN
    RAISE EXCEPTION 'Cannot reschedule an appointment with status %.', v_apt.status;
  END IF;

  IF p_new_date < v_today_dhaka OR p_new_date > (v_today_dhaka + 14) THEN
    RAISE EXCEPTION 'Replacement slot must be between today and 14 days from today.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.blackout_dates WHERE doctor_id = v_apt.doctor_id AND date = p_new_date) THEN
    RAISE EXCEPTION 'Doctor has scheduled leave on the selected date.';
  END IF;

  v_new_end_time := (p_new_start_time + interval '20 minutes')::time;
  v_day_name := trim(to_char(p_new_date, 'Day'));

  SELECT d.*, pr.full_name, COALESCE(pr.full_name_bn, pr.full_name) AS full_name_bn, d.user_id AS doctor_user_id
  INTO v_doctor
  FROM public.doctors d
  JOIN public.profiles pr ON pr.id = d.user_id
  WHERE d.id = v_apt.doctor_id;

  SELECT * INTO v_schedule
  FROM public.doctor_schedules
  WHERE doctor_id = v_apt.doctor_id AND day_of_week = v_day_name AND is_available = true;

  IF v_schedule.id IS NOT NULL THEN
    FOR v_interval IN SELECT * FROM jsonb_array_elements(v_schedule.intervals) LOOP
      IF p_new_start_time >= (v_interval->>'startTime')::time
         AND v_new_end_time <= (v_interval->>'endTime')::time THEN
        v_has_interval := true;
        EXIT;
      END IF;
    END LOOP;
  END IF;

  IF NOT v_has_interval AND p_new_start_time >= v_doctor.grace_start_time AND v_new_end_time <= v_doctor.grace_end_time THEN
    v_has_interval := true;
  END IF;

  IF NOT v_has_interval THEN
    RAISE EXCEPTION 'Selected slot is outside doctor practice & grace hours.';
  END IF;

  BEGIN
    UPDATE public.appointments
    SET appointment_date = p_new_date,
        start_time = p_new_start_time,
        end_time = v_new_end_time,
        status = 'RESCHEDULED',
        delay_overflow = false
    WHERE id = p_appointment_id;
  EXCEPTION
    WHEN exclusion_violation THEN
      RAISE EXCEPTION 'The selected replacement slot is already occupied.';
  END;

  INSERT INTO public.notifications (
    recipient_role, recipient_id, title, title_bn, message, message_bn, category, link
  ) VALUES
  (
    'patient', v_apt.patient_user_id,
    'Free Delay Reschedule Confirmed', 'বিলম্বিত অ্যাপয়েন্টমেন্ট বিনামূল্যে রিস্কেডিউল হয়েছে',
    'Your delayed consultation with ' || v_doctor.full_name || ' was moved free of charge to ' || p_new_date || ' at ' || to_char(p_new_start_time, 'HH12:MI AM') || '.',
    v_doctor.full_name_bn || '-এর সাথে অ্যাপয়েন্টমেন্ট বিনামূল্যে ' || p_new_date || ' ' || to_char(p_new_start_time, 'HH12:MI AM') || '-এ স্থানান্তর করা হয়েছে।',
    'reschedule', '/patient/appointments'
  ),
  (
    'doctor', v_doctor.doctor_user_id,
    'Patient Selected Replacement Slot', 'রোগী বিকল্প সময় বেছে নিয়েছেন',
    'Patient moved delayed appointment ' || COALESCE(v_apt.custom_id, v_apt.id::text) || ' to ' || p_new_date || ' at ' || to_char(p_new_start_time, 'HH12:MI AM') || '.',
    'রোগী বিলম্বিত অ্যাপয়েন্টমেন্ট ' || COALESCE(v_apt.custom_id, v_apt.id::text) || ' (' || p_new_date || ', ' || to_char(p_new_start_time, 'HH12:MI AM') || ') বেছে নিয়েছেন।',
    'reschedule', '/doctor/appointments'
  );

  RETURN jsonb_build_object('success', true, 'rescheduled_fee', 0);
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.patient_reschedule_delayed_appointment(uuid, date, time) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.patient_reschedule_delayed_appointment(uuid, date, time) TO authenticated;

CREATE OR REPLACE FUNCTION public.patient_refund_delayed_appointment(
  p_appointment_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_apt record;
  v_doctor record;
  v_refund_amount integer := 0;
  v_custom_txn_id text;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT a.*, p.user_id AS patient_user_id
  INTO v_apt
  FROM public.appointments a
  JOIN public.patients p ON p.id = a.patient_id
  WHERE a.id = p_appointment_id;

  IF v_apt.id IS NULL THEN
    RAISE EXCEPTION 'Appointment not found.';
  END IF;

  IF v_apt.patient_user_id <> v_caller_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized.';
  END IF;

  IF NOT COALESCE(v_apt.is_delayed, false) THEN
    RAISE EXCEPTION 'Full delay refund is only available when an appointment has been delayed.';
  END IF;

  IF v_apt.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Appointment is already cancelled.';
  END IF;

  v_refund_amount := CASE WHEN v_apt.payment_status = 'PAID' THEN v_apt.consultation_fee ELSE 0 END;

  UPDATE public.appointments
  SET status = 'CANCELLED',
      payment_status = CASE WHEN v_refund_amount > 0 THEN 'REFUNDED' ELSE payment_status END,
      cancellation_reason = COALESCE(NULLIF(trim(p_reason), ''), 'Patient elected 100% refund due to doctor schedule delay'),
      cancelled_by_role = CASE WHEN public.is_admin() THEN 'admin' ELSE 'patient' END,
      cancelled_at = now()
  WHERE id = p_appointment_id;

  IF v_refund_amount > 0 THEN
    v_custom_txn_id := 'TXN-REF-' || nextval('public.seq_txn_custom_id')::text;
    INSERT INTO public.payments_and_refunds (
      custom_id, appointment_id, patient_id, doctor_id, event_type,
      amount, doctor_share, platform_fee, payment_method, status, refund_reason
    ) VALUES (
      v_custom_txn_id, p_appointment_id, v_apt.patient_id, v_apt.doctor_id,
      'FULL_REFUND', v_refund_amount, 0, 0, 'Escrow Refund', 'REFUNDED',
      '100% Full Refund due to doctor schedule delay'
    );
  END IF;

  SELECT d.user_id AS doctor_user_id, pr.full_name, COALESCE(pr.full_name_bn, pr.full_name) AS full_name_bn
  INTO v_doctor
  FROM public.doctors d
  JOIN public.profiles pr ON pr.id = d.user_id
  WHERE d.id = v_apt.doctor_id;

  INSERT INTO public.notifications (
    recipient_role, recipient_id, title, title_bn, message, message_bn, category, link
  ) VALUES
  (
    'patient', v_apt.patient_user_id,
    '100% Delay Refund Processed (৳' || v_refund_amount || ')',
    'বিলম্বের জন্য ১০০% রিফান্ড সম্পন্ন (৳' || v_refund_amount || ')',
    'Full refund of ৳' || v_refund_amount || ' has been issued for delayed appointment ' || COALESCE(v_apt.custom_id, v_apt.id::text) || '.',
    'বিলম্বিত অ্যাপয়েন্টমেন্ট ' || COALESCE(v_apt.custom_id, v_apt.id::text) || '-এর সম্পূর্ণ ৳' || v_refund_amount || ' রিফান্ড করা হয়েছে।',
    'refund', '/patient/appointments'
  ),
  (
    'doctor', v_doctor.doctor_user_id,
    'Delayed Consultation Cancelled (Patient Refund)',
    'বিলম্বিত পরামর্শ বাতিল (রোগী রিফান্ড)',
    'Patient opted for a 100% refund for delayed appointment ' || COALESCE(v_apt.custom_id, v_apt.id::text) || '.',
    'রোগী বিলম্বিত অ্যাপয়েন্টমেন্ট ' || COALESCE(v_apt.custom_id, v_apt.id::text) || ' বাতিল করে রিফান্ড নিয়েছেন।',
    'cancellation', '/doctor/appointments'
  );

  RETURN jsonb_build_object('success', true, 'refund_amount', v_refund_amount);
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.patient_refund_delayed_appointment(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.patient_refund_delayed_appointment(uuid, text) TO authenticated;

-- 11. Allow Admin Role to Enter / Heartbeat / Leave Live Calls (Without Disturbing Attendance)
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

  IF p_role NOT IN ('doctor', 'patient', 'admin') THEN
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

  IF p_role = 'admin' AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: only administrators can enter calls in audit mode.';
  END IF;

  IF v_apt.status NOT IN ('UPCOMING', 'RESCHEDULED', 'IN_PROGRESS') THEN
    RAISE EXCEPTION 'Consultation is not active (status: %).', v_apt.status;
  END IF;

  IF v_apt.call_closed THEN
    RAISE EXCEPTION 'This video consultation has ended after both participants exited and cannot be re-entered.';
  END IF;

  IF p_role = 'admin' THEN
    INSERT INTO public.audit_logs (
      action, actor_id, actor_name, actor_role, target, details
    ) VALUES (
      'Admin Joined Live Consultation Audit',
      v_caller_id,
      'Platform Administrator',
      'admin',
      COALESCE(v_apt.custom_id, v_apt.id::text),
      jsonb_build_object('appointment_id', p_appointment_id, 'meeting_room_id', v_apt.meeting_room_id)
    );
  ELSIF p_role = 'patient' THEN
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

  IF p_role NOT IN ('doctor', 'patient', 'admin') THEN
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

  IF p_role = 'admin' AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized.';
  END IF;

  IF p_role IN ('doctor', 'patient') AND v_apt.status = 'IN_PROGRESS' AND NOT v_apt.call_closed THEN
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

  IF p_role NOT IN ('doctor', 'patient', 'admin') THEN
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

  IF p_role = 'admin' AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized.';
  END IF;

  IF p_role = 'admin' THEN
    RETURN jsonb_build_object(
      'success', true,
      'appointment_id', p_appointment_id,
      'call_closed', false
    );
  ELSIF p_role = 'doctor' THEN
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
