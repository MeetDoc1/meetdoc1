-- ============================================================================
-- MeetDoc — Migration 12: 30-Minute Pending Payment Hold & Reschedule Settlement
-- Architecture: Safe, Idempotent, Non-Destructive Migration
-- Purpose:
--   1. Hold unpaid initial bookings and unpaid rescheduling fees for 30 minutes
--      (payment_expires_at = now() + interval '30 minutes') if checkout is
--      cancelled or fails so they remain visible in Patient Appointments & Overview.
--   2. Store prior slot details on appointments during pending reschedules so if
--      the ৳300 rescheduling fee is not paid within 30 minutes, the appointment
--      safely reverts to its original slot (for PAID consultations) or expires.
--   3. Expire stale (>30 min) unpaid reservations atomically and clear hold fields
--      upon verified bKash payment settlement.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Schema extensions on public.appointments (idempotent)
-- ----------------------------------------------------------------------------
ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS payment_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS pending_reschedule_prev_date date,
  ADD COLUMN IF NOT EXISTS pending_reschedule_prev_time time,
  ADD COLUMN IF NOT EXISTS pending_reschedule_prev_end_time time,
  ADD COLUMN IF NOT EXISTS pending_reschedule_prev_status text;

CREATE INDEX IF NOT EXISTS idx_appointments_payment_expires_at
  ON public.appointments(payment_expires_at)
  WHERE payment_expires_at IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. Atomic 30-Minute Hold Expiration / Cleanup RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.expire_unpaid_appointments()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row record;
  v_patient_user_id uuid;
  v_unpaid_resched_total integer := 0;
  v_expired_bookings integer := 0;
  v_reverted_reschedules integer := 0;
  v_reverted_ok boolean := false;
BEGIN
  FOR v_row IN
    SELECT a.*, p.user_id AS patient_user_id
    FROM public.appointments a
    JOIN public.patients p ON p.id = a.patient_id
    WHERE a.payment_expires_at IS NOT NULL
      AND a.payment_expires_at <= now()
      AND a.status IN ('PENDING', 'UPCOMING', 'RESCHEDULED')
    FOR UPDATE OF a SKIP LOCKED
  LOOP
    v_patient_user_id := v_row.patient_user_id;

    -- Case A: Initial booking was never paid within 30 minutes -> cancel & free slot
    IF v_row.payment_status = 'PENDING' THEN
      UPDATE public.appointments
      SET status = 'CANCELLED',
          cancellation_reason = 'Payment window (30 minutes) expired before payment confirmation.',
          cancelled_by_role = 'admin',
          cancelled_at = now(),
          payment_expires_at = NULL,
          pending_reschedule_prev_date = NULL,
          pending_reschedule_prev_time = NULL,
          pending_reschedule_prev_end_time = NULL,
          pending_reschedule_prev_status = NULL,
          updated_at = now()
      WHERE id = v_row.id;

      UPDATE public.payments_and_refunds
      SET status = 'FAILED'
      WHERE appointment_id = v_row.id
        AND status = 'PENDING';

      IF v_patient_user_id IS NOT NULL THEN
        INSERT INTO public.notifications (
          recipient_role, recipient_id, title, title_bn, message, message_bn, category, link
        ) VALUES (
          'patient',
          v_patient_user_id,
          'Unpaid Appointment Hold Expired',
          'অপরিশোধিত অ্যাপয়েন্টমেন্টের সময় শেষ',
          'Your unpaid booking hold for ' || COALESCE(v_row.custom_id, v_row.id::text) || ' expired after 30 minutes and the slot has been released.',
          COALESCE(v_row.custom_id, v_row.id::text) || '-এর ৩০ মিনিটের পেমেন্ট সময়সীমা শেষ হয়েছে এবং স্লটটি মুক্ত করা হয়েছে।',
          'cancellation',
          '/patient/appointments'
        );
      END IF;

      v_expired_bookings := v_expired_bookings + 1;

    -- Case B: Consultation was PAID, patient rescheduled, but never paid ৳300 within 30 minutes
    ELSIF EXISTS (
      SELECT 1 FROM public.payments_and_refunds pr
      WHERE pr.appointment_id = v_row.id
        AND pr.event_type = 'RESCHEDULING_FEE'
        AND pr.status = 'PENDING'
    ) THEN
      SELECT COALESCE(SUM(amount), 0)
      INTO v_unpaid_resched_total
      FROM public.payments_and_refunds
      WHERE appointment_id = v_row.id
        AND event_type = 'RESCHEDULING_FEE'
        AND status = 'PENDING';

      v_reverted_ok := false;
      IF v_row.pending_reschedule_prev_date IS NOT NULL
         AND v_row.pending_reschedule_prev_time IS NOT NULL
         AND v_row.pending_reschedule_prev_end_time IS NOT NULL THEN
        BEGIN
          UPDATE public.appointments
          SET appointment_date = v_row.pending_reschedule_prev_date,
              start_time = v_row.pending_reschedule_prev_time,
              end_time = v_row.pending_reschedule_prev_end_time,
              status = COALESCE(v_row.pending_reschedule_prev_status, 'UPCOMING'),
              rescheduling_fee = GREATEST(0, rescheduling_fee - v_unpaid_resched_total),
              payment_expires_at = NULL,
              pending_reschedule_prev_date = NULL,
              pending_reschedule_prev_time = NULL,
              pending_reschedule_prev_end_time = NULL,
              pending_reschedule_prev_status = NULL,
              updated_at = now()
          WHERE id = v_row.id;
          v_reverted_ok := true;
        EXCEPTION
          WHEN exclusion_violation THEN
            v_reverted_ok := false;
        END;
      END IF;

      IF NOT v_reverted_ok THEN
        UPDATE public.appointments
        SET payment_expires_at = NULL,
            pending_reschedule_prev_date = NULL,
            pending_reschedule_prev_time = NULL,
            pending_reschedule_prev_end_time = NULL,
            pending_reschedule_prev_status = NULL,
            updated_at = now()
        WHERE id = v_row.id;
      END IF;

      UPDATE public.payments_and_refunds
      SET status = 'FAILED'
      WHERE appointment_id = v_row.id
        AND event_type = 'RESCHEDULING_FEE'
        AND status = 'PENDING';

      IF v_patient_user_id IS NOT NULL THEN
        INSERT INTO public.notifications (
          recipient_role, recipient_id, title, title_bn, message, message_bn, category, link
        ) VALUES (
          'patient',
          v_patient_user_id,
          'Reschedule Fee Payment Expired',
          'রিস্কেডিউল পেমেন্টের সময়সীমা শেষ',
          'The 30-minute window to pay the rescheduling charge for ' || COALESCE(v_row.custom_id, v_row.id::text) || ' expired.' ||
            CASE WHEN v_reverted_ok THEN ' Your previous appointment slot has been restored.' ELSE '' END,
          COALESCE(v_row.custom_id, v_row.id::text) || '-এর রিস্কেডিউল ফি পরিশোধের ৩০ মিনিট সময় শেষ হয়েছে।',
          'reschedule',
          '/patient/appointments'
        );
      END IF;

      v_reverted_reschedules := v_reverted_reschedules + 1;
    ELSE
      -- Stale timestamp on already-settled row -> clear
      UPDATE public.appointments
      SET payment_expires_at = NULL,
          updated_at = now()
      WHERE id = v_row.id;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'expired_bookings', v_expired_bookings,
    'reverted_reschedules', v_reverted_reschedules
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.expire_unpaid_appointments() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expire_unpaid_appointments() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Update get_doctor_booked_slots so expired (>30m) unpaid holds do not block slots
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_doctor_booked_slots(
  p_doctor_id uuid,
  p_start_date date DEFAULT (now() AT TIME ZONE 'Asia/Dhaka')::date,
  p_end_date date DEFAULT ((now() AT TIME ZONE 'Asia/Dhaka')::date + 7)
)
RETURNS TABLE (
  appointment_date date,
  start_time time,
  end_time time
)
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
  SELECT a.appointment_date, a.start_time, a.end_time
  FROM public.appointments a
  WHERE a.doctor_id = p_doctor_id
    AND a.appointment_date BETWEEN p_start_date AND p_end_date
    AND a.status NOT IN ('CANCELLED')
    AND (
      a.payment_status <> 'PENDING'
      OR a.payment_expires_at IS NULL
      OR a.payment_expires_at > now()
    );
$$ LANGUAGE sql;

GRANT EXECUTE ON FUNCTION public.get_doctor_booked_slots(uuid, date, date) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Update book_appointment_slot to stamp 30-minute hold on PENDING bookings
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.book_appointment_slot(
  p_doctor_id uuid,
  p_date date,
  p_start_time time,
  p_reason text,
  p_symptoms text[],
  p_payment_method text,
  p_payment_reference text DEFAULT NULL
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_today_dhaka date := (now() AT TIME ZONE 'Asia/Dhaka')::date;
  v_patient_id uuid;
  v_patient_name text;
  v_patient_name_bn text;
  v_doctor record;
  v_end_time time;
  v_day_name text;
  v_schedule record;
  v_has_interval boolean := false;
  v_interval jsonb;
  v_slot_duration integer := 20;
  v_doctor_share integer;
  v_platform_fee integer;
  v_new_apt_id uuid;
  v_custom_apt_id text;
  v_custom_txn_id text;
  v_meeting_room_id text;
  v_payment_status text;
  v_expires_at timestamptz;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to book consultations.';
  END IF;

  -- Reclaim any expired 30-minute unpaid holds first
  PERFORM public.expire_unpaid_appointments();

  SELECT p.id, pr.full_name, COALESCE(pr.full_name_bn, pr.full_name)
  INTO v_patient_id, v_patient_name, v_patient_name_bn
  FROM public.patients p
  JOIN public.profiles pr ON pr.id = p.user_id
  WHERE p.user_id = v_caller_id;

  IF v_patient_id IS NULL THEN
    RAISE EXCEPTION 'Patient clinical profile not found for active user.';
  END IF;

  IF p_date < v_today_dhaka THEN
    RAISE EXCEPTION 'Cannot book an appointment in the past.';
  END IF;
  IF p_date > (v_today_dhaka + 7) THEN
    RAISE EXCEPTION 'Appointments can only be scheduled up to 7 days in advance.';
  END IF;

  SELECT d.*, pr.full_name, COALESCE(pr.full_name_bn, pr.full_name) AS full_name_bn
  INTO v_doctor
  FROM public.doctors d
  JOIN public.profiles pr ON pr.id = d.user_id
  WHERE d.id = p_doctor_id;

  IF v_doctor.id IS NULL THEN
    RAISE EXCEPTION 'Doctor not found.';
  END IF;
  IF NOT v_doctor.is_verified OR v_doctor.status <> 'active' THEN
    RAISE EXCEPTION 'Selected doctor is currently unavailable for bookings.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.blackout_dates WHERE doctor_id = p_doctor_id AND date = p_date) THEN
    RAISE EXCEPTION 'Doctor has scheduled leave on the selected date.';
  END IF;

  v_end_time := (p_start_time + (v_slot_duration || ' minutes')::interval)::time;
  v_day_name := trim(to_char(p_date, 'Day'));

  SELECT * INTO v_schedule
  FROM public.doctor_schedules
  WHERE doctor_id = p_doctor_id AND day_of_week = v_day_name AND is_available = true;

  IF v_schedule.id IS NULL THEN
    RAISE EXCEPTION 'Doctor does not practice on %.', v_day_name;
  END IF;

  FOR v_interval IN SELECT * FROM jsonb_array_elements(v_schedule.intervals)
  LOOP
    IF p_start_time >= (v_interval->>'startTime')::time
       AND v_end_time <= (v_interval->>'endTime')::time THEN
      v_has_interval := true;
      EXIT;
    END IF;
  END LOOP;

  IF NOT v_has_interval THEN
    RAISE EXCEPTION 'Requested time %–% falls outside doctor availability on %.', p_start_time, v_end_time, v_day_name;
  END IF;

  v_platform_fee := round(v_doctor.consultation_fee * 0.25);
  v_doctor_share := v_doctor.consultation_fee - v_platform_fee;

  v_custom_apt_id := 'APT-' || nextval('public.seq_appointment_custom_id')::text;
  v_custom_txn_id := 'TXN-' || nextval('public.seq_txn_custom_id')::text;
  v_meeting_room_id := 'meetdoc-' || lower(v_custom_apt_id);

  v_payment_status := CASE
    WHEN p_payment_reference IS NOT NULL AND length(trim(p_payment_reference)) > 0 THEN 'PAID'
    ELSE 'PENDING'
  END;
  v_expires_at := CASE
    WHEN v_payment_status = 'PENDING' THEN now() + interval '30 minutes'
    ELSE NULL
  END;

  BEGIN
    INSERT INTO public.appointments (
      custom_id, patient_id, doctor_id, appointment_date, start_time, end_time,
      duration_minutes, consultation_fee, doctor_share, platform_fee,
      status, payment_status, payment_expires_at, reason_for_visit, symptoms, meeting_room_id
    ) VALUES (
      v_custom_apt_id, v_patient_id, p_doctor_id, p_date, p_start_time, v_end_time,
      20, v_doctor.consultation_fee, v_doctor_share, v_platform_fee,
      'UPCOMING', v_payment_status, v_expires_at,
      COALESCE(NULLIF(trim(p_reason), ''), 'Telemedicine health consultation'),
      COALESCE(p_symptoms, '{}'), v_meeting_room_id
    ) RETURNING id INTO v_new_apt_id;
  EXCEPTION
    WHEN exclusion_violation THEN
      RAISE EXCEPTION 'This appointment slot has already been booked. Please choose an alternative slot.';
  END;

  INSERT INTO public.payments_and_refunds (
    custom_id, appointment_id, patient_id, doctor_id, event_type, amount,
    doctor_share, platform_fee, payment_method, transaction_reference, status
  ) VALUES (
    v_custom_txn_id, v_new_apt_id, v_patient_id, p_doctor_id, 'INITIAL_BOOKING',
    v_doctor.consultation_fee, v_doctor_share, v_platform_fee,
    p_payment_method, p_payment_reference, v_payment_status
  );

  INSERT INTO public.notifications (
    recipient_role, recipient_id, title, title_bn, message, message_bn, category, link
  ) VALUES
  (
    'patient', v_caller_id,
    CASE WHEN v_payment_status = 'PAID' THEN 'Appointment Booked Successfully' ELSE 'Appointment Held for 30 Minutes (Payment Pending)' END,
    CASE WHEN v_payment_status = 'PAID' THEN 'অ্যাপয়েন্টমেন্ট সফলভাবে বুক হয়েছে' ELSE 'অ্যাপয়েন্টমেন্ট ৩০ মিনিটের জন্য সংরক্ষিত (পেমেন্ট অপেক্ষমাণ)' END,
    'Your visit with ' || v_doctor.full_name || ' is scheduled for ' || p_date || ' at ' || to_char(p_start_time, 'HH12:MI AM') ||
      CASE WHEN v_payment_status = 'PENDING' THEN ' (held for 30 minutes until bKash payment completes).' ELSE '.' END,
    v_doctor.full_name_bn || '-এর সাথে ' || p_date || ' তারিখ ' || to_char(p_start_time, 'HH12:MI AM') || ' সময়ে অ্যাপয়েন্টমেন্ট নির্ধারিত হয়েছে।',
    'appointment', '/patient/appointments'
  ),
  (
    'doctor', v_doctor.user_id,
    'New Patient Consultation Booked',
    'নতুন রোগী পরামর্শ বুকিং',
    v_patient_name || ' scheduled a consultation for ' || p_date || ' at ' || to_char(p_start_time, 'HH12:MI AM') || '.',
    v_patient_name_bn || ' ' || p_date || ' তারিখ ' || to_char(p_start_time, 'HH12:MI AM') || ' সময়ের জন্য বুকিং করেছেন।',
    'appointment', '/doctor/appointments'
  );

  INSERT INTO public.audit_sessions (
    custom_id, appointment_id, doctor_name, patient_name, start_time, duration_minutes, status, verified_status, encryption
  ) VALUES (
    'AUD-' || nextval('public.seq_audit_custom_id')::text,
    v_new_apt_id, v_doctor.full_name, v_patient_name,
    to_char(p_start_time, 'HH12:MI AM'), 20, 'PENDING', 'VERIFIED', 'E2EE (Simulated)'
  );

  RETURN jsonb_build_object(
    'success', true,
    'appointment_id', v_new_apt_id,
    'custom_id', v_custom_apt_id,
    'meeting_room_id', v_meeting_room_id,
    'payment_status', v_payment_status,
    'payment_expires_at', v_expires_at
  );
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 5. Update reschedule_appointment to save rollback slot + stamp 30-min hold
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reschedule_appointment(
  p_appointment_id uuid,
  p_new_date date,
  p_new_start_time time
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_today_dhaka date := (now() AT TIME ZONE 'Asia/Dhaka')::date;
  v_apt record;
  v_doctor record;
  v_new_end_time time;
  v_day_name text;
  v_schedule record;
  v_has_interval boolean := false;
  v_interval jsonb;
  v_rescheduling_fee integer := 300;
  v_custom_txn_id text;
  v_expires_at timestamptz := now() + interval '30 minutes';
  v_existing_pending_resched boolean := false;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  PERFORM public.expire_unpaid_appointments();

  SELECT a.*, p.user_id AS patient_user_id
  INTO v_apt
  FROM public.appointments a
  JOIN public.patients p ON p.id = a.patient_id
  WHERE a.id = p_appointment_id;

  IF v_apt.id IS NULL THEN
    RAISE EXCEPTION 'Appointment not found or its payment window expired.';
  END IF;

  IF v_apt.patient_user_id <> v_caller_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized to reschedule this appointment.';
  END IF;

  IF v_apt.status IN ('CANCELLED', 'COMPLETED', 'NO_SHOW') THEN
    RAISE EXCEPTION 'Cannot reschedule an appointment with status %.', v_apt.status;
  END IF;

  IF v_apt.appointment_date <= v_today_dhaka THEN
    RAISE EXCEPTION 'Rescheduling is permitted only at least one calendar day prior to the scheduled date.';
  END IF;

  IF p_new_date < v_today_dhaka THEN
    RAISE EXCEPTION 'Cannot reschedule to a past date.';
  END IF;
  IF p_new_date > (v_today_dhaka + 7) THEN
    RAISE EXCEPTION 'Replacement slot must be within 7 days from today.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.blackout_dates WHERE doctor_id = v_apt.doctor_id AND date = p_new_date) THEN
    RAISE EXCEPTION 'Doctor has scheduled leave on the replacement date.';
  END IF;

  v_new_end_time := (p_new_start_time + interval '20 minutes')::time;
  v_day_name := trim(to_char(p_new_date, 'Day'));

  SELECT * INTO v_schedule
  FROM public.doctor_schedules
  WHERE doctor_id = v_apt.doctor_id AND day_of_week = v_day_name AND is_available = true;

  IF v_schedule.id IS NULL THEN
    RAISE EXCEPTION 'Doctor does not practice on %.', v_day_name;
  END IF;

  FOR v_interval IN SELECT * FROM jsonb_array_elements(v_schedule.intervals)
  LOOP
    IF p_new_start_time >= (v_interval->>'startTime')::time
       AND v_new_end_time <= (v_interval->>'endTime')::time THEN
      v_has_interval := true;
      EXIT;
    END IF;
  END LOOP;

  IF NOT v_has_interval THEN
    RAISE EXCEPTION 'Replacement slot %–% is outside doctor practice intervals.', p_new_start_time, v_new_end_time;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.payments_and_refunds
    WHERE appointment_id = p_appointment_id
      AND event_type = 'RESCHEDULING_FEE'
      AND status = 'PENDING'
  ) INTO v_existing_pending_resched;

  BEGIN
    UPDATE public.appointments
    SET appointment_date = p_new_date,
        start_time = p_new_start_time,
        end_time = v_new_end_time,
        status = 'RESCHEDULED',
        rescheduling_fee = CASE
          WHEN v_existing_pending_resched THEN rescheduling_fee
          ELSE rescheduling_fee + v_rescheduling_fee
        END,
        payment_expires_at = v_expires_at,
        pending_reschedule_prev_date = COALESCE(pending_reschedule_prev_date, v_apt.appointment_date),
        pending_reschedule_prev_time = COALESCE(pending_reschedule_prev_time, v_apt.start_time),
        pending_reschedule_prev_end_time = COALESCE(pending_reschedule_prev_end_time, v_apt.end_time),
        pending_reschedule_prev_status = COALESCE(pending_reschedule_prev_status, v_apt.status)
    WHERE id = p_appointment_id;
  EXCEPTION
    WHEN exclusion_violation THEN
      RAISE EXCEPTION 'The selected replacement slot is already occupied. Original appointment remains unchanged.';
  END;

  IF NOT v_existing_pending_resched THEN
    v_custom_txn_id := 'TXN-' || nextval('public.seq_txn_custom_id')::text;
    INSERT INTO public.payments_and_refunds (
      custom_id, appointment_id, patient_id, doctor_id, event_type,
      amount, doctor_share, platform_fee, payment_method, status
    ) VALUES (
      v_custom_txn_id, p_appointment_id, v_apt.patient_id, v_apt.doctor_id,
      'RESCHEDULING_FEE', v_rescheduling_fee, 150, 150, 'bKash', 'PENDING'
    );
  END IF;

  SELECT d.*, pr.full_name, COALESCE(pr.full_name_bn, pr.full_name) AS full_name_bn, d.user_id AS doctor_user_id
  INTO v_doctor
  FROM public.doctors d
  JOIN public.profiles pr ON pr.id = d.user_id
  WHERE d.id = v_apt.doctor_id;

  INSERT INTO public.notifications (
    recipient_role, recipient_id, title, title_bn, message, message_bn, category, link
  ) VALUES
  (
    'patient', v_apt.patient_user_id,
    'Reschedule Held (৳300 bKash Payment Required)',
    'রিস্কেডিউল সংরক্ষিত (৳৩০০ বিকাশ পেমেন্ট আবশ্যক)',
    'Your appointment with ' || v_doctor.full_name || ' shifted to ' || p_new_date || ' at ' || to_char(p_new_start_time, 'HH12:MI AM') || '. Complete the ৳300 bKash fee within 30 minutes.',
    v_doctor.full_name_bn || '-এর সাথে অ্যাপয়েন্টমেন্ট ' || p_new_date || ' তারিখ ' || to_char(p_new_start_time, 'HH12:MI AM') || '-এ সরানো হয়েছে। ৩০ মিনিটের মধ্যে ৳৩০০ বিকাশে পরিশোধ করুন।',
    'reschedule', '/patient/appointments'
  ),
  (
    'doctor', v_doctor.doctor_user_id,
    'Appointment Rescheduled by Patient', 'রোগী কর্তৃক অ্যাপয়েন্টমেন্ট পুনর্নির্ধারিত',
    'Appointment ' || COALESCE(v_apt.custom_id, v_apt.id::text) || ' shifted to ' || p_new_date || ' at ' || to_char(p_new_start_time, 'HH12:MI AM') || '.',
    'অ্যাপয়েন্টমেন্ট ' || COALESCE(v_apt.custom_id, v_apt.id::text) || ' পুনর্নির্ধারণ করা হয়েছে: ' || p_new_date || ', ' || to_char(p_new_start_time, 'HH12:MI AM') || '।',
    'reschedule', '/doctor/appointments'
  );

  RETURN jsonb_build_object(
    'success', true,
    'rescheduled_fee', v_rescheduling_fee,
    'payment_expires_at', v_expires_at
  );
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 6. Update confirm_appointment_payment to clear 30-min hold on full settlement
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_appointment_payment(
  p_appointment_id uuid,
  p_payment_reference text,
  p_payment_method text DEFAULT 'bKash'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_apt record;
  v_patient_user_id uuid;
  v_updated_txn_count integer := 0;
  v_settled_resched_total integer := 0;
  v_settled_resched_count integer := 0;
  v_total_settled integer := 0;
  v_custom_txn_id text;
  v_clean_ref text := NULLIF(trim(COALESCE(p_payment_reference, '')), '');
  v_method text := CASE
    WHEN p_payment_method IN ('bKash', 'Nagad', 'Visa/Mastercard', 'Bank Transfer', 'Demo Credit', 'Escrow Refund')
      THEN p_payment_method
    ELSE 'bKash'
  END;
BEGIN
  IF p_appointment_id IS NULL THEN
    RAISE EXCEPTION 'Appointment ID is required.';
  END IF;

  IF v_clean_ref IS NULL THEN
    RAISE EXCEPTION 'A verified payment transaction reference (trxID) is required.';
  END IF;

  SELECT a.*, p.user_id AS patient_user_id
  INTO v_apt
  FROM public.appointments a
  JOIN public.patients p ON p.id = a.patient_id
  WHERE a.id = p_appointment_id
  FOR UPDATE;

  IF v_apt.id IS NULL THEN
    RAISE EXCEPTION 'Appointment not found.';
  END IF;

  SELECT COALESCE(SUM(amount), 0), COUNT(*)
  INTO v_settled_resched_total, v_settled_resched_count
  FROM public.payments_and_refunds
  WHERE appointment_id = p_appointment_id
    AND event_type = 'RESCHEDULING_FEE'
    AND status = 'PENDING';

  IF v_apt.payment_status = 'PAID' AND v_settled_resched_count = 0 THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_paid', true,
      'appointment_id', v_apt.id,
      'custom_id', v_apt.custom_id,
      'payment_status', 'PAID',
      'transaction_reference', v_clean_ref
    );
  END IF;

  IF v_settled_resched_count > 0 THEN
    UPDATE public.payments_and_refunds
    SET status = 'PAID',
        payment_method = v_method,
        transaction_reference = v_clean_ref
    WHERE appointment_id = p_appointment_id
      AND event_type = 'RESCHEDULING_FEE'
      AND status = 'PENDING';

    UPDATE public.appointments
    SET payment_expires_at = CASE WHEN payment_status = 'PAID' THEN NULL ELSE payment_expires_at END,
        pending_reschedule_prev_date = NULL,
        pending_reschedule_prev_time = NULL,
        pending_reschedule_prev_end_time = NULL,
        pending_reschedule_prev_status = NULL,
        updated_at = now()
    WHERE id = p_appointment_id;
  END IF;

  IF v_apt.payment_status <> 'PAID' THEN
    UPDATE public.appointments
    SET payment_status = 'PAID',
        payment_expires_at = NULL,
        pending_reschedule_prev_date = NULL,
        pending_reschedule_prev_time = NULL,
        pending_reschedule_prev_end_time = NULL,
        pending_reschedule_prev_status = NULL,
        updated_at = now()
    WHERE id = p_appointment_id;

    UPDATE public.payments_and_refunds
    SET status = 'PAID',
        payment_method = v_method,
        transaction_reference = v_clean_ref
    WHERE appointment_id = p_appointment_id
      AND event_type = 'INITIAL_BOOKING';

    GET DIAGNOSTICS v_updated_txn_count = ROW_COUNT;

    IF v_updated_txn_count = 0 THEN
      CREATE SEQUENCE IF NOT EXISTS public.seq_txn_custom_id START WITH 1001;
      v_custom_txn_id := 'TXN-' || nextval('public.seq_txn_custom_id')::text;

      INSERT INTO public.payments_and_refunds (
        custom_id, appointment_id, patient_id, doctor_id, event_type,
        amount, doctor_share, platform_fee, payment_method, transaction_reference, status
      ) VALUES (
        v_custom_txn_id, v_apt.id, v_apt.patient_id, v_apt.doctor_id, 'INITIAL_BOOKING',
        v_apt.consultation_fee, v_apt.doctor_share, v_apt.platform_fee,
        v_method, v_clean_ref, 'PAID'
      );
    END IF;

    v_total_settled := v_apt.consultation_fee + v_settled_resched_total;
  ELSE
    v_total_settled := v_settled_resched_total;
  END IF;

  v_patient_user_id := v_apt.patient_user_id;

  IF v_patient_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      recipient_role, recipient_id, title, title_bn, message, message_bn, category, link
    ) VALUES (
      'patient',
      v_patient_user_id,
      'Payment Confirmed via ' || v_method,
      v_method || ' পেমেন্ট সফল হয়েছে',
      'Your payment of ৳' || v_total_settled || ' for ' || v_apt.custom_id || ' was verified (TrxID: ' || v_clean_ref || ').',
      v_apt.custom_id || '-এর জন্য ৳' || v_total_settled || ' পেমেন্ট যাচাই হয়েছে (TrxID: ' || v_clean_ref || ')।',
      'appointment',
      '/patient/appointments'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'already_paid', false,
    'appointment_id', v_apt.id,
    'custom_id', v_apt.custom_id,
    'payment_status', 'PAID',
    'total_settled', v_total_settled,
    'rescheduling_fee_settled', v_settled_resched_total,
    'transaction_reference', v_clean_ref
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.confirm_appointment_payment(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_appointment_payment(uuid, text, text) TO service_role;
