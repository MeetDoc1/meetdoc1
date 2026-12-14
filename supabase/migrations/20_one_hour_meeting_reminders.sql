-- ============================================================================
-- Migration 20: 1-Hour Meeting Notifications, Email Dispatch Logs & Fake-Email Filter
-- ============================================================================
-- Ensures doctors and patients with an upcoming PAID meeting starting within
-- the next 1 hour (Asia/Dhaka clinic time) receive shared in-app notifications
-- in public.notifications (identical across Web & Mobile via Supabase Realtime)
-- and queued email dispatches while automatically skipping fake/placeholder
-- or undeliverable email addresses.

-- ----------------------------------------------------------------------------
-- 1. Fake / Non-Deliverable Email Filter
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_deliverable_real_email(p_email text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email text := lower(trim(COALESCE(p_email, '')));
  v_at integer;
  v_local text;
  v_domain text;
BEGIN
  IF v_email = '' OR v_email ~ '\s' OR position('..' in v_email) > 0 THEN
    RETURN false;
  END IF;

  IF v_email !~ '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$' THEN
    RETURN false;
  END IF;

  v_at := position('@' in v_email);
  v_local := split_part(v_email, '@', 1);
  v_domain := split_part(v_email, '@', 2);

  IF v_local = '' OR v_domain = ''
     OR left(v_local, 1) = '.' OR right(v_local, 1) = '.'
     OR left(v_domain, 1) = '.' OR right(v_domain, 1) = '.'
     OR left(v_domain, 1) = '-' OR right(v_domain, 1) = '-' THEN
    RETURN false;
  END IF;

  -- Reject reserved/test/local TLDs
  IF v_domain ~ '\.(test|example|invalid|localhost|local|internal|lan|home|arpa)$' THEN
    RETURN false;
  END IF;

  -- Reject known fake, placeholder, demo, and disposable email domains
  IF v_domain IN (
    'example.com',
    'example.org',
    'example.net',
    'test.com',
    'test.org',
    'test.net',
    'fake.com',
    'fakemail.com',
    'fakeemail.com',
    'dummy.com',
    'notreal.com',
    'invalid.com',
    'noemail.com',
    'meetdoc.test',
    'meetdoc.com.bd',
    'mailinator.com',
    'yopmail.com',
    'tempmail.com',
    'temp-mail.org',
    'guerrillamail.com',
    '10minutemail.com',
    'trashmail.com',
    'sharklasers.com'
  ) THEN
    RETURN false;
  END IF;

  -- Reject obvious fake / placeholder / no-reply local parts
  IF v_local ~ '^(fake|fake[._\-0-9]+|dummy|dummy[._\-0-9]*|noreply|no-reply|donotreply|do-not-reply|patient\.demo|doctor\.demo|demo\.patient[0-9]*|demo\.doctor[0-9]*|testuser[0-9]*|placeholder)$' THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Idempotent 1-Hour Reminder Log Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.appointment_reminder_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  scheduled_start_at timestamptz NOT NULL,
  patient_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  doctor_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  patient_notification_id uuid REFERENCES public.notifications(id) ON DELETE SET NULL,
  doctor_notification_id uuid REFERENCES public.notifications(id) ON DELETE SET NULL,
  patient_email text,
  doctor_email text,
  patient_email_status text NOT NULL DEFAULT 'PENDING'
    CHECK (patient_email_status IN ('PENDING', 'SENT', 'SKIPPED_FAKE', 'FAILED')),
  doctor_email_status text NOT NULL DEFAULT 'PENDING'
    CHECK (doctor_email_status IN ('PENDING', 'SENT', 'SKIPPED_FAKE', 'FAILED')),
  patient_email_sent_at timestamptz,
  doctor_email_sent_at timestamptz,
  last_email_error text,
  notified_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unique_appointment_1h_reminder UNIQUE (appointment_id, scheduled_start_at)
);

CREATE INDEX IF NOT EXISTS idx_appointment_reminder_logs_pending
  ON public.appointment_reminder_logs(scheduled_start_at)
  WHERE patient_email_status = 'PENDING' OR doctor_email_status = 'PENDING';

ALTER TABLE public.appointment_reminder_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "appointment_reminder_logs_admin_select" ON public.appointment_reminder_logs;
CREATE POLICY "appointment_reminder_logs_admin_select"
  ON public.appointment_reminder_logs
  FOR SELECT
  USING (public.is_admin());

-- ----------------------------------------------------------------------------
-- 3. Authoritative 1-Hour Meeting Reminder Processor RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_upcoming_1h_meeting_reminders(
  p_now timestamptz DEFAULT now()
)
RETURNS TABLE (
  reminder_log_id uuid,
  appointment_id uuid,
  appointment_custom_id text,
  appointment_date date,
  start_time time,
  scheduled_start_at timestamptz,
  meeting_room_id text,
  patient_user_id uuid,
  patient_name text,
  patient_email text,
  patient_email_status text,
  doctor_user_id uuid,
  doctor_name text,
  doctor_specialty text,
  doctor_email text,
  doctor_email_status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_uid uuid := auth.uid();
  v_is_privileged boolean := (auth.uid() IS NULL) OR public.is_admin();
  v_apt record;
  v_pat_notif_id uuid;
  v_doc_notif_id uuid;
  v_apt_code text;
  v_time_label text;
  v_date_label text;
  v_pat_status text;
  v_doc_status text;
  v_inserted_id uuid;
BEGIN
  FOR v_apt IN
    SELECT
      a.id,
      a.custom_id,
      a.appointment_date,
      a.start_time,
      a.meeting_room_id,
      ((a.appointment_date + a.start_time) AT TIME ZONE 'Asia/Dhaka') AS start_at_utc,
      p.user_id AS pat_user_id,
      COALESCE(NULLIF(trim(p_prof.full_name), ''), NULLIF(trim(p.patient_name), ''), 'Patient') AS pat_name,
      COALESCE(NULLIF(trim(p_prof.full_name_bn), ''), NULLIF(trim(p_prof.full_name), ''), NULLIF(trim(p.patient_name), ''), 'রোগী') AS pat_name_bn,
      p_prof.email AS pat_email,
      d.user_id AS doc_user_id,
      COALESCE(NULLIF(trim(d_prof.full_name), ''), 'Doctor') AS doc_name,
      COALESCE(NULLIF(trim(d_prof.full_name_bn), ''), NULLIF(trim(d_prof.full_name), ''), 'ডাক্তার') AS doc_name_bn,
      COALESCE(NULLIF(trim(d.specialty), ''), 'General Medicine') AS doc_spec,
      COALESCE(NULLIF(trim(d.specialty_bn), ''), NULLIF(trim(d.specialty), ''), 'সাধারণ চিকিৎসা') AS doc_spec_bn,
      d_prof.email AS doc_email
    FROM public.appointments a
    JOIN public.patients p ON p.id = a.patient_id
    JOIN public.profiles p_prof ON p_prof.id = p.user_id
    JOIN public.doctors d ON d.id = a.doctor_id
    JOIN public.profiles d_prof ON d_prof.id = d.user_id
    WHERE a.status IN ('UPCOMING', 'RESCHEDULED')
      AND a.payment_status = 'PAID'
      AND ((a.appointment_date + a.start_time) AT TIME ZONE 'Asia/Dhaka') > p_now
      AND ((a.appointment_date + a.start_time) AT TIME ZONE 'Asia/Dhaka') <= (p_now + interval '1 hour')
      AND NOT EXISTS (
        SELECT 1
        FROM public.appointment_reminder_logs l
        WHERE l.appointment_id = a.id
          AND l.scheduled_start_at = ((a.appointment_date + a.start_time) AT TIME ZONE 'Asia/Dhaka')
      )
  LOOP
    v_pat_status := CASE WHEN public.is_deliverable_real_email(v_apt.pat_email) THEN 'PENDING' ELSE 'SKIPPED_FAKE' END;
    v_doc_status := CASE WHEN public.is_deliverable_real_email(v_apt.doc_email) THEN 'PENDING' ELSE 'SKIPPED_FAKE' END;
    v_apt_code := COALESCE(NULLIF(trim(v_apt.custom_id), ''), 'APT-' || upper(left(v_apt.id::text, 6)));
    v_time_label := to_char(v_apt.start_time, 'HH12:MI AM');
    v_date_label := to_char(v_apt.appointment_date, 'YYYY-MM-DD');

    -- Claim unique log slot first so concurrent callers never duplicate notifications
    INSERT INTO public.appointment_reminder_logs (
      appointment_id,
      scheduled_start_at,
      patient_user_id,
      doctor_user_id,
      patient_email,
      doctor_email,
      patient_email_status,
      doctor_email_status
    )
    VALUES (
      v_apt.id,
      v_apt.start_at_utc,
      v_apt.pat_user_id,
      v_apt.doc_user_id,
      v_apt.pat_email,
      v_apt.doc_email,
      v_pat_status,
      v_doc_status
    )
    ON CONFLICT (appointment_id, scheduled_start_at) DO NOTHING
    RETURNING id INTO v_inserted_id;

    IF v_inserted_id IS NOT NULL THEN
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
        v_apt.pat_user_id,
        format('Meeting in 1 hour (%s)', v_apt_code),
        format('১ ঘণ্টার মধ্যে পরামর্শ (%s)', v_apt_code),
        format(
          'Reminder: Your video consultation with %s (%s) starts within 1 hour at %s BST (%s).',
          v_apt.doc_name,
          v_apt.doc_spec,
          v_time_label,
          v_date_label
        ),
        format(
          'অনুস্মারক: %s (%s)-এর সাথে আপনার ভিডিও পরামর্শ ১ ঘণ্টার মধ্যে (%s, %s BST) শুরু হবে।',
          v_apt.doc_name_bn,
          v_apt.doc_spec_bn,
          v_date_label,
          v_time_label
        ),
        'reminder',
        '/patient/appointments'
      )
      RETURNING id INTO v_pat_notif_id;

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
        'doctor',
        v_apt.doc_user_id,
        format('Consultation in 1 hour (%s)', v_apt_code),
        format('১ ঘণ্টার মধ্যে রোগীর পরামর্শ (%s)', v_apt_code),
        format(
          'Reminder: Video consultation with %s starts within 1 hour at %s BST (%s). Please review their past medical records.',
          v_apt.pat_name,
          v_time_label,
          v_date_label
        ),
        format(
          'অনুস্মারক: রোগী %s-এর সাথে আপনার ভিডিও পরামর্শ ১ ঘণ্টার মধ্যে (%s, %s BST) শুরু হবে। অনুগ্রহ করে রোগীর পূর্ববর্তী মেডিকেল রেকর্ড দেখে নিন।',
          v_apt.pat_name_bn,
          v_date_label,
          v_time_label
        ),
        'reminder',
        '/doctor/appointments'
      )
      RETURNING id INTO v_doc_notif_id;

      UPDATE public.appointment_reminder_logs
      SET
        patient_notification_id = v_pat_notif_id,
        doctor_notification_id = v_doc_notif_id
      WHERE id = v_inserted_id;
    END IF;
  END LOOP;

  RETURN QUERY
  SELECT
    l.id AS reminder_log_id,
    l.appointment_id,
    a.custom_id AS appointment_custom_id,
    a.appointment_date,
    a.start_time,
    l.scheduled_start_at,
    a.meeting_room_id,
    l.patient_user_id,
    COALESCE(NULLIF(trim(p_prof.full_name), ''), NULLIF(trim(p.patient_name), ''), 'Patient') AS patient_name,
    l.patient_email,
    l.patient_email_status,
    l.doctor_user_id,
    COALESCE(NULLIF(trim(d_prof.full_name), ''), 'Doctor') AS doctor_name,
    COALESCE(NULLIF(trim(d.specialty), ''), 'General Medicine') AS doctor_specialty,
    l.doctor_email,
    l.doctor_email_status
  FROM public.appointment_reminder_logs l
  JOIN public.appointments a ON a.id = l.appointment_id
  JOIN public.patients p ON p.id = a.patient_id
  JOIN public.profiles p_prof ON p_prof.id = p.user_id
  JOIN public.doctors d ON d.id = a.doctor_id
  JOIN public.profiles d_prof ON d_prof.id = d.user_id
  WHERE a.status IN ('UPCOMING', 'RESCHEDULED')
    AND a.payment_status = 'PAID'
    AND l.scheduled_start_at > p_now
    AND (l.patient_email_status = 'PENDING' OR l.doctor_email_status = 'PENDING')
    AND (
      v_is_privileged
      OR l.patient_user_id = v_caller_uid
      OR l.doctor_user_id = v_caller_uid
    )
  ORDER BY l.scheduled_start_at ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.process_upcoming_1h_meeting_reminders(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_upcoming_1h_meeting_reminders(timestamptz) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Server Email Delivery Status Marker RPC (service_role / admin only)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_1h_reminder_email_status(
  p_log_id uuid,
  p_recipient_role text,
  p_status text,
  p_error text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: only service role or administrator may update reminder email delivery status.';
  END IF;

  IF p_status NOT IN ('PENDING', 'SENT', 'SKIPPED_FAKE', 'FAILED') THEN
    RAISE EXCEPTION 'Invalid email status: %', p_status;
  END IF;

  IF p_recipient_role = 'patient' THEN
    UPDATE public.appointment_reminder_logs
    SET
      patient_email_status = p_status,
      patient_email_sent_at = CASE WHEN p_status = 'SENT' THEN now() ELSE patient_email_sent_at END,
      last_email_error = COALESCE(p_error, last_email_error)
    WHERE id = p_log_id;
  ELSIF p_recipient_role = 'doctor' THEN
    UPDATE public.appointment_reminder_logs
    SET
      doctor_email_status = p_status,
      doctor_email_sent_at = CASE WHEN p_status = 'SENT' THEN now() ELSE doctor_email_sent_at END,
      last_email_error = COALESCE(p_error, last_email_error)
    WHERE id = p_log_id;
  ELSE
    RAISE EXCEPTION 'Invalid recipient_role: %', p_recipient_role;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_1h_reminder_email_status(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_1h_reminder_email_status(uuid, text, text, text) TO authenticated, service_role;
