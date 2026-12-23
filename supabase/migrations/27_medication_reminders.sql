-- ============================================================================
-- MeetDoc — Migration 27: Medication Pill Reminders & Custom Profile Times
-- Description:
--   1. Adds per-user default/customizable reminder times on public.profiles:
--      - medication_reminders_enabled (default true)
--      - reminder_morning_time (default '10:00')
--      - reminder_noon_time    (default '14:00')
--      - reminder_night_time   (default '20:00')
--   2. Creates public.medication_reminders & public.medication_reminder_logs
--      with strict RLS and indexes.
--   3. Adds public.parse_medication_schedule(frequency, duration) to parse
--      1+0+1 / 1-0-1 / 1+1+1 / Twice daily / etc.
--   4. Updates public.complete_consultation to auto-create medication_reminders
--      using the patient's profile times.
--   5. Adds public.update_medication_reminder_preferences and
--      public.process_due_medication_reminders RPCs.
-- ============================================================================

-- 1. Profile-level reminder time preferences (each individual has defaults & can customize)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS medication_reminders_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS reminder_morning_time text NOT NULL DEFAULT '10:00',
  ADD COLUMN IF NOT EXISTS reminder_noon_time text NOT NULL DEFAULT '14:00',
  ADD COLUMN IF NOT EXISTS reminder_night_time text NOT NULL DEFAULT '20:00';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_reminder_morning_time_chk'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_reminder_morning_time_chk
      CHECK (reminder_morning_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_reminder_noon_time_chk'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_reminder_noon_time_chk
      CHECK (reminder_noon_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_reminder_night_time_chk'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_reminder_night_time_chk
      CHECK (reminder_night_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  END IF;
END $$;

-- 2. Medication Reminders Table
CREATE TABLE IF NOT EXISTS public.medication_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  patient_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  doctor_id uuid REFERENCES public.doctors(id) ON DELETE SET NULL,
  doctor_name text NOT NULL DEFAULT '',
  medicine_name text NOT NULL,
  dosage text NOT NULL DEFAULT '',
  frequency text NOT NULL DEFAULT '1+0+1',
  instructions text NOT NULL DEFAULT '',
  instructions_bn text,
  morning_dose boolean NOT NULL DEFAULT false,
  noon_dose boolean NOT NULL DEFAULT false,
  night_dose boolean NOT NULL DEFAULT false,
  morning_time text NOT NULL DEFAULT '10:00' CHECK (morning_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  noon_time text NOT NULL DEFAULT '14:00' CHECK (noon_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  night_time text NOT NULL DEFAULT '20:00' CHECK (night_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  start_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Dhaka')::date),
  duration_days integer NOT NULL DEFAULT 7 CHECK (duration_days > 0 AND duration_days <= 365),
  end_date date NOT NULL DEFAULT (((now() AT TIME ZONE 'Asia/Dhaka')::date) + 6),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_medication_reminders_patient_active
  ON public.medication_reminders (patient_user_id, is_active, end_date);

CREATE INDEX IF NOT EXISTS idx_medication_reminders_appointment
  ON public.medication_reminders (appointment_id);

DROP TRIGGER IF EXISTS trg_medication_reminders_updated_at ON public.medication_reminders;
CREATE TRIGGER trg_medication_reminders_updated_at
  BEFORE UPDATE ON public.medication_reminders
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.medication_reminders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "medication_reminders_select_policy" ON public.medication_reminders;
CREATE POLICY "medication_reminders_select_policy"
  ON public.medication_reminders
  FOR SELECT TO authenticated
  USING (
    patient_user_id = (select auth.uid())
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.doctors d
      WHERE d.id = medication_reminders.doctor_id
        AND d.user_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "medication_reminders_update_policy" ON public.medication_reminders;
CREATE POLICY "medication_reminders_update_policy"
  ON public.medication_reminders
  FOR UPDATE TO authenticated
  USING (
    patient_user_id = (select auth.uid())
    OR public.is_admin()
  )
  WITH CHECK (
    patient_user_id = (select auth.uid())
    OR public.is_admin()
  );

GRANT SELECT, UPDATE ON public.medication_reminders TO authenticated;

-- 3. Idempotent Medication Dose Notification Log
CREATE TABLE IF NOT EXISTS public.medication_reminder_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reminder_id uuid NOT NULL REFERENCES public.medication_reminders(id) ON DELETE CASCADE,
  patient_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  dose_date date NOT NULL,
  slot text NOT NULL CHECK (slot IN ('morning', 'noon', 'night')),
  scheduled_time text NOT NULL,
  notification_id uuid REFERENCES public.notifications(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unique_medication_dose_log UNIQUE (reminder_id, dose_date, slot)
);

CREATE INDEX IF NOT EXISTS idx_medication_reminder_logs_patient_date
  ON public.medication_reminder_logs (patient_user_id, dose_date DESC);

ALTER TABLE public.medication_reminder_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "medication_reminder_logs_select_policy" ON public.medication_reminder_logs;
CREATE POLICY "medication_reminder_logs_select_policy"
  ON public.medication_reminder_logs
  FOR SELECT TO authenticated
  USING (
    patient_user_id = (select auth.uid())
    OR public.is_admin()
  );

GRANT SELECT ON public.medication_reminder_logs TO authenticated;

-- 4. Frequency & Duration Parser (supports 1+0+1, 1-0-1, 1+1+1, Twice daily, etc.)
CREATE OR REPLACE FUNCTION public.parse_medication_schedule(
  p_frequency text,
  p_duration text
)
RETURNS TABLE (
  morning_dose boolean,
  noon_dose boolean,
  night_dose boolean,
  duration_days integer
)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_freq text := lower(trim(COALESCE(p_frequency, '')));
  v_dur text := lower(trim(COALESCE(p_duration, '')));
  v_triplet text[];
  v_num_match text[];
  v_days integer := 7;
  v_m boolean := false;
  v_n boolean := false;
  v_nt boolean := false;
BEGIN
  -- Match X+Y+Z or X-Y-Z (e.g., 1+0+1, 1-0-1, 1+1+1, 0+0+1)
  v_triplet := regexp_match(v_freq, '([0-9]+)\s*[\+\-]\s*([0-9]+)\s*[\+\-]\s*([0-9]+)');
  IF v_triplet IS NOT NULL THEN
    v_m := COALESCE(NULLIF(v_triplet[1], '')::integer, 0) > 0;
    v_n := COALESCE(NULLIF(v_triplet[2], '')::integer, 0) > 0;
    v_nt := COALESCE(NULLIF(v_triplet[3], '')::integer, 0) > 0;
  ELSE
    IF v_freq ~ '(twice|2\s*times|two\s*times|\bbd\b|bid|morning.*night)' THEN
      v_m := true;
      v_nt := true;
    ELSIF v_freq ~ '(thrice|three\s*times|3\s*times|\btds\b|\btid\b)' THEN
      v_m := true;
      v_n := true;
      v_nt := true;
    ELSIF v_freq ~ '(bedtime|night|\bhs\b|evening)' THEN
      v_nt := true;
    ELSIF v_freq ~ '(noon|afternoon|lunch)' THEN
      v_n := true;
    ELSIF v_freq ~ '(once|daily|morning|\bod\b|\bqd\b)' THEN
      v_m := true;
    END IF;
  END IF;

  -- Duration parser: days / weeks / months
  v_num_match := regexp_match(v_dur, '([0-9]+)');
  IF v_num_match IS NOT NULL THEN
    v_days := GREATEST(1, LEAST(365, v_num_match[1]::integer));
    IF v_dur ~ 'week' THEN
      v_days := LEAST(365, v_days * 7);
    ELSIF v_dur ~ 'month' THEN
      v_days := LEAST(365, v_days * 30);
    END IF;
  END IF;

  RETURN QUERY SELECT v_m, v_n, v_nt, v_days;
END;
$$;

-- 5. Sync helper for an appointment's prescription medicines
CREATE OR REPLACE FUNCTION public.sync_appointment_medication_reminders(
  p_appointment_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_apt record;
  v_med jsonb;
  v_parsed record;
  v_start_date date := (now() AT TIME ZONE 'Asia/Dhaka')::date;
  v_count integer := 0;
BEGIN
  SELECT
    a.id,
    a.patient_id,
    a.doctor_id,
    a.prescription,
    p.user_id AS patient_user_id,
    COALESCE(NULLIF(trim(d_prof.full_name), ''), 'Doctor') AS doctor_name,
    p_prof.reminder_morning_time,
    p_prof.reminder_noon_time,
    p_prof.reminder_night_time
  INTO v_apt
  FROM public.appointments a
  JOIN public.patients p ON p.id = a.patient_id
  JOIN public.profiles p_prof ON p_prof.id = p.user_id
  LEFT JOIN public.doctors d ON d.id = a.doctor_id
  LEFT JOIN public.profiles d_prof ON d_prof.id = d.user_id
  WHERE a.id = p_appointment_id;

  IF v_apt.id IS NULL OR v_apt.prescription IS NULL THEN
    RETURN 0;
  END IF;

  -- Replace existing reminders for this appointment if prescription is finalized/updated
  DELETE FROM public.medication_reminders
  WHERE appointment_id = p_appointment_id;

  FOR v_med IN
    SELECT value
    FROM jsonb_array_elements(COALESCE(v_apt.prescription->'medicines', '[]'::jsonb))
  LOOP
    IF COALESCE(NULLIF(trim(v_med->>'name'), ''), '') = '' THEN
      CONTINUE;
    END IF;

    SELECT *
    INTO v_parsed
    FROM public.parse_medication_schedule(
      v_med->>'frequency',
      v_med->>'duration'
    );

    -- Skip items with no recognizable schedule (e.g. PRN / SOS only)
    IF NOT (v_parsed.morning_dose OR v_parsed.noon_dose OR v_parsed.night_dose) THEN
      CONTINUE;
    END IF;

    INSERT INTO public.medication_reminders (
      appointment_id,
      patient_id,
      patient_user_id,
      doctor_id,
      doctor_name,
      medicine_name,
      dosage,
      frequency,
      instructions,
      instructions_bn,
      morning_dose,
      noon_dose,
      night_dose,
      morning_time,
      noon_time,
      night_time,
      start_date,
      duration_days,
      end_date,
      is_active
    ) VALUES (
      v_apt.id,
      v_apt.patient_id,
      v_apt.patient_user_id,
      v_apt.doctor_id,
      v_apt.doctor_name,
      trim(v_med->>'name'),
      COALESCE(trim(v_med->>'dosage'), ''),
      COALESCE(NULLIF(trim(v_med->>'frequency'), ''), '1+0+1'),
      COALESCE(trim(v_med->>'instructions'), ''),
      NULLIF(trim(v_med->>'instructionsBn'), ''),
      v_parsed.morning_dose,
      v_parsed.noon_dose,
      v_parsed.night_dose,
      v_apt.reminder_morning_time,
      v_apt.reminder_noon_time,
      v_apt.reminder_night_time,
      v_start_date,
      v_parsed.duration_days,
      (v_start_date + (v_parsed.duration_days - 1)),
      true
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.sync_appointment_medication_reminders(uuid) FROM PUBLIC, anon, authenticated;

-- 6. Update complete_consultation to also populate medication_reminders automatically
CREATE OR REPLACE FUNCTION public.complete_consultation(
  p_appointment_id uuid,
  p_clinical_notes text,
  p_prescription jsonb
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_apt record;
  v_rec_id uuid;
  v_diagnosis text;
  v_reminders_created integer := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT a.*, d.user_id as doctor_user_id, pr.full_name as doctor_name, pr.full_name_bn as doctor_name_bn, p.user_id as pat_user_id
  INTO v_apt
  FROM public.appointments a
  JOIN public.doctors d ON d.id = a.doctor_id
  JOIN public.profiles pr ON pr.id = d.user_id
  JOIN public.patients p ON p.id = a.patient_id
  WHERE a.id = p_appointment_id;

  IF v_apt.id IS NULL THEN
    RAISE EXCEPTION 'Appointment not found.';
  END IF;

  IF v_apt.doctor_user_id <> v_caller_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only the assigned doctor can complete this consultation.';
  END IF;

  -- Update appointment
  UPDATE public.appointments
  SET status = 'COMPLETED',
      clinical_notes = p_clinical_notes,
      prescription = p_prescription
  WHERE id = p_appointment_id;

  -- Extract diagnosis
  v_diagnosis := COALESCE(p_prescription->>'diagnosis', 'Telemedicine Consultation');

  -- Auto-archive digital prescription in medical_records
  INSERT INTO public.medical_records (
    custom_id,
    patient_id,
    doctor_id,
    appointment_id,
    title,
    title_bn,
    type,
    doctor_name,
    file_name,
    file_size,
    interpretation
  ) VALUES (
    'REC-' || floor(100 + random() * 900)::text,
    v_apt.patient_id,
    v_apt.doctor_id,
    p_appointment_id,
    'E-Prescription — ' || v_diagnosis,
    'ই-প্রেসক্রিপশন — ' || v_diagnosis,
    'Prescription',
    v_apt.doctor_name,
    'prescription_' || lower(v_apt.custom_id) || '.pdf',
    '380 KB',
    jsonb_build_object(
      'summary', v_diagnosis,
      'summaryBn', v_diagnosis,
      'findings', ARRAY[COALESCE(p_prescription->>'advice', 'Complete prescribed medication course')],
      'medicines', COALESCE(p_prescription->'medicines', '[]'::jsonb)
    )
  ) RETURNING id INTO v_rec_id;

  -- Populate personalized pill reminder schedule for the patient
  v_reminders_created := public.sync_appointment_medication_reminders(p_appointment_id);

  -- Send notification to patient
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
    v_apt.pat_user_id,
    'Prescription & Reminders Ready',
    'ডিজিটাল প্রেসক্রিপশন ও ওষুধের রিমাইন্ডার প্রস্তুত',
    'Dr. ' || v_apt.doctor_name || ' completed your consultation (' || v_apt.custom_id || '). ' ||
      CASE
        WHEN v_reminders_created > 0 THEN v_reminders_created || ' medication reminder(s) scheduled at your profile times.'
        ELSE 'Your e-prescription is archived.'
      END,
    v_apt.doctor_name_bn || ' আপনার পরামর্শ সম্পন্ন করেছেন (' || v_apt.custom_id || ')। ডিজিটাল প্রেসক্রিপশন ও ওষুধের সময়সূচী সংরক্ষিত হয়েছে।',
    'appointment',
    '/patient/appointments'
  );

  -- End audit session
  UPDATE public.audit_sessions
  SET status = 'ENDED'
  WHERE appointment_id = p_appointment_id;

  RETURN jsonb_build_object(
    'success', true,
    'appointment_id', p_appointment_id,
    'medical_record_id', v_rec_id,
    'reminders_created', v_reminders_created
  );
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.complete_consultation(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_consultation(uuid, text, jsonb) TO authenticated;

-- 7. Profile Settings RPC: update user's reminder times & sync active medication schedules
CREATE OR REPLACE FUNCTION public.update_medication_reminder_preferences(
  p_enabled boolean,
  p_morning_time text,
  p_noon_time text,
  p_night_time text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_morning text := trim(COALESCE(p_morning_time, '10:00'));
  v_noon text := trim(COALESCE(p_noon_time, '14:00'));
  v_night text := trim(COALESCE(p_night_time, '20:00'));
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF v_morning !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
    RAISE EXCEPTION 'Invalid morning time format (expected HH:mm): %', v_morning;
  END IF;
  IF v_noon !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
    RAISE EXCEPTION 'Invalid noon time format (expected HH:mm): %', v_noon;
  END IF;
  IF v_night !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
    RAISE EXCEPTION 'Invalid night time format (expected HH:mm): %', v_night;
  END IF;

  UPDATE public.profiles
  SET medication_reminders_enabled = COALESCE(p_enabled, true),
      reminder_morning_time = v_morning,
      reminder_noon_time = v_noon,
      reminder_night_time = v_night,
      updated_at = now()
  WHERE id = v_caller_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found for authenticated user.';
  END IF;

  UPDATE public.medication_reminders
  SET morning_time = v_morning,
      noon_time = v_noon,
      night_time = v_night,
      updated_at = now()
  WHERE patient_user_id = v_caller_id
    AND is_active = true;

  RETURN jsonb_build_object(
    'success', true,
    'medication_reminders_enabled', COALESCE(p_enabled, true),
    'reminder_morning_time', v_morning,
    'reminder_noon_time', v_noon,
    'reminder_night_time', v_night
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_medication_reminder_preferences(boolean, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_medication_reminder_preferences(boolean, text, text, text) TO authenticated;

-- 8. Due Medication Dose Processor (creates Web & Mobile in-app notifications in public.notifications)
CREATE OR REPLACE FUNCTION public.process_due_medication_reminders(
  p_now timestamptz DEFAULT now()
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_clinic_now timestamp := (p_now AT TIME ZONE 'Asia/Dhaka');
  v_clinic_date date := (p_now AT TIME ZONE 'Asia/Dhaka')::date;
  v_rem record;
  v_slot text;
  v_slot_time text;
  v_slot_label text;
  v_slot_label_bn text;
  v_slot_ts time;
  v_slot_dt timestamp;
  v_log_id uuid;
  v_notif_id uuid;
  v_created integer := 0;
BEGIN
  FOR v_rem IN
    SELECT
      r.*,
      prof.medication_reminders_enabled
    FROM public.medication_reminders r
    JOIN public.profiles prof ON prof.id = r.patient_user_id
    WHERE r.is_active = true
      AND prof.medication_reminders_enabled = true
      AND v_clinic_date BETWEEN r.start_date AND r.end_date
      AND (v_caller_id IS NULL OR r.patient_user_id = v_caller_id OR public.is_admin())
  LOOP
    FOR v_slot, v_slot_time, v_slot_label, v_slot_label_bn IN
      SELECT * FROM (
        VALUES
          ('morning', v_rem.morning_time, 'Morning', 'সকাল'),
          ('noon', v_rem.noon_time, 'Noon', 'দুপুর'),
          ('night', v_rem.night_time, 'Night', 'রাত')
      ) AS slots(slot, slot_time, slot_label, slot_label_bn)
      WHERE (slot = 'morning' AND v_rem.morning_dose)
         OR (slot = 'noon' AND v_rem.noon_dose)
         OR (slot = 'night' AND v_rem.night_dose)
    LOOP
      v_slot_ts := (v_slot_time || ':00')::time;
      v_slot_dt := (v_clinic_date + v_slot_ts);

      -- Trigger when the scheduled slot time has arrived within the last 60 minutes
      IF v_clinic_now >= v_slot_dt AND v_clinic_now <= (v_slot_dt + interval '60 minutes') THEN
        INSERT INTO public.medication_reminder_logs (
          reminder_id,
          patient_user_id,
          dose_date,
          slot,
          scheduled_time
        ) VALUES (
          v_rem.id,
          v_rem.patient_user_id,
          v_clinic_date,
          v_slot,
          v_slot_time
        )
        ON CONFLICT (reminder_id, dose_date, slot) DO NOTHING
        RETURNING id INTO v_log_id;

        IF v_log_id IS NOT NULL THEN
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
            v_rem.patient_user_id,
            format('%s Pill Reminder: %s', v_slot_label, v_rem.medicine_name),
            format('%s-এর ওষুধের সময়: %s', v_slot_label_bn, v_rem.medicine_name),
            format(
              'Time (%s) to take %s%s. %s',
              v_slot_time,
              v_rem.medicine_name,
              CASE WHEN v_rem.dosage <> '' THEN ' (' || v_rem.dosage || ')' ELSE '' END,
              CASE WHEN v_rem.instructions <> '' THEN v_rem.instructions ELSE 'Follow your doctor''s prescription.' END
            ),
            format(
              'এখন (%s) %s%s খাওয়ার সময় হয়েছে। %s',
              v_slot_time,
              v_rem.medicine_name,
              CASE WHEN v_rem.dosage <> '' THEN ' (' || v_rem.dosage || ')' ELSE '' END,
              COALESCE(NULLIF(v_rem.instructions_bn, ''), NULLIF(v_rem.instructions, ''), 'ডাক্তারের পরামর্শ অনুযায়ী সেবন করুন।')
            ),
            'reminder',
            '/patient/notifications'
          )
          RETURNING id INTO v_notif_id;

          UPDATE public.medication_reminder_logs
          SET notification_id = v_notif_id
          WHERE id = v_log_id;

          v_created := v_created + 1;
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  RETURN v_created;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_due_medication_reminders(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_due_medication_reminders(timestamptz) TO authenticated, service_role;

-- 9. Enable Realtime on medication_reminders (safe/idempotent)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.medication_reminders;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

-- 10. Optional pg_cron schedule every 5 minutes if pg_cron is active
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      PERFORM cron.unschedule('meetdoc_medication_reminders');
    EXCEPTION
      WHEN OTHERS THEN NULL;
    END;
    BEGIN
      PERFORM cron.schedule(
        'meetdoc_medication_reminders',
        '*/5 * * * *',
        'SELECT public.process_due_medication_reminders();'
      );
    EXCEPTION
      WHEN OTHERS THEN NULL;
    END;
  END IF;
END $$;

-- 11. Backfill active medication reminders for recent COMPLETED prescriptions
DO $$
DECLARE
  v_apt_id uuid;
BEGIN
  FOR v_apt_id IN
    SELECT id
    FROM public.appointments
    WHERE status = 'COMPLETED'
      AND prescription IS NOT NULL
      AND jsonb_array_length(COALESCE(prescription->'medicines', '[]'::jsonb)) > 0
      AND NOT EXISTS (
        SELECT 1 FROM public.medication_reminders mr WHERE mr.appointment_id = appointments.id
      )
  LOOP
    PERFORM public.sync_appointment_medication_reminders(v_apt_id);
  END LOOP;
END $$;
