-- ============================================================================
-- Migration 21: Keep 1-Hour Dashboard & Mobile In-App Notifications Only
-- ============================================================================
-- Removes outbound email queueing/tracking from 1-hour meeting reminders while
-- preserving identical in-app notifications in public.notifications across Web
-- and Mobile.

DROP FUNCTION IF EXISTS public.mark_1h_reminder_email_status(uuid, text, text, text);
DROP FUNCTION IF EXISTS public.process_upcoming_1h_meeting_reminders(timestamptz);

ALTER TABLE IF EXISTS public.appointment_reminder_logs
  DROP COLUMN IF EXISTS patient_email,
  DROP COLUMN IF EXISTS doctor_email,
  DROP COLUMN IF EXISTS patient_email_status,
  DROP COLUMN IF EXISTS doctor_email_status,
  DROP COLUMN IF EXISTS patient_email_sent_at,
  DROP COLUMN IF EXISTS doctor_email_sent_at,
  DROP COLUMN IF EXISTS last_email_error;

CREATE OR REPLACE FUNCTION public.process_upcoming_1h_meeting_reminders(
  p_now timestamptz DEFAULT now()
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_apt record;
  v_pat_notif_id uuid;
  v_doc_notif_id uuid;
  v_apt_code text;
  v_time_label text;
  v_date_label text;
  v_inserted_id uuid;
  v_created_count integer := 0;
BEGIN
  FOR v_apt IN
    SELECT
      a.id,
      a.custom_id,
      a.appointment_date,
      a.start_time,
      ((a.appointment_date + a.start_time) AT TIME ZONE 'Asia/Dhaka') AS start_at_utc,
      p.user_id AS pat_user_id,
      COALESCE(NULLIF(trim(p_prof.full_name), ''), NULLIF(trim(p.patient_name), ''), 'Patient') AS pat_name,
      COALESCE(NULLIF(trim(p_prof.full_name_bn), ''), NULLIF(trim(p_prof.full_name), ''), NULLIF(trim(p.patient_name), ''), 'রোগী') AS pat_name_bn,
      d.user_id AS doc_user_id,
      COALESCE(NULLIF(trim(d_prof.full_name), ''), 'Doctor') AS doc_name,
      COALESCE(NULLIF(trim(d_prof.full_name_bn), ''), NULLIF(trim(d_prof.full_name), ''), 'ডাক্তার') AS doc_name_bn,
      COALESCE(NULLIF(trim(d.specialty), ''), 'General Medicine') AS doc_spec,
      COALESCE(NULLIF(trim(d.specialty_bn), ''), NULLIF(trim(d.specialty), ''), 'সাধারণ চিকিৎসা') AS doc_spec_bn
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
    v_apt_code := COALESCE(NULLIF(trim(v_apt.custom_id), ''), 'APT-' || upper(left(v_apt.id::text, 6)));
    v_time_label := to_char(v_apt.start_time, 'HH12:MI AM');
    v_date_label := to_char(v_apt.appointment_date, 'YYYY-MM-DD');

    INSERT INTO public.appointment_reminder_logs (
      appointment_id,
      scheduled_start_at,
      patient_user_id,
      doctor_user_id
    )
    VALUES (
      v_apt.id,
      v_apt.start_at_utc,
      v_apt.pat_user_id,
      v_apt.doc_user_id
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

      v_created_count := v_created_count + 1;
    END IF;
  END LOOP;

  RETURN v_created_count;
END;
$$;

REVOKE ALL ON FUNCTION public.process_upcoming_1h_meeting_reminders(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_upcoming_1h_meeting_reminders(timestamptz) TO authenticated, service_role;
