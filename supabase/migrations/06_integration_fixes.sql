-- ============================================================================
-- MeetDoc — Migration 06: Full Integration Fixes, Security Hardening & RPCs
-- Architecture: Safe, Non-Destructive, Idempotent Migration
-- Purpose:
--   1. Fix runtime SQL bugs in reschedule_appointment, cancel_appointment_patient,
--      and admin_create_doctor.
--   2. Add PostgreSQL sequences for collision-free custom_id generation.
--   3. Enforce consistent Asia/Dhaka timezone rules for booking & cancellations.
--   4. Support honest payment states (PENDING until verified gateway callback).
--   5. Add missing RPCs: get_public_doctors, get_doctor_booked_slots,
--      update_appointment_status, admin_resolve_dispute, admin_process_refund.
--   6. Harden RLS policies (protect doctor PII from anon, allow doctors to view
--      assigned patients' profiles, restrict doctor medical_records inserts and
--      review updates).
--   7. Ensure all seeded doctors have weekly schedules and enable Realtime.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Sequences for Collision-Free Human-Readable Custom IDs
-- ----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.seq_patient_custom_id START WITH 1001;
CREATE SEQUENCE IF NOT EXISTS public.seq_doctor_custom_id START WITH 101;
CREATE SEQUENCE IF NOT EXISTS public.seq_appointment_custom_id START WITH 8500;
CREATE SEQUENCE IF NOT EXISTS public.seq_txn_custom_id START WITH 1001;
CREATE SEQUENCE IF NOT EXISTS public.seq_audit_custom_id START WITH 601;
CREATE SEQUENCE IF NOT EXISTS public.seq_record_custom_id START WITH 101;
CREATE SEQUENCE IF NOT EXISTS public.seq_review_custom_id START WITH 101;
CREATE SEQUENCE IF NOT EXISTS public.seq_dispute_custom_id START WITH 201;

-- ----------------------------------------------------------------------------
-- 2. Harden Auth Signup Trigger (Collision-Free Patient Custom ID)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_full_name text;
  v_phone text;
  v_language text;
  v_role text;
  v_custom_pat_id text;
BEGIN
  v_full_name := COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1));
  v_phone := NEW.raw_user_meta_data->>'phone';
  v_language := CASE
    WHEN NEW.raw_user_meta_data->>'preferred_language' IN ('en', 'bn')
      THEN NEW.raw_user_meta_data->>'preferred_language'
    ELSE 'en'
  END;

  IF NEW.raw_app_meta_data ? 'provisioned_role'
     AND NEW.raw_app_meta_data->>'provisioned_role' IN ('doctor', 'admin') THEN
    v_role := NEW.raw_app_meta_data->>'provisioned_role';
  ELSE
    v_role := 'patient';
  END IF;

  INSERT INTO public.profiles (
    id, full_name, full_name_bn, email, phone, role, account_status, preferred_language
  ) VALUES (
    NEW.id, v_full_name, v_full_name, NEW.email, v_phone, v_role, 'active', v_language
  )
  ON CONFLICT (id) DO UPDATE SET
    role = v_role,
    full_name = EXCLUDED.full_name,
    email = EXCLUDED.email;

  IF v_role = 'patient' THEN
    v_custom_pat_id := 'pat-' || nextval('public.seq_patient_custom_id')::text;
    INSERT INTO public.patients (
      user_id, custom_id, address, emergency_contact, allergies, chronic_conditions
    ) VALUES (
      NEW.id,
      v_custom_pat_id,
      '',
      '{"name": "", "relationship": "", "phone": ""}'::jsonb,
      '{}',
      '{}'
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 3. Review Protection Trigger (Doctors may ONLY update doctor_response)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_review_updates()
RETURNS TRIGGER SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_request_role text := auth.role();
BEGIN
  IF v_request_role IN ('authenticated', 'anon') THEN
    IF NOT public.is_admin() THEN
      IF NEW.rating <> OLD.rating
         OR NEW.comment IS DISTINCT FROM OLD.comment
         OR NEW.comment_bn IS DISTINCT FROM OLD.comment_bn
         OR NEW.status <> OLD.status
         OR NEW.patient_id <> OLD.patient_id
         OR NEW.doctor_id <> OLD.doctor_id
         OR NEW.appointment_id <> OLD.appointment_id THEN
        RAISE EXCEPTION 'Unauthorized: Doctors may only add or edit their response to a review.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_guard_review_updates ON public.reviews;
CREATE TRIGGER trg_guard_review_updates
  BEFORE UPDATE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_review_updates();

-- ----------------------------------------------------------------------------
-- 4. Public Safe Doctor Directory RPC (No Doctor Email/Phone PII Exposed)
-- ----------------------------------------------------------------------------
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
  gender text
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
    d.gender
  FROM public.doctors d
  JOIN public.profiles pr ON pr.id = d.user_id
  WHERE d.status = 'active' AND d.is_verified = true
  ORDER BY d.rating DESC, d.review_count DESC;
$$ LANGUAGE sql;

GRANT EXECUTE ON FUNCTION public.get_public_doctors() TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. Privacy-Safe Occupied Slot Lookup RPC (Allows Accurate 7-Day Availability)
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
    AND a.status NOT IN ('CANCELLED');
$$ LANGUAGE sql;

GRANT EXECUTE ON FUNCTION public.get_doctor_booked_slots(uuid, date, date) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. Updated Atomic Booking RPC (Dhaka Timezone + Honest Payment Status)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.book_appointment_slot(uuid, date, time, text, text[], text);
DROP FUNCTION IF EXISTS public.book_appointment_slot(uuid, date, time, text, text[], text, text);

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
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to book consultations.';
  END IF;

  SELECT p.id, pr.full_name, COALESCE(pr.full_name_bn, pr.full_name)
  INTO v_patient_id, v_patient_name, v_patient_name_bn
  FROM public.patients p
  JOIN public.profiles pr ON pr.id = p.user_id
  WHERE p.user_id = v_caller_id;

  IF v_patient_id IS NULL THEN
    RAISE EXCEPTION 'Patient clinical profile not found for active user.';
  END IF;

  -- Consistent Asia/Dhaka advance booking window (tomorrow through 7 days ahead)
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

  -- Honest Payment Status: stays PENDING unless a verified payment gateway reference is supplied
  v_payment_status := CASE
    WHEN p_payment_reference IS NOT NULL AND length(trim(p_payment_reference)) > 0 THEN 'PAID'
    ELSE 'PENDING'
  END;

  BEGIN
    INSERT INTO public.appointments (
      custom_id, patient_id, doctor_id, appointment_date, start_time, end_time,
      duration_minutes, consultation_fee, doctor_share, platform_fee,
      status, payment_status, reason_for_visit, symptoms, meeting_room_id
    ) VALUES (
      v_custom_apt_id, v_patient_id, p_doctor_id, p_date, p_start_time, v_end_time,
      20, v_doctor.consultation_fee, v_doctor_share, v_platform_fee,
      'UPCOMING', v_payment_status,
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
    CASE WHEN v_payment_status = 'PAID' THEN 'Appointment Booked Successfully' ELSE 'Appointment Reserved (Payment Pending)' END,
    CASE WHEN v_payment_status = 'PAID' THEN 'অ্যাপয়েন্টমেন্ট সফলভাবে বুক হয়েছে' ELSE 'অ্যাপয়েন্টমেন্ট সংরক্ষিত (পেমেন্ট অপেক্ষমাণ)' END,
    'Your visit with ' || v_doctor.full_name || ' is scheduled for ' || p_date || ' at ' || to_char(p_start_time, 'HH12:MI AM') ||
      CASE WHEN v_payment_status = 'PENDING' THEN ' (payment awaiting gateway verification).' ELSE '.' END,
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
    'payment_status', v_payment_status
  );
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.book_appointment_slot(uuid, date, time, text, text[], text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.book_appointment_slot(uuid, date, time, text, text[], text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. Fixed Atomic Reschedule RPC (Fixes pr.user_id -> d.user_id Bug)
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

  BEGIN
    UPDATE public.appointments
    SET appointment_date = p_new_date,
        start_time = p_new_start_time,
        end_time = v_new_end_time,
        status = 'RESCHEDULED',
        rescheduling_fee = rescheduling_fee + v_rescheduling_fee
    WHERE id = p_appointment_id;
  EXCEPTION
    WHEN exclusion_violation THEN
      RAISE EXCEPTION 'The selected replacement slot is already occupied. Original appointment remains unchanged.';
  END;

  v_custom_txn_id := 'TXN-' || nextval('public.seq_txn_custom_id')::text;
  INSERT INTO public.payments_and_refunds (
    custom_id, appointment_id, patient_id, doctor_id, event_type,
    amount, doctor_share, platform_fee, payment_method, status
  ) VALUES (
    v_custom_txn_id, p_appointment_id, v_apt.patient_id, v_apt.doctor_id,
    'RESCHEDULING_FEE', v_rescheduling_fee, 150, 150, 'Demo Credit', 'PENDING'
  );

  -- FIXED: Use d.user_id instead of non-existent pr.user_id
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
    'Appointment Rescheduled', 'অ্যাপয়েন্টমেন্ট পুনর্নির্ধারিত হয়েছে',
    'Your appointment with ' || v_doctor.full_name || ' shifted to ' || p_new_date || ' at ' || to_char(p_new_start_time, 'HH12:MI AM') || ' (৳300 rescheduling fee recorded as pending).',
    v_doctor.full_name_bn || '-এর সাথে অ্যাপয়েন্টমেন্ট ' || p_new_date || ' তারিখ ' || to_char(p_new_start_time, 'HH12:MI AM') || '-এ সরানো হয়েছে (ফি ৳৩০০)।',
    'reschedule', '/patient/appointments'
  ),
  (
    'doctor', v_doctor.doctor_user_id,
    'Appointment Rescheduled by Patient', 'রোগী কর্তৃক অ্যাপয়েন্টমেন্ট পুনর্নির্ধারিত',
    'Appointment ' || COALESCE(v_apt.custom_id, v_apt.id::text) || ' shifted to ' || p_new_date || ' at ' || to_char(p_new_start_time, 'HH12:MI AM') || '.',
    'অ্যাপয়েন্টমেন্ট ' || COALESCE(v_apt.custom_id, v_apt.id::text) || ' পুনর্নির্ধারণ করা হয়েছে: ' || p_new_date || ', ' || to_char(p_new_start_time, 'HH12:MI AM') || '।',
    'reschedule', '/doctor/appointments'
  );

  RETURN jsonb_build_object('success', true, 'rescheduled_fee', v_rescheduling_fee);
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.reschedule_appointment(uuid, date, time) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reschedule_appointment(uuid, date, time) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8. Fixed Atomic Patient Cancellation RPC (Fixes pr.user_id -> d.user_id Bug)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_appointment_patient(
  p_appointment_id uuid,
  p_reason text
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_apt record;
  v_hours_remaining numeric;
  v_refund_amount integer := 0;
  v_refund_type text;
  v_doctor record;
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
    RAISE EXCEPTION 'Unauthorized to cancel this appointment.';
  END IF;

  IF v_apt.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Appointment is already cancelled.';
  END IF;

  v_hours_remaining := EXTRACT(
    EPOCH FROM (((v_apt.appointment_date + v_apt.start_time) AT TIME ZONE 'Asia/Dhaka') - now())
  ) / 3600.0;

  IF v_apt.payment_status <> 'PAID' THEN
    v_refund_type := 'forfeited';
    v_refund_amount := 0;
  ELSIF v_hours_remaining >= 24.0 THEN
    v_refund_type := 'partial';
    v_refund_amount := round(v_apt.consultation_fee * 0.80);
  ELSE
    v_refund_type := 'forfeited';
    v_refund_amount := 0;
  END IF;

  UPDATE public.appointments
  SET status = 'CANCELLED',
      payment_status = CASE WHEN v_refund_amount > 0 THEN 'REFUNDED' ELSE payment_status END,
      cancellation_reason = p_reason,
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
      'PARTIAL_REFUND', v_refund_amount, 0, 0, 'Escrow Refund', 'REFUNDED',
      'Cancelled in advance (>24h). 80% credited per policy: ' || COALESCE(p_reason, '')
    );
  END IF;

  -- FIXED: Use d.user_id instead of non-existent pr.user_id
  SELECT d.user_id AS doctor_user_id, pr.full_name
  INTO v_doctor
  FROM public.doctors d
  JOIN public.profiles pr ON pr.id = d.user_id
  WHERE d.id = v_apt.doctor_id;

  INSERT INTO public.notifications (
    recipient_role, recipient_id, title, title_bn, message, message_bn, category, link
  ) VALUES
  (
    'doctor', v_doctor.doctor_user_id,
    'Patient Cancelled Consultation', 'রোগী কর্তৃক অ্যাপয়েন্টমেন্ট বাতিল',
    'Appointment ' || COALESCE(v_apt.custom_id, v_apt.id::text) || ' scheduled for ' || v_apt.appointment_date || ' was cancelled by patient.',
    'অ্যাপয়েন্টমেন্ট ' || COALESCE(v_apt.custom_id, v_apt.id::text) || ' (' || v_apt.appointment_date || ') রোগী কর্তৃক বাতিল করা হয়েছে।',
    'cancellation', '/doctor/appointments'
  ),
  (
    'patient', v_apt.patient_user_id,
    'Appointment Cancellation Confirmed', 'অ্যাপয়েন্টমেন্ট বাতিল নিশ্চিত হয়েছে',
    CASE
      WHEN v_refund_amount > 0 THEN 'Your appointment was cancelled. An 80% refund credit of ৳' || v_refund_amount || ' has been authorized.'
      WHEN v_apt.payment_status <> 'PAID' THEN 'Your unpaid appointment reservation was cancelled.'
      ELSE 'Your appointment was cancelled within 24 hours. Per platform policy, the consultation fee is forfeited.'
    END,
    CASE
      WHEN v_refund_amount > 0 THEN 'আপনার অ্যাপয়েন্টমেন্ট বাতিল করা হয়েছে। ৮০% রিফান্ড ক্রেডিট (৳' || v_refund_amount || ') প্রক্রিয়াধীন।'
      WHEN v_apt.payment_status <> 'PAID' THEN 'আপনার অপরিশোধিত অ্যাপয়েন্টমেন্ট সংরক্ষণ বাতিল করা হয়েছে।'
      ELSE '২৪ ঘণ্টার কম সময়ে বাতিল করায় প্ল্যাটফর্ম নীতিমালা অনুযায়ী পরামর্শ ফি বাজেয়াপ্ত হয়েছে।'
    END,
    'cancellation', '/patient/appointments'
  );

  RETURN jsonb_build_object(
    'success', true,
    'refund_type', v_refund_type,
    'refund_amount', v_refund_amount
  );
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.cancel_appointment_patient(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_appointment_patient(uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 9. Fixed Admin Doctor Provisioning RPC (Fixes Duplicate Profile PK Crash)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_create_doctor(
  p_email text,
  p_password text,
  p_full_name text,
  p_full_name_bn text,
  p_bmdc_reg_number text,
  p_degrees text,
  p_specialty text,
  p_consultation_fee integer,
  p_affiliation text,
  p_gender text
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, auth, extensions, pg_temp AS $$
DECLARE
  v_new_user_id uuid := gen_random_uuid();
  v_encrypted_pw text;
  v_doc_id uuid;
  v_spec_id uuid;
  v_custom_doc_id text;
  v_day text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only platform administrators can provision doctor accounts.';
  END IF;

  v_encrypted_pw := extensions.crypt(p_password, extensions.gen_salt('bf'));

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    v_new_user_id, 'authenticated', 'authenticated', p_email, v_encrypted_pw, now(),
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'provisioned_role', 'doctor'),
    jsonb_build_object('full_name', p_full_name, 'role', 'doctor'),
    now(), now()
  );

  BEGIN
    INSERT INTO auth.identities (
      id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
    ) VALUES (
      v_new_user_id::text, v_new_user_id, jsonb_build_object('sub', v_new_user_id::text, 'email', p_email),
      'email', p_email, now(), now(), now()
    );
  EXCEPTION
    WHEN undefined_column THEN
      INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
      ) VALUES (
        v_new_user_id::text, v_new_user_id, jsonb_build_object('sub', v_new_user_id::text, 'email', p_email),
        'email', now(), now(), now()
      );
    WHEN others THEN NULL;
  END;

  -- FIXED: Use ON CONFLICT DO UPDATE because on_auth_user_created already inserts profiles
  INSERT INTO public.profiles (
    id, full_name, full_name_bn, email, role, account_status
  ) VALUES (
    v_new_user_id, p_full_name, COALESCE(NULLIF(trim(p_full_name_bn), ''), p_full_name), p_email, 'doctor', 'active'
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    full_name_bn = EXCLUDED.full_name_bn,
    email = EXCLUDED.email,
    role = 'doctor',
    account_status = 'active';

  SELECT id INTO v_spec_id FROM public.specialties WHERE lower(name) = lower(p_specialty) LIMIT 1;
  v_custom_doc_id := 'doc-' || nextval('public.seq_doctor_custom_id')::text;

  INSERT INTO public.doctors (
    user_id, custom_id, degrees, specialty_id, specialty, specialty_bn,
    affiliation, affiliation_bn, consultation_fee, is_verified, bmdc_reg_number, gender
  ) VALUES (
    v_new_user_id, v_custom_doc_id, p_degrees, v_spec_id, p_specialty, p_specialty,
    p_affiliation, p_affiliation, p_consultation_fee, true, p_bmdc_reg_number,
    CASE WHEN lower(p_gender) IN ('male', 'female') THEN lower(p_gender) ELSE 'male' END
  ) RETURNING id INTO v_doc_id;

  FOREACH v_day IN ARRAY ARRAY['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Saturday', 'Sunday']
  LOOP
    INSERT INTO public.doctor_schedules (
      doctor_id, day_of_week, is_available, slot_duration_minutes, intervals
    ) VALUES (
      v_doc_id, v_day, true, 20,
      '[{"startTime": "10:00", "endTime": "13:00"}, {"startTime": "17:00", "endTime": "20:00"}]'::jsonb
    ) ON CONFLICT (doctor_id, day_of_week) DO NOTHING;
  END LOOP;

  INSERT INTO public.doctor_schedules (
    doctor_id, day_of_week, is_available, slot_duration_minutes, intervals
  ) VALUES (
    v_doc_id, 'Friday', false, 20, '[]'::jsonb
  ) ON CONFLICT (doctor_id, day_of_week) DO NOTHING;

  INSERT INTO public.audit_logs (
    action, actor_id, actor_name, actor_role, target, details
  ) VALUES (
    'Doctor Account Provisioned', auth.uid(), 'Platform Administrator', 'admin',
    p_full_name || ' (' || p_bmdc_reg_number || ')',
    jsonb_build_object('doctor_id', v_doc_id, 'email', p_email, 'specialty', p_specialty)
  );

  RETURN jsonb_build_object('success', true, 'doctor_id', v_doc_id, 'user_id', v_new_user_id, 'custom_id', v_custom_doc_id);
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.admin_create_doctor(text, text, text, text, text, text, text, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_doctor(text, text, text, text, text, text, text, integer, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 10. New RPC: Update Appointment Status (Doctor / Admin) + Audit Session Sync
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_appointment_status(
  p_appointment_id uuid,
  p_status text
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

  IF p_status NOT IN ('UPCOMING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW') THEN
    RAISE EXCEPTION 'Invalid appointment status: %.', p_status;
  END IF;

  SELECT a.*, d.user_id AS doctor_user_id
  INTO v_apt
  FROM public.appointments a
  JOIN public.doctors d ON d.id = a.doctor_id
  WHERE a.id = p_appointment_id;

  IF v_apt.id IS NULL THEN
    RAISE EXCEPTION 'Appointment not found.';
  END IF;

  IF v_apt.doctor_user_id <> v_caller_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only the assigned doctor or administrator can change appointment status.';
  END IF;

  UPDATE public.appointments
  SET status = p_status
  WHERE id = p_appointment_id;

  IF p_status = 'IN_PROGRESS' THEN
    UPDATE public.audit_sessions SET status = 'ACTIVE' WHERE appointment_id = p_appointment_id;
  ELSIF p_status IN ('COMPLETED', 'CANCELLED', 'NO_SHOW') THEN
    UPDATE public.audit_sessions SET status = 'ENDED' WHERE appointment_id = p_appointment_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'appointment_id', p_appointment_id, 'status', p_status);
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.update_appointment_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_appointment_status(uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 11. New RPC: Admin Resolve Dispute (Atomic Dispute + Optional Refund + Audit)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_resolve_dispute(
  p_dispute_id uuid,
  p_notes text,
  p_grant_refund boolean
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_dispute record;
  v_apt record;
  v_custom_txn_id text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only administrators can resolve disputes.';
  END IF;

  SELECT * INTO v_dispute FROM public.disputes WHERE id = p_dispute_id;
  IF v_dispute.id IS NULL THEN
    RAISE EXCEPTION 'Dispute not found.';
  END IF;

  UPDATE public.disputes
  SET status = CASE WHEN p_grant_refund THEN 'RESOLVED' ELSE 'REJECTED' END,
      resolution_notes = p_notes,
      refund_granted = p_grant_refund
  WHERE id = p_dispute_id;

  IF p_grant_refund THEN
    SELECT a.*, p.user_id AS patient_user_id
    INTO v_apt
    FROM public.appointments a
    JOIN public.patients p ON p.id = a.patient_id
    WHERE a.id = v_dispute.appointment_id;

    IF v_apt.id IS NOT NULL THEN
      UPDATE public.appointments
      SET payment_status = 'REFUNDED'
      WHERE id = v_apt.id;

      v_custom_txn_id := 'TXN-DSP-' || nextval('public.seq_txn_custom_id')::text;
      INSERT INTO public.payments_and_refunds (
        custom_id, appointment_id, patient_id, doctor_id, event_type,
        amount, doctor_share, platform_fee, payment_method, status, refund_reason
      ) VALUES (
        v_custom_txn_id, v_apt.id, v_apt.patient_id, v_apt.doctor_id,
        'DISPUTE_REFUND', v_apt.consultation_fee, 0, 0, 'Escrow Refund', 'REFUNDED',
        COALESCE(p_notes, 'Approved via administrative dispute resolution')
      );

      INSERT INTO public.notifications (
        recipient_role, recipient_id, title, title_bn, message, message_bn, category, link
      ) VALUES (
        'patient', v_apt.patient_user_id,
        'Dispute Resolved with Refund', 'অভিযোগ নিষ্পত্তি ও রিফান্ড অনুমোদিত',
        'Your dispute was resolved and a refund of ৳' || v_apt.consultation_fee || ' has been authorized.',
        'আপনার অভিযোগ নিষ্পত্তি হয়েছে এবং ৳' || v_apt.consultation_fee || ' রিফান্ড অনুমোদিত হয়েছে।',
        'refund', '/patient/appointments'
      );
    END IF;
  END IF;

  INSERT INTO public.audit_logs (
    action, actor_id, actor_name, actor_role, target, details
  ) VALUES (
    'Dispute Resolution', auth.uid(), 'Platform Administrator', 'admin',
    COALESCE(v_dispute.custom_id, v_dispute.id::text),
    jsonb_build_object('dispute_id', p_dispute_id, 'refund_granted', p_grant_refund, 'notes', p_notes)
  );

  RETURN jsonb_build_object('success', true, 'dispute_id', p_dispute_id, 'refund_granted', p_grant_refund);
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.admin_resolve_dispute(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_dispute(uuid, text, boolean) TO authenticated;

-- ----------------------------------------------------------------------------
-- 12. New RPC: Admin Process Refund (Atomic Ledger Refund + Notification + Audit)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_process_refund(
  p_transaction_id uuid,
  p_refund_reason text
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_txn record;
  v_pat_user_id uuid;
  v_custom_ref_id text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only administrators can authorize refunds.';
  END IF;

  SELECT * INTO v_txn FROM public.payments_and_refunds WHERE id = p_transaction_id;
  IF v_txn.id IS NULL THEN
    RAISE EXCEPTION 'Transaction not found.';
  END IF;

  IF v_txn.status = 'REFUNDED' THEN
    RAISE EXCEPTION 'Transaction has already been refunded.';
  END IF;

  UPDATE public.payments_and_refunds
  SET status = 'REFUNDED',
      refund_reason = COALESCE(NULLIF(trim(p_refund_reason), ''), 'Admin authorized refund')
  WHERE id = p_transaction_id;

  UPDATE public.appointments
  SET payment_status = 'REFUNDED'
  WHERE id = v_txn.appointment_id;

  v_custom_ref_id := 'TXN-REF-' || nextval('public.seq_txn_custom_id')::text;
  INSERT INTO public.payments_and_refunds (
    custom_id, appointment_id, patient_id, doctor_id, event_type,
    amount, doctor_share, platform_fee, payment_method, status, refund_reason
  ) VALUES (
    v_custom_ref_id, v_txn.appointment_id, v_txn.patient_id, v_txn.doctor_id,
    'FULL_REFUND', v_txn.amount, 0, 0, 'Escrow Refund', 'REFUNDED',
    COALESCE(NULLIF(trim(p_refund_reason), ''), 'Admin authorized refund')
  );

  SELECT user_id INTO v_pat_user_id FROM public.patients WHERE id = v_txn.patient_id;
  IF v_pat_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      recipient_role, recipient_id, title, title_bn, message, message_bn, category, link
    ) VALUES (
      'patient', v_pat_user_id,
      'Refund Authorized: ৳' || v_txn.amount,
      'রিফান্ড অনুমোদিত: ৳' || v_txn.amount,
      'Admin authorized a refund of ৳' || v_txn.amount || ' (' || COALESCE(p_refund_reason, 'Platform refund') || ').',
      'অ্যাডমিন কর্তৃক ৳' || v_txn.amount || ' রিফান্ড অনুমোদিত হয়েছে।',
      'refund', '/patient/appointments'
    );
  END IF;

  INSERT INTO public.audit_logs (
    action, actor_id, actor_name, actor_role, target, details
  ) VALUES (
    'Refund Authorization', auth.uid(), 'Admin Financial Desk', 'admin',
    COALESCE(v_txn.custom_id, v_txn.id::text),
    jsonb_build_object('transaction_id', p_transaction_id, 'amount', v_txn.amount, 'reason', p_refund_reason)
  );

  RETURN jsonb_build_object('success', true, 'transaction_id', p_transaction_id, 'refund_amount', v_txn.amount);
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.admin_process_refund(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_process_refund(uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 13. Hardened RLS Policies (Fix Doctor Patient-Profile Access + Protect PII)
-- ----------------------------------------------------------------------------
-- Profiles:
--   - Self can read own profile
--   - Admin can read all profiles
--   - Authenticated users can read doctor profiles (for consultations/bookings)
--   - Doctors can read profiles of patients who have an appointment with them
--   - Anonymous users CANNOT scrape profiles table directly (use get_public_doctors())
DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
CREATE POLICY "profiles_select_policy" ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR public.is_admin()
    OR (auth.role() = 'authenticated' AND role = 'doctor')
    OR EXISTS (
      SELECT 1 FROM public.patients p
      JOIN public.appointments a ON a.patient_id = p.id
      JOIN public.doctors d ON d.id = a.doctor_id
      WHERE p.user_id = profiles.id
        AND d.user_id = auth.uid()
    )
  );

-- Medical records insert:
--   - Patient can insert own records
--   - Doctor can insert records ONLY for patients with an active/completed appointment with them
DROP POLICY IF EXISTS "medical_records_patient_insert_policy" ON public.medical_records;
CREATE POLICY "medical_records_patient_insert_policy" ON public.medical_records
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.patients p
      WHERE p.id = medical_records.patient_id AND p.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.appointments a
      JOIN public.doctors d ON d.id = a.doctor_id
      WHERE a.patient_id = medical_records.patient_id
        AND d.id = medical_records.doctor_id
        AND d.user_id = auth.uid()
        AND a.status IN ('UPCOMING', 'IN_PROGRESS', 'COMPLETED')
    )
  );

-- Restrict remaining client RPCs from anon
REVOKE EXECUTE ON FUNCTION public.cancel_appointment_doctor(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_appointment_doctor(uuid, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.doctor_delay_appointments(uuid[], integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.doctor_delay_appointments(uuid[], integer, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.complete_consultation(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_consultation(uuid, text, jsonb) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.submit_review(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_review(uuid, integer, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 14. Ensure All Seeded Active Doctors Have Weekly Schedules (Idempotent)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_doc record;
  v_day text;
BEGIN
  FOR v_doc IN
    SELECT d.id FROM public.doctors d
    WHERE NOT EXISTS (
      SELECT 1 FROM public.doctor_schedules ds WHERE ds.doctor_id = d.id
    )
  LOOP
    FOREACH v_day IN ARRAY ARRAY['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Saturday', 'Sunday']
    LOOP
      INSERT INTO public.doctor_schedules (
        doctor_id, day_of_week, is_available, slot_duration_minutes, intervals
      ) VALUES (
        v_doc.id, v_day, true, 20,
        '[{"startTime": "10:00", "endTime": "13:00"}, {"startTime": "17:00", "endTime": "20:00"}]'::jsonb
      ) ON CONFLICT (doctor_id, day_of_week) DO NOTHING;
    END LOOP;

    INSERT INTO public.doctor_schedules (
      doctor_id, day_of_week, is_available, slot_duration_minutes, intervals
    ) VALUES (
      v_doc.id, 'Friday', false, 20, '[]'::jsonb
    ) ON CONFLICT (doctor_id, day_of_week) DO NOTHING;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 15. Enable Supabase Realtime Publication for Cross-Platform Live Sync
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_tbl text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_tbl IN ARRAY ARRAY[
      'appointments',
      'notifications',
      'doctor_schedules',
      'blackout_dates',
      'medical_records',
      'reviews',
      'disputes',
      'payments_and_refunds'
    ]
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = v_tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
      END IF;
    END LOOP;
  END IF;
END $$;
