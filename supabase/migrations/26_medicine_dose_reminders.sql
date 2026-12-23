-- ============================================================================
-- MeetDoc — Migration 26: Patient Medicine Dose Schedules & Notifications
-- Description: Lets patients configure morning, noon, and night dose times
--              (e.g. 09:00, 14:00, 22:00) and automatically generates shared
--              cross-platform notifications for prescribed frequencies like
--              "1+0+1", "1+1+1", "Twice daily", etc.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.patient_medicine_schedules (
  patient_user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  morning_time text NOT NULL DEFAULT '09:00',
  noon_time text NOT NULL DEFAULT '14:00',
  night_time text NOT NULL DEFAULT '22:00',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.medicine_reminder_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  appointment_id uuid NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  medicine_name text NOT NULL,
  dose_date date NOT NULL,
  dose_slot text NOT NULL CHECK (dose_slot IN ('morning', 'noon', 'night')),
  notification_id uuid REFERENCES public.notifications(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (patient_user_id, appointment_id, medicine_name, dose_date, dose_slot)
);

CREATE INDEX IF NOT EXISTS idx_medicine_reminder_logs_user_date
  ON public.medicine_reminder_logs(patient_user_id, dose_date);

ALTER TABLE public.patient_medicine_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicine_reminder_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "patient_medicine_schedules_own" ON public.patient_medicine_schedules;
CREATE POLICY "patient_medicine_schedules_own" ON public.patient_medicine_schedules
  FOR ALL USING (patient_user_id = auth.uid())
  WITH CHECK (patient_user_id = auth.uid());

DROP POLICY IF EXISTS "medicine_reminder_logs_own" ON public.medicine_reminder_logs;
CREATE POLICY "medicine_reminder_logs_own" ON public.medicine_reminder_logs
  FOR SELECT USING (patient_user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.parse_medicine_dose_slots(p_frequency text)
RETURNS text[]
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_norm text;
  v_match text[];
  v_slots text[] := ARRAY[]::text[];
BEGIN
  IF p_frequency IS NULL OR length(trim(p_frequency)) = 0 THEN
    RETURN v_slots;
  END IF;

  v_norm := lower(translate(trim(p_frequency), '০১২৩৪৫৬৭৮৯', '0123456789'));
  v_match := regexp_match(v_norm, '(\d+(?:\.\d+)?)\s*[+\-\s]\s*(\d+(?:\.\d+)?)\s*[+\-\s]\s*(\d+(?:\.\d+)?)');

  IF v_match IS NOT NULL THEN
    IF (v_match[1])::numeric > 0 THEN v_slots := array_append(v_slots, 'morning'); END IF;
    IF (v_match[2])::numeric > 0 THEN v_slots := array_append(v_slots, 'noon'); END IF;
    IF (v_match[3])::numeric > 0 THEN v_slots := array_append(v_slots, 'night'); END IF;
    RETURN v_slots;
  END IF;

  IF v_norm ~ '(morning|সকাল|breakfast|\bam\b)' THEN v_slots := array_append(v_slots, 'morning'); END IF;
  IF v_norm ~ '(noon|afternoon|lunch|midday|দুপুর)' THEN v_slots := array_append(v_slots, 'noon'); END IF;
  IF v_norm ~ '(night|bedtime|dinner|sleep|\bhs\b|রাত)' THEN v_slots := array_append(v_slots, 'night'); END IF;

  IF array_length(v_slots, 1) IS NOT NULL THEN
    RETURN v_slots;
  END IF;

  IF v_norm ~ '(3\s*times|three\s*times|thrice|\btds\b|\btid\b|৩\s*বার)' THEN
    RETURN ARRAY['morning', 'noon', 'night'];
  ELSIF v_norm ~ '(2\s*times|twice|\bbd\b|\bbid\b|২\s*বার)' THEN
    RETURN ARRAY['morning', 'night'];
  ELSIF v_norm ~ '(1\s*time|once|\bod\b|\bqd\b|daily|১\s*বার)' THEN
    RETURN ARRAY['morning'];
  END IF;

  RETURN v_slots;
END;
$$;

CREATE OR REPLACE FUNCTION public.parse_medicine_duration_days(p_duration text)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_norm text;
  v_num text[];
BEGIN
  IF p_duration IS NULL OR length(trim(p_duration)) = 0 THEN
    RETURN 7;
  END IF;
  v_norm := lower(translate(trim(p_duration), '০১২৩৪৫৬৭৮৯', '0123456789'));
  IF v_norm ~ '(ongoing|continue|indefinite|চলমান)' THEN
    RETURN 3650;
  END IF;
  v_num := regexp_match(v_norm, '(\d+)');
  IF v_num IS NULL THEN
    RETURN 7;
  END IF;
  IF v_norm ~ '(week|সপ্তাহ)' THEN
    RETURN GREATEST(1, (v_num[1])::integer * 7);
  ELSIF v_norm ~ '(month|মাস)' THEN
    RETURN GREATEST(1, (v_num[1])::integer * 30);
  END IF;
  RETURN GREATEST(1, (v_num[1])::integer);
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_medicine_reminder_settings(
  p_enabled boolean DEFAULT true,
  p_morning_time text DEFAULT '09:00',
  p_noon_time text DEFAULT '14:00',
  p_night_time text DEFAULT '22:00'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_morning text := CASE WHEN p_morning_time ~ '^\d{2}:\d{2}$' THEN p_morning_time ELSE '09:00' END;
  v_noon text := CASE WHEN p_noon_time ~ '^\d{2}:\d{2}$' THEN p_noon_time ELSE '14:00' END;
  v_night text := CASE WHEN p_night_time ~ '^\d{2}:\d{2}$' THEN p_night_time ELSE '22:00' END;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  INSERT INTO public.patient_medicine_schedules (
    patient_user_id, enabled, morning_time, noon_time, night_time, updated_at
  )
  VALUES (v_uid, COALESCE(p_enabled, true), v_morning, v_noon, v_night, now())
  ON CONFLICT (patient_user_id) DO UPDATE
  SET enabled = EXCLUDED.enabled,
      morning_time = EXCLUDED.morning_time,
      noon_time = EXCLUDED.noon_time,
      night_time = EXCLUDED.night_time,
      updated_at = now();

  RETURN jsonb_build_object(
    'enabled', COALESCE(p_enabled, true),
    'morningTime', v_morning,
    'noonTime', v_noon,
    'nightTime', v_night
  );
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_medicine_reminder_settings(boolean, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_medicine_reminder_settings(boolean, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.process_due_medicine_reminders(
  p_now timestamptz DEFAULT now()
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clinic_now timestamp := (p_now AT TIME ZONE 'Asia/Dhaka');
  v_today date := v_clinic_now::date;
  v_now_hhmm text := to_char(v_clinic_now, 'HH24:MI');
  v_sched record;
  v_apt record;
  v_med jsonb;
  v_slot text;
  v_slot_time text;
  v_slot_label_en text;
  v_slot_label_bn text;
  v_med_name text;
  v_dosage text;
  v_freq text;
  v_instr text;
  v_duration_days integer;
  v_log_id uuid;
  v_notif_id uuid;
  v_created integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN 0;
  END IF;

  SELECT
    COALESCE(s.enabled, true) AS enabled,
    COALESCE(s.morning_time, '09:00') AS morning_time,
    COALESCE(s.noon_time, '14:00') AS noon_time,
    COALESCE(s.night_time, '22:00') AS night_time
  INTO v_sched
  FROM public.patient_medicine_schedules s
  WHERE s.patient_user_id = v_uid;

  IF NOT FOUND THEN
    v_sched := ROW(true, '09:00', '14:00', '22:00');
  END IF;

  IF NOT v_sched.enabled THEN
    RETURN 0;
  END IF;

  FOR v_apt IN
    SELECT
      a.id,
      a.appointment_date,
      a.prescription,
      COALESCE(NULLIF(trim(d_prof.full_name), ''), 'Doctor') AS doc_name
    FROM public.appointments a
    JOIN public.patients p ON p.id = a.patient_id
    JOIN public.doctors d ON d.id = a.doctor_id
    JOIN public.profiles d_prof ON d_prof.id = d.user_id
    WHERE p.user_id = v_uid
      AND a.status NOT IN ('CANCELLED', 'NO_SHOW')
      AND a.prescription IS NOT NULL
      AND jsonb_typeof(a.prescription->'medicines') = 'array'
  LOOP
    FOR v_med IN SELECT value FROM jsonb_array_elements(v_apt.prescription->'medicines')
    LOOP
      v_med_name := COALESCE(NULLIF(trim(v_med->>'name'), ''), 'Prescribed Medicine');
      v_dosage := COALESCE(NULLIF(trim(v_med->>'dosage'), ''), '1 dose');
      v_freq := COALESCE(trim(v_med->>'frequency'), '');
      v_instr := COALESCE(trim(v_med->>'instructions'), '');
      v_duration_days := public.parse_medicine_duration_days(v_med->>'duration');

      IF v_today >= v_apt.appointment_date AND v_today < (v_apt.appointment_date + v_duration_days) THEN
        FOREACH v_slot IN ARRAY public.parse_medicine_dose_slots(v_freq)
        LOOP
          v_slot_time := CASE v_slot
            WHEN 'morning' THEN v_sched.morning_time
            WHEN 'noon' THEN v_sched.noon_time
            ELSE v_sched.night_time
          END;
          IF v_now_hhmm >= v_slot_time THEN
            INSERT INTO public.medicine_reminder_logs (
              patient_user_id, appointment_id, medicine_name, dose_date, dose_slot
            )
            VALUES (v_uid, v_apt.id, v_med_name, v_today, v_slot)
            ON CONFLICT (patient_user_id, appointment_id, medicine_name, dose_date, dose_slot) DO NOTHING
            RETURNING id INTO v_log_id;

            IF v_log_id IS NOT NULL THEN
              v_slot_label_en := CASE v_slot WHEN 'morning' THEN 'Morning' WHEN 'noon' THEN 'Noon' ELSE 'Night' END;
              v_slot_label_bn := CASE v_slot WHEN 'morning' THEN 'সকাল' WHEN 'noon' THEN 'দুপুর' ELSE 'রাত' END;

              INSERT INTO public.notifications (
                recipient_role,
                recipient_id,
                title,
                title_bn,
                message,
                message_bn,
                category,
                link
              )
              VALUES (
                'patient',
                v_uid,
                format('Medicine Reminder: %s (%s)', v_med_name, v_slot_label_en),
                format('ওষুধের সময়: %s (%s)', v_med_name, v_slot_label_bn),
                format(
                  'Time for your %s dose (%s): %s — %s (%s).%s Prescribed by %s.',
                  lower(v_slot_label_en),
                  v_slot_time,
                  v_med_name,
                  v_dosage,
                  v_freq,
                  CASE WHEN v_instr <> '' THEN ' ' || v_instr || '.' ELSE '' END,
                  v_apt.doc_name
                ),
                format(
                  '%s (%s) ওষুধ সেবনের সময় হয়েছে: %s — %s (%s)। চিকিৎসক: %s।',
                  v_slot_label_bn,
                  v_slot_time,
                  v_med_name,
                  v_dosage,
                  v_freq,
                  v_apt.doc_name
                ),
                'reminder',
                '/patient/appointments'
              )
              RETURNING id INTO v_notif_id;

              UPDATE public.medicine_reminder_logs
              SET notification_id = v_notif_id
              WHERE id = v_log_id;

              v_created := v_created + 1;
            END IF;
          END IF;
        END LOOP;
      END IF;
    END LOOP;
  END LOOP;

  RETURN v_created;
END;
$$;

REVOKE ALL ON FUNCTION public.process_due_medicine_reminders(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_due_medicine_reminders(timestamptz) TO authenticated, service_role;
