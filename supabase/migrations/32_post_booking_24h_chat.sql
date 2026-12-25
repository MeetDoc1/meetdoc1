-- Migration: 32_post_booking_24h_chat.sql
-- Purpose: Standalone post-booking 24-hour Patient <-> Doctor chat add-on.
--   * Strictly additive: modifies ZERO existing tables, triggers, or RPCs.
--   * Chat activates the moment an appointment is PAID and remains writable for 24 hours.
--   * After 24 hours, the thread remains visible in read-only mode (SELECT allowed, INSERT blocked by RLS).

CREATE TABLE IF NOT EXISTS public.appointment_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  sender_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sender_role text NOT NULL CHECK (sender_role IN ('patient', 'doctor')),
  sender_name text NOT NULL,
  message text NOT NULL CHECK (length(trim(message)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_appointment_chat_messages_apt_created
  ON public.appointment_chat_messages (appointment_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_appointment_chat_messages_sender
  ON public.appointment_chat_messages (sender_user_id);

-- Returns the payment timestamp used to start the 24-hour chat window.
CREATE OR REPLACE FUNCTION public.get_appointment_chat_paid_at(p_appointment_id uuid)
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (
      SELECT MIN(pr.created_at)
      FROM public.payments_and_refunds pr
      WHERE pr.appointment_id = p_appointment_id
        AND pr.event_type = 'INITIAL_BOOKING'
    ),
    (
      SELECT a.created_at
      FROM public.appointments a
      WHERE a.id = p_appointment_id
    )
  );
$$;

-- True when p_user_id is the patient or doctor of a PAID appointment.
CREATE OR REPLACE FUNCTION public.is_appointment_chat_participant(
  p_appointment_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.appointments a
    JOIN public.patients p ON p.id = a.patient_id
    JOIN public.doctors d ON d.id = a.doctor_id
    WHERE a.id = p_appointment_id
      AND a.payment_status = 'PAID'
      AND (p.user_id = p_user_id OR d.user_id = p_user_id)
  );
$$;

-- True only during the 24-hour window after payment for non-cancelled PAID appointments,
-- and validates that sender_role matches the participant's actual role on the appointment.
CREATE OR REPLACE FUNCTION public.is_appointment_chat_writable(
  p_appointment_id uuid,
  p_user_id uuid,
  p_sender_role text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.appointments a
    JOIN public.patients p ON p.id = a.patient_id
    JOIN public.doctors d ON d.id = a.doctor_id
    WHERE a.id = p_appointment_id
      AND a.payment_status = 'PAID'
      AND a.status <> 'CANCELLED'
      AND (
        (p_sender_role = 'patient' AND p.user_id = p_user_id)
        OR (p_sender_role = 'doctor' AND d.user_id = p_user_id)
      )
      AND now() <= public.get_appointment_chat_paid_at(p_appointment_id) + interval '24 hours'
  );
$$;

ALTER TABLE public.appointment_chat_messages ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'appointment_chat_messages'
      AND policyname = 'appointment_chat_select'
  ) THEN
    CREATE POLICY appointment_chat_select
      ON public.appointment_chat_messages
      FOR SELECT
      TO authenticated
      USING (
        public.is_appointment_chat_participant(appointment_id, (SELECT auth.uid()))
        OR public.is_admin()
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'appointment_chat_messages'
      AND policyname = 'appointment_chat_insert'
  ) THEN
    CREATE POLICY appointment_chat_insert
      ON public.appointment_chat_messages
      FOR INSERT
      TO authenticated
      WITH CHECK (
        sender_user_id = (SELECT auth.uid())
        AND public.is_appointment_chat_writable(appointment_id, (SELECT auth.uid()), sender_role)
      );
  END IF;
END;
$$;

GRANT SELECT, INSERT ON public.appointment_chat_messages TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_appointment_chat_paid_at(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_appointment_chat_participant(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_appointment_chat_writable(uuid, uuid, text) TO authenticated;

-- Enable live Supabase Realtime delivery idempotently
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'appointment_chat_messages'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.appointment_chat_messages;
    END IF;
  END IF;
END;
$$;
