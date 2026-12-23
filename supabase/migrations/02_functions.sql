-- ============================================================================
-- MeetDoc — Migration 02: Functions, Triggers, & Stored Procedures (RPC)
-- Architecture: Supabase PostgreSQL (Atomic Transactions, SECURITY DEFINER, Search Path Protected)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Helper Security Functions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text STABLE LANGUAGE sql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean STABLE LANGUAGE sql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
  SELECT COALESCE((SELECT role = 'admin' FROM public.profiles WHERE id = auth.uid()), false);
$$;

CREATE OR REPLACE FUNCTION public.is_doctor()
RETURNS boolean STABLE LANGUAGE sql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
  SELECT COALESCE((SELECT role = 'doctor' FROM public.profiles WHERE id = auth.uid()), false);
$$;

CREATE OR REPLACE FUNCTION public.is_patient()
RETURNS boolean STABLE LANGUAGE sql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
  SELECT COALESCE((SELECT role = 'patient' FROM public.profiles WHERE id = auth.uid()), false);
$$;

-- ----------------------------------------------------------------------------
-- 2. Auth Trigger: Strict Non-Escalatable Public User Signup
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
  -- Extract metadata safely
  v_full_name := COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1));
  v_phone := NEW.raw_user_meta_data->>'phone';
  v_language := COALESCE(NEW.raw_user_meta_data->>'preferred_language', 'en');

  -- CRITICAL SECURITY RULE: Public client signups are ALWAYS forced to 'patient'.
  -- Only trusted server/internal provisioning via raw_app_meta_data can set 'doctor' or 'admin'.
  -- (raw_app_meta_data is protected by Supabase Auth and cannot be injected by client signups).
  IF NEW.raw_app_meta_data ? 'provisioned_role' AND NEW.raw_app_meta_data->>'provisioned_role' IN ('doctor', 'admin') THEN
    v_role := NEW.raw_app_meta_data->>'provisioned_role';
  ELSE
    v_role := 'patient';
  END IF;

  INSERT INTO public.profiles (
    id,
    full_name,
    full_name_bn,
    email,
    phone,
    role,
    account_status,
    preferred_language
  ) VALUES (
    NEW.id,
    v_full_name,
    v_full_name,
    NEW.email,
    v_phone,
    v_role,
    'active',
    v_language
  )
  ON CONFLICT (id) DO UPDATE SET
    role = v_role,
    full_name = EXCLUDED.full_name,
    email = EXCLUDED.email;

  -- Create corresponding patient profile record ONLY if role is patient
  IF v_role = 'patient' THEN
    v_custom_pat_id := 'pat-' || floor(100 + random() * 900)::text;
    INSERT INTO public.patients (
      user_id,
      custom_id,
      address,
      blood_group,
      emergency_contact,
      allergies,
      chronic_conditions
    ) VALUES (
      NEW.id,
      v_custom_pat_id,
      '',
      'B+',
      '{"name": "", "relationship": "", "phone": ""}'::jsonb,
      '{}',
      '{}'
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 3. Profile Protection Triggers (Prevent Privilege Escalation via Client Updates)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_profile_updates()
RETURNS TRIGGER SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_request_role text := auth.role();
BEGIN
  -- If invoked from client API context (authenticated or anon)
  IF v_request_role IN ('authenticated', 'anon') THEN
    -- Only platform administrators may modify role, account status, or core email
    IF NOT public.is_admin() THEN
      IF NEW.role <> OLD.role THEN
        RAISE EXCEPTION 'Unauthorized: Role modification is strictly restricted to platform administrators.';
      END IF;
      IF NEW.account_status <> OLD.account_status THEN
        RAISE EXCEPTION 'Unauthorized: Account status changes require administrative authorization.';
      END IF;
      IF NEW.email <> OLD.email THEN
        RAISE EXCEPTION 'Unauthorized: Email address must be updated through authenticated email change workflows.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_guard_profile_updates ON public.profiles;
CREATE TRIGGER trg_guard_profile_updates
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_updates();

CREATE OR REPLACE FUNCTION public.guard_doctor_updates()
RETURNS TRIGGER SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_request_role text := auth.role();
BEGIN
  -- If invoked from client API context (authenticated or anon)
  IF v_request_role IN ('authenticated', 'anon') THEN
    IF NOT public.is_admin() THEN
      IF NEW.is_verified <> OLD.is_verified THEN
        RAISE EXCEPTION 'Unauthorized: Doctor verification status can only be modified by administrators.';
      END IF;
      IF NEW.bmdc_reg_number <> OLD.bmdc_reg_number THEN
        RAISE EXCEPTION 'Unauthorized: BMDC registration number cannot be altered without administrative re-verification.';
      END IF;
      IF NEW.consultation_fee <> OLD.consultation_fee THEN
        RAISE EXCEPTION 'Unauthorized: Consultation fee adjustments must be approved by hospital administration.';
      END IF;
      IF NEW.status <> OLD.status THEN
        RAISE EXCEPTION 'Unauthorized: Doctor practice status can only be updated by administrators.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_guard_doctor_updates ON public.doctors;
CREATE TRIGGER trg_guard_doctor_updates
  BEFORE UPDATE ON public.doctors
  FOR EACH ROW EXECUTE FUNCTION public.guard_doctor_updates();

-- ----------------------------------------------------------------------------
-- 4. RPC: Atomic Appointment Booking (Strict 20-min Slots, 7-day Advance, Concurrency-Safe)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.book_appointment_slot(
  p_doctor_id uuid,
  p_date date,
  p_start_time time,
  p_reason text,
  p_symptoms text[],
  p_payment_method text
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_patient_id uuid;
  v_patient_name text;
  v_patient_name_bn text;
  v_patient_phone text;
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
BEGIN
  -- 1. Verify caller authentication
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to book consultations.';
  END IF;

  SELECT p.id, pr.full_name, pr.full_name_bn, pr.phone
  INTO v_patient_id, v_patient_name, v_patient_name_bn, v_patient_phone
  FROM public.patients p
  JOIN public.profiles pr ON pr.id = p.user_id
  WHERE p.user_id = v_caller_id;

  IF v_patient_id IS NULL THEN
    RAISE EXCEPTION 'Patient clinical profile not found for active user.';
  END IF;

  -- 2. Validate advance booking window (up to 7 days in advance)
  IF p_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Cannot book an appointment in the past.';
  END IF;
  IF p_date > (CURRENT_DATE + interval '7 days')::date THEN
    RAISE EXCEPTION 'Appointments can only be scheduled up to 7 days in advance.';
  END IF;

  -- 3. Verify doctor active & verified status
  SELECT d.*, pr.full_name, pr.full_name_bn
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

  -- 4. Check Blackout Dates
  IF EXISTS (SELECT 1 FROM public.blackout_dates WHERE doctor_id = p_doctor_id AND date = p_date) THEN
    RAISE EXCEPTION 'Doctor has scheduled leave on the selected date.';
  END IF;

  -- 5. Calculate slot end time (Strict 20-minute consultation slot)
  v_end_time := (p_start_time + (v_slot_duration || ' minutes')::interval)::time;

  -- 6. Check Weekly Schedule Intervals
  v_day_name := trim(to_char(p_date, 'Day'));
  SELECT * INTO v_schedule
  FROM public.doctor_schedules
  WHERE doctor_id = p_doctor_id AND day_of_week = v_day_name AND is_available = true;

  IF v_schedule.id IS NULL THEN
    RAISE EXCEPTION 'Doctor does not practice on %s.', v_day_name;
  END IF;

  -- Verify slot falls strictly within one configured availability interval
  FOR v_interval IN SELECT * FROM jsonb_array_elements(v_schedule.intervals)
  LOOP
    IF p_start_time >= (v_interval->>'startTime')::time AND v_end_time <= (v_interval->>'endTime')::time THEN
      v_has_interval := true;
      EXIT;
    END IF;
  END LOOP;

  IF NOT v_has_interval THEN
    RAISE EXCEPTION 'Requested time %s–%s falls outside doctor availability on %s.', p_start_time, v_end_time, v_day_name;
  END IF;

  -- 7. Fee calculations (Standard 75% doctor, 25% platform)
  v_platform_fee := round(v_doctor.consultation_fee * 0.25);
  v_doctor_share := v_doctor.consultation_fee - v_platform_fee;

  -- 8. Generate Identifiers
  v_custom_apt_id := 'APT-' || floor(8400 + random() * 1500)::text;
  v_custom_txn_id := 'TXN-' || floor(1000 + random() * 9000)::text;
  v_meeting_room_id := 'meetdoc-' || lower(v_custom_apt_id);

  -- 9. Insert Appointment (Postgres Exclusion Constraint enforces absolute zero double-bookings)
  BEGIN
    INSERT INTO public.appointments (
      custom_id,
      patient_id,
      doctor_id,
      appointment_date,
      start_time,
      end_time,
      duration_minutes,
      consultation_fee,
      doctor_share,
      platform_fee,
      status,
      payment_status,
      reason_for_visit,
      symptoms,
      meeting_room_id
    ) VALUES (
      v_custom_apt_id,
      v_patient_id,
      p_doctor_id,
      p_date,
      p_start_time,
      v_end_time,
      20,
      v_doctor.consultation_fee,
      v_doctor_share,
      v_platform_fee,
      'UPCOMING',
      'PAID',
      COALESCE(p_reason, 'Telemedicine health consultation'),
      COALESCE(p_symptoms, '{}'),
      v_meeting_room_id
    ) RETURNING id INTO v_new_apt_id;
  EXCEPTION
    WHEN exclusion_violation THEN
      RAISE EXCEPTION 'This appointment slot has already been booked by another patient. Please choose an alternative slot.';
  END;

  -- 10. Record Immutable Payment Ledger Entry
  INSERT INTO public.payments_and_refunds (
    custom_id,
    appointment_id,
    patient_id,
    doctor_id,
    event_type,
    amount,
    doctor_share,
    platform_fee,
    payment_method,
    status
  ) VALUES (
    v_custom_txn_id,
    v_new_apt_id,
    v_patient_id,
    p_doctor_id,
    'INITIAL_BOOKING',
    v_doctor.consultation_fee,
    v_doctor_share,
    v_platform_fee,
    p_payment_method,
    'PAID'
  );

  -- 11. Dispatch Cross-Platform Notifications
  -- Patient Notification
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
    v_caller_id,
    'Appointment Booked Successfully',
    'অ্যাপয়েন্টমেন্ট সফলভাবে বুক হয়েছে',
    'Your visit with ' || v_doctor.full_name || ' is confirmed for ' || p_date || ' at ' || to_char(p_start_time, 'HH12:MI AM') || '.',
    v_doctor.full_name_bn || '-এর সাথে ' || p_date || ' তারিখ ' || to_char(p_start_time, 'HH12:MI AM') || ' সময়ে অ্যাপয়েন্টমেন্ট নিশ্চিত হয়েছে।',
    'appointment',
    '/patient/appointments'
  );

  -- Doctor Notification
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
    'doctor',
    v_doctor.user_id,
    'New Patient Consultation Booked',
    'নতুন রোগী পরামর্শ বুকিং',
    v_patient_name || ' booked a consultation for ' || p_date || ' at ' || to_char(p_start_time, 'HH12:MI AM') || '.',
    v_patient_name_bn || ' ' || p_date || ' তারিখ ' || to_char(p_start_time, 'HH12:MI AM') || ' সময়ের জন্য বুকিং করেছেন।',
    'appointment',
    '/doctor/appointments'
  );

  -- 12. Create Telehealth Audit Session entry
  INSERT INTO public.audit_sessions (
    custom_id,
    appointment_id,
    doctor_name,
    patient_name,
    start_time,
    duration_minutes,
    status,
    verified_status,
    encryption
  ) VALUES (
    'AUD-' || floor(500 + random() * 499)::text,
    v_new_apt_id,
    v_doctor.full_name,
    v_patient_name,
    to_char(p_start_time, 'HH12:MI AM'),
    20,
    'PENDING',
    'VERIFIED',
    'E2EE (Simulated)'
  );

  RETURN jsonb_build_object(
    'success', true,
    'appointment_id', v_new_apt_id,
    'custom_id', v_custom_apt_id,
    'meeting_room_id', v_meeting_room_id
  );
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 5. RPC: Atomic Rescheduling (At least 1 Calendar Day Before, ৳300 Fixed Fee)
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

  SELECT a.*, p.user_id as patient_user_id
  INTO v_apt
  FROM public.appointments a
  JOIN public.patients p ON p.id = a.patient_id
  WHERE a.id = p_appointment_id;

  IF v_apt.id IS NULL THEN
    RAISE EXCEPTION 'Appointment not found.';
  END IF;

  -- Caller must be the patient owner
  IF v_apt.patient_user_id <> v_caller_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized to reschedule this appointment.';
  END IF;

  -- ESTABLISHED RULE: Rescheduling requires at least 1 calendar day of advance notice
  IF v_apt.appointment_date <= CURRENT_DATE THEN
    RAISE EXCEPTION 'Rescheduling is permitted only at least one calendar day prior to the scheduled date.';
  END IF;

  IF p_new_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Cannot reschedule to a past date.';
  END IF;
  IF p_new_date > (CURRENT_DATE + interval '7 days')::date THEN
    RAISE EXCEPTION 'Replacement slot must be within 7 days from today.';
  END IF;

  -- Check Blackout on replacement date
  IF EXISTS (SELECT 1 FROM public.blackout_dates WHERE doctor_id = v_apt.doctor_id AND date = p_new_date) THEN
    RAISE EXCEPTION 'Doctor has scheduled leave on the replacement date.';
  END IF;

  -- Validate doctor availability on new date/time
  v_new_end_time := (p_new_start_time + interval '20 minutes')::time;
  v_day_name := trim(to_char(p_new_date, 'Day'));

  SELECT * INTO v_schedule
  FROM public.doctor_schedules
  WHERE doctor_id = v_apt.doctor_id AND day_of_week = v_day_name AND is_available = true;

  IF v_schedule.id IS NULL THEN
    RAISE EXCEPTION 'Doctor does not practice on %s.', v_day_name;
  END IF;

  FOR v_interval IN SELECT * FROM jsonb_array_elements(v_schedule.intervals)
  LOOP
    IF p_new_start_time >= (v_interval->>'startTime')::time AND v_new_end_time <= (v_interval->>'endTime')::time THEN
      v_has_interval := true;
      EXIT;
    END IF;
  END LOOP;

  IF NOT v_has_interval THEN
    RAISE EXCEPTION 'Replacement slot %s–%s is outside doctor practice intervals.', p_new_start_time, v_new_end_time;
  END IF;

  -- ATOMIC PRESERVATION: Update appointment directly with new slot; constraint handles overlap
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

  -- Record Rescheduling Fee in Financial Ledger
  v_custom_txn_id := 'TXN-' || floor(1000 + random() * 9000)::text;
  INSERT INTO public.payments_and_refunds (
    custom_id,
    appointment_id,
    patient_id,
    doctor_id,
    event_type,
    amount,
    doctor_share,
    platform_fee,
    payment_method,
    status
  ) VALUES (
    v_custom_txn_id,
    p_appointment_id,
    v_apt.patient_id,
    v_apt.doctor_id,
    'RESCHEDULING_FEE',
    v_rescheduling_fee,
    150,
    150,
    'Demo Credit',
    'PAID'
  );

  -- Fetch Doctor details for notification
  SELECT d.*, pr.full_name, COALESCE(pr.full_name_bn, pr.full_name) as full_name_bn, d.user_id as doctor_user_id
  INTO v_doctor
  FROM public.doctors d
  JOIN public.profiles pr ON pr.id = d.user_id
  WHERE d.id = v_apt.doctor_id;

  -- Notify Patient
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
    v_caller_id,
    'Appointment Rescheduled',
    'অ্যাপয়েন্টমেন্ট পুনর্নির্ধারিত হয়েছে',
    'Your appointment with ' || v_doctor.full_name || ' shifted to ' || p_new_date || ' at ' || to_char(p_new_start_time, 'HH12:MI AM') || ' (৳300 fee applied).',
    v_doctor.full_name_bn || '-এর সাথে অ্যাপয়েন্টমেন্ট ' || p_new_date || ' তারিখ ' || to_char(p_new_start_time, 'HH12:MI AM') || '-এ সরানো হয়েছে (ফি ৳৩০০ প্রযোজ্য)।',
    'reschedule',
    '/patient/appointments'
  );

  -- Notify Doctor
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
    'doctor',
    v_doctor.doctor_user_id,
    'Appointment Rescheduled by Patient',
    'রোগী কর্তৃক অ্যাপয়েন্টমেন্ট পুনর্নির্ধারিত',
    'Appointment ' || v_apt.custom_id || ' shifted to ' || p_new_date || ' at ' || to_char(p_new_start_time, 'HH12:MI AM') || '.',
    'অ্যাপয়েন্টমেন্ট ' || v_apt.custom_id || ' পুনর্নির্ধারণ করা হয়েছে: ' || p_new_date || ', ' || to_char(p_new_start_time, 'HH12:MI AM') || '।',
    'reschedule',
    '/doctor/appointments'
  );

  RETURN jsonb_build_object('success', true, 'rescheduled_fee', v_rescheduling_fee);
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 6. RPC: Atomic Patient Cancellation (24h Policy: >=24h 80% Refund, <24h Forfeited)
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

  SELECT a.*, p.user_id as patient_user_id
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

  -- Calculate exact hours until appointment start
  v_hours_remaining := EXTRACT(EPOCH FROM ((v_apt.appointment_date + v_apt.start_time) - now())) / 3600.0;

  -- ESTABLISHED RULE: Cancellation >= 24h qualifies for 80% refund/credit; < 24h forfeits fee
  IF v_hours_remaining >= 24.0 THEN
    v_refund_type := 'partial';
    v_refund_amount := round(v_apt.consultation_fee * 0.80);
  ELSE
    v_refund_type := 'forfeited';
    v_refund_amount := 0;
  END IF;

  -- Update Appointment status
  UPDATE public.appointments
  SET status = 'CANCELLED',
      payment_status = CASE WHEN v_refund_amount > 0 THEN 'REFUNDED' ELSE payment_status END,
      cancellation_reason = p_reason,
      cancelled_by_role = 'patient',
      cancelled_at = now()
  WHERE id = p_appointment_id;

  -- Record Partial Refund if applicable
  IF v_refund_amount > 0 THEN
    v_custom_txn_id := 'TXN-REF-' || floor(1000 + random() * 9000)::text;
    INSERT INTO public.payments_and_refunds (
      custom_id,
      appointment_id,
      patient_id,
      doctor_id,
      event_type,
      amount,
      doctor_share,
      platform_fee,
      payment_method,
      status,
      refund_reason
    ) VALUES (
      v_custom_txn_id,
      p_appointment_id,
      v_apt.patient_id,
      v_apt.doctor_id,
      'PARTIAL_REFUND',
      v_refund_amount,
      0,
      0,
      'Escrow Refund',
      'REFUNDED',
      'Cancelled in advance (>24h). 80% credited per policy: ' || COALESCE(p_reason, '')
    );
  END IF;

  -- Notify Doctor
  SELECT d.user_id as doctor_user_id, pr.full_name
  INTO v_doctor
  FROM public.doctors d
  JOIN public.profiles pr ON pr.id = d.user_id
  WHERE d.id = v_apt.doctor_id;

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
    'doctor',
    v_doctor.doctor_user_id,
    'Patient Cancelled Consultation',
    'রোগী কর্তৃক অ্যাপয়েন্টমেন্ট বাতিল',
    'Appointment ' || v_apt.custom_id || ' scheduled for ' || v_apt.appointment_date || ' was cancelled by patient.',
    'অ্যাপয়েন্টমেন্ট ' || v_apt.custom_id || ' (' || v_apt.appointment_date || ') রোগী কর্তৃক বাতিল করা হয়েছে।',
    'cancellation',
    '/doctor/appointments'
  );

  -- Notify Patient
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
    v_caller_id,
    'Appointment Cancellation Confirmed',
    'অ্যাপয়েন্টমেন্ট বাতিল নিশ্চিত হয়েছে',
    CASE 
      WHEN v_refund_amount > 0 THEN 'Your appointment was cancelled. An 80% refund credit of ৳' || v_refund_amount || ' has been authorized.'
      ELSE 'Your appointment was cancelled within 24 hours. Per platform policy, the consultation fee is forfeited.'
    END,
    CASE 
      WHEN v_refund_amount > 0 THEN 'আপনার অ্যাপয়েন্টমেন্ট বাতিল করা হয়েছে। ৮০% রিফান্ড ক্রেডিট (৳' || v_refund_amount || ') প্রক্রিয়াধীন।'
      ELSE '২৪ ঘণ্টার কম সময়ে বাতিল করায় প্ল্যাটফর্ম নীতিমালা অনুযায়ী পরামর্শ ফি বাজেয়াপ্ত হয়েছে।'
    END,
    'cancellation',
    '/patient/appointments'
  );

  RETURN jsonb_build_object(
    'success', true,
    'refund_type', v_refund_type,
    'refund_amount', v_refund_amount
  );
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 7. RPC: Doctor-Initiated Cancellation (Automatic 100% Full Refund to Patient)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_appointment_doctor(
  p_appointment_id uuid,
  p_reason text
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_apt record;
  v_full_refund integer;
  v_custom_txn_id text;
  v_patient_user_id uuid;
  v_doctor_name text;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT a.*, d.user_id as doctor_user_id, pr.full_name as doctor_name, p.user_id as pat_user_id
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
    RAISE EXCEPTION 'Unauthorized: Only the assigned doctor or administration can perform this cancellation.';
  END IF;

  v_full_refund := v_apt.consultation_fee;

  -- Update appointment status
  UPDATE public.appointments
  SET status = 'CANCELLED',
      payment_status = 'REFUNDED',
      cancellation_reason = p_reason,
      cancelled_by_role = 'doctor',
      cancelled_at = now()
  WHERE id = p_appointment_id;

  -- Record 100% Full Refund in Financial Ledger
  v_custom_txn_id := 'TXN-REF-' || floor(1000 + random() * 9000)::text;
  INSERT INTO public.payments_and_refunds (
    custom_id,
    appointment_id,
    patient_id,
    doctor_id,
    event_type,
    amount,
    doctor_share,
    platform_fee,
    payment_method,
    status,
    refund_reason
  ) VALUES (
    v_custom_txn_id,
    p_appointment_id,
    v_apt.patient_id,
    v_apt.doctor_id,
    'FULL_REFUND',
    v_full_refund,
    0,
    0,
    'Escrow Refund',
    'REFUNDED',
    'Doctor cancellation: ' || COALESCE(p_reason, 'Clinical emergency')
  );

  -- Send Priority Notification to Patient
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
    'Consultation Cancelled by Doctor (Full Refund)',
    'ডাক্তার কর্তৃক পরামর্শ বাতিল (সম্পূর্ণ রিফান্ড)',
    'Dr. ' || v_apt.doctor_name || ' cancelled appointment ' || v_apt.custom_id || ' due to: ' || COALESCE(p_reason, 'Unavoidable clinical emergency') || '. A full refund of ৳' || v_full_refund || ' has been processed.',
    'ডা. ' || v_apt.doctor_name || ' জরুরি কারণে অ্যাপয়েন্টমেন্ট বাতিল করেছেন (' || COALESCE(p_reason, 'ক্লিনিক্যাল জরুরি অবস্থা') || ')। সম্পূর্ণ ফি ৳' || v_full_refund || ' রিফান্ড করা হয়েছে।',
    'cancellation',
    '/patient/appointments'
  );

  RETURN jsonb_build_object('success', true, 'refund_amount', v_full_refund);
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 8. RPC: Doctor Delay Push (11:00 PM Emergency Buffer Validation)
-- ----------------------------------------------------------------------------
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
  v_apt_id uuid;
  v_apt record;
  v_new_start time;
  v_new_end time;
  v_delayed_count integer := 0;
  v_buffer_conflict_count integer := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  FOREACH v_apt_id IN ARRAY p_appointment_ids
  LOOP
    SELECT a.*, d.user_id as doctor_user_id, pr.full_name as doctor_name, pr.full_name_bn as doctor_name_bn, p.user_id as patient_user_id
    INTO v_apt
    FROM public.appointments a
    JOIN public.doctors d ON d.id = a.doctor_id
    JOIN public.profiles pr ON pr.id = d.user_id
    JOIN public.patients p ON p.id = a.patient_id
    WHERE a.id = v_apt_id;

    IF v_apt.id IS NOT NULL AND (v_apt.doctor_user_id = v_caller_id OR public.is_admin()) THEN
      v_new_start := (v_apt.start_time + (p_delay_minutes || ' minutes')::interval)::time;
      v_new_end := (v_new_start + interval '20 minutes')::time;

      -- ESTABLISHED RULE: 11:00 PM (23:00) emergency safety buffer check
      IF v_new_start >= '23:00:00'::time THEN
        v_buffer_conflict_count := v_buffer_conflict_count + 1;
        UPDATE public.appointments
        SET is_delayed = true,
            delay_minutes = delay_minutes + p_delay_minutes,
            delay_reason = p_reason || ' (Pushed past 11:00 PM buffer — awaiting patient approval for next day)'
        WHERE id = v_apt_id;
      ELSE
        v_delayed_count := v_delayed_count + 1;
        UPDATE public.appointments
        SET start_time = v_new_start,
            end_time = v_new_end,
            is_delayed = true,
            delay_minutes = delay_minutes + p_delay_minutes,
            delay_reason = p_reason
        WHERE id = v_apt_id;
      END IF;

      -- Notify affected patient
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
        v_apt.patient_user_id,
        'Doctor Schedule Delay Notice (+' || p_delay_minutes || 'm)',
        'ডাক্তারের শিডিউল বিলম্ব নোটিশ (+' || p_delay_minutes || ' মিনিট)',
        'Dr. ' || v_apt.doctor_name || ' shifted consultation by +' || p_delay_minutes || 'm (' || p_reason || '). New time: ' || to_char(v_new_start, 'HH12:MI AM') || '.',
        'ডা. ' || v_apt.doctor_name_bn || ' শিডিউল ' || p_delay_minutes || ' মিনিট পেছাতে বাধ্য হয়েছেন। নতুন সময়: ' || to_char(v_new_start, 'HH12:MI AM') || '।',
        'reschedule',
        '/patient/appointments'
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'delayed_count', v_delayed_count,
    'conflict_count', v_buffer_conflict_count
  );
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 9. RPC: Complete Consultation & Auto-Archive Medical Record
-- ----------------------------------------------------------------------------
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
    'Prescription & Clinical Summary Ready',
    'প্রেসক্রিপশন ও পরামর্শ বিবরণী প্রস্তুত',
    'Dr. ' || v_apt.doctor_name || ' has finalized your consultation and uploaded your e-prescription.',
    'ডা. ' || v_apt.doctor_name_bn || ' আপনার ই-প্রেসক্রিপশন সংরক্ষণ করেছেন।',
    'appointment',
    '/patient/medical-records'
  );

  RETURN jsonb_build_object('success', true, 'record_id', v_rec_id);
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 10. RPC: Submit Consultation Review (Restricted to Completed Visits)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_review(
  p_appointment_id uuid,
  p_rating integer,
  p_comment text,
  p_comment_bn text
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_apt record;
  v_avg_rating numeric;
  v_count integer;
  v_rev_id uuid;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT a.*, p.user_id as patient_user_id
  INTO v_apt
  FROM public.appointments a
  JOIN public.patients p ON p.id = a.patient_id
  WHERE a.id = p_appointment_id;

  IF v_apt.id IS NULL THEN
    RAISE EXCEPTION 'Appointment not found.';
  END IF;

  IF v_apt.patient_user_id <> v_caller_id THEN
    RAISE EXCEPTION 'Reviews can only be submitted by the patient who attended the consultation.';
  END IF;

  -- ESTABLISHED RULE: Only completed consultations qualify for reviews
  IF v_apt.status <> 'COMPLETED' THEN
    RAISE EXCEPTION 'Reviews can only be submitted for completed consultations.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.reviews WHERE appointment_id = p_appointment_id) THEN
    RAISE EXCEPTION 'A review has already been submitted for this consultation.';
  END IF;

  INSERT INTO public.reviews (
    custom_id,
    appointment_id,
    patient_id,
    doctor_id,
    rating,
    comment,
    comment_bn,
    status
  ) VALUES (
    'rev-' || floor(100 + random() * 900)::text,
    p_appointment_id,
    v_apt.patient_id,
    v_apt.doctor_id,
    p_rating,
    p_comment,
    COALESCE(p_comment_bn, p_comment),
    'visible'
  ) RETURNING id INTO v_rev_id;

  -- Recalculate Doctor's aggregate rating and review count
  SELECT round(avg(rating)::numeric, 2), count(*)
  INTO v_avg_rating, v_count
  FROM public.reviews
  WHERE doctor_id = v_apt.doctor_id AND status = 'visible';

  UPDATE public.doctors
  SET rating = v_avg_rating,
      review_count = v_count
  WHERE id = v_apt.doctor_id;

  RETURN jsonb_build_object('success', true, 'review_id', v_rev_id);
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 11. RPC: Secure Admin Doctor Account Provisioning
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
  v_custom_doc_id text;
  v_day text;
BEGIN
  -- Strict check: Only platform administrators can invoke this function
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only platform administrators can provision doctor accounts.';
  END IF;

  v_encrypted_pw := extensions.crypt(p_password, extensions.gen_salt('bf'));

  -- Provision Auth user
  INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    v_new_user_id,
    'authenticated',
    'authenticated',
    p_email,
    v_encrypted_pw,
    now(),
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'provisioned_role', 'doctor'),
    jsonb_build_object('full_name', p_full_name, 'role', 'doctor'),
    now(),
    now()
  );

  -- Ensure GoTrue identity exists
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

  -- Create Profile with doctor role (idempotent with on_auth_user_created trigger)
  INSERT INTO public.profiles (
    id,
    full_name,
    full_name_bn,
    email,
    role,
    account_status
  ) VALUES (
    v_new_user_id,
    p_full_name,
    p_full_name_bn,
    p_email,
    'doctor',
    'active'
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    full_name_bn = EXCLUDED.full_name_bn,
    email = EXCLUDED.email,
    role = 'doctor',
    account_status = 'active';

  v_custom_doc_id := 'doc-' || floor(100 + random() * 900)::text;

  -- Create Doctor Record (marked verified by admin)
  INSERT INTO public.doctors (
    user_id,
    custom_id,
    degrees,
    specialty,
    specialty_bn,
    affiliation,
    affiliation_bn,
    consultation_fee,
    is_verified,
    bmdc_reg_number,
    gender
  ) VALUES (
    v_new_user_id,
    v_custom_doc_id,
    p_degrees,
    p_specialty,
    p_specialty,
    p_affiliation,
    p_affiliation,
    p_consultation_fee,
    true,
    p_bmdc_reg_number,
    p_gender
  ) RETURNING id INTO v_doc_id;

  -- Provision default weekly schedules with multiple intervals & strict 20-min slots
  FOREACH v_day IN ARRAY ARRAY['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Saturday', 'Sunday']
  LOOP
    INSERT INTO public.doctor_schedules (
      doctor_id,
      day_of_week,
      is_available,
      slot_duration_minutes,
      intervals
    ) VALUES (
      v_doc_id,
      v_day,
      true,
      20,
      '[{"startTime": "10:00", "endTime": "13:00"}, {"startTime": "17:00", "endTime": "20:00"}]'::jsonb
    );
  END LOOP;

  -- Friday off
  INSERT INTO public.doctor_schedules (
    doctor_id,
    day_of_week,
    is_available,
    slot_duration_minutes,
    intervals
  ) VALUES (
    v_doc_id,
    'Friday',
    false,
    20,
    '[]'::jsonb
  );

  -- Log in audit trail
  INSERT INTO public.audit_logs (
    action,
    actor_id,
    actor_name,
    actor_role,
    target,
    details
  ) VALUES (
    'Doctor Account Provisioned',
    auth.uid(),
    'Platform Administrator',
    'admin',
    p_full_name || ' (' || p_bmdc_reg_number || ')',
    jsonb_build_object('doctor_id', v_doc_id, 'email', p_email, 'specialty', p_specialty)
  );

  RETURN jsonb_build_object('success', true, 'doctor_id', v_doc_id, 'user_id', v_new_user_id);
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 12. Helper: Safe Idempotent Demo Account Provisioner
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.provision_demo_account(
  p_email text,
  p_password text,
  p_role text,
  p_full_name text,
  p_full_name_bn text,
  p_custom_id text,
  p_user_id uuid DEFAULT NULL
)
RETURNS uuid
SECURITY DEFINER
SET search_path = public, auth, extensions, pg_temp AS $$
DECLARE
  v_user_id uuid;
  v_encrypted_pw text;
BEGIN
  -- Strict authorization: Only platform administrators or direct SQL editor sessions can provision
  IF auth.role() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Demo account provisioning is strictly restricted to platform administrators.';
  END IF;

  v_encrypted_pw := extensions.crypt(p_password, extensions.gen_salt('bf'));

  SELECT id INTO v_user_id FROM auth.users WHERE email = p_email;

  IF v_user_id IS NULL THEN
    IF p_user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN
      v_user_id := p_user_id;
    ELSE
      v_user_id := gen_random_uuid();
    END IF;

    INSERT INTO auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      v_user_id,
      'authenticated',
      'authenticated',
      p_email,
      v_encrypted_pw,
      now(),
      jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'provisioned_role', p_role),
      jsonb_build_object('full_name', p_full_name, 'role', p_role),
      now(),
      now()
    );
  ELSE
    UPDATE auth.users
    SET encrypted_password = v_encrypted_pw,
        raw_app_meta_data = jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'provisioned_role', p_role),
        raw_user_meta_data = jsonb_build_object('full_name', p_full_name, 'role', p_role),
        updated_at = now()
    WHERE id = v_user_id;
  END IF;

  -- Ensure GoTrue identity exists for email/password authentication
  BEGIN
    INSERT INTO auth.identities (
      id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
    ) VALUES (
      v_user_id::text, v_user_id, jsonb_build_object('sub', v_user_id::text, 'email', p_email),
      'email', p_email, now(), now(), now()
    )
    ON CONFLICT (provider, id) DO UPDATE SET
      identity_data = jsonb_build_object('sub', v_user_id::text, 'email', p_email),
      updated_at = now();
  EXCEPTION
    WHEN undefined_column THEN
      INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
      ) VALUES (
        v_user_id::text, v_user_id, jsonb_build_object('sub', v_user_id::text, 'email', p_email),
        'email', now(), now(), now()
      )
      ON CONFLICT (provider, id) DO UPDATE SET
        identity_data = jsonb_build_object('sub', v_user_id::text, 'email', p_email),
        updated_at = now();
    WHEN others THEN NULL;
  END;

  -- Ensure profile exists
  INSERT INTO public.profiles (
    id,
    full_name,
    full_name_bn,
    email,
    role,
    account_status
  ) VALUES (
    v_user_id,
    p_full_name,
    p_full_name_bn,
    p_email,
    p_role,
    'active'
  )
  ON CONFLICT (id) DO UPDATE
  SET role = p_role,
      full_name = p_full_name,
      full_name_bn = p_full_name_bn,
      account_status = 'active';

  -- Ensure patient record if role is patient
  IF p_role = 'patient' THEN
    INSERT INTO public.patients (
      user_id,
      custom_id,
      address,
      blood_group,
      emergency_contact,
      allergies,
      chronic_conditions
    ) VALUES (
      v_user_id,
      p_custom_id,
      '',
      'B+',
      '{"name": "", "relationship": "", "phone": ""}'::jsonb,
      '{}',
      '{}'
    )
    ON CONFLICT (user_id) DO UPDATE
    SET custom_id = COALESCE(public.patients.custom_id, p_custom_id);
  END IF;

  RETURN v_user_id;
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 13. Helper: Provision All Seed Demo Accounts
-- Takes user-supplied password securely. NEVER stores plaintext passwords in repo.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.provision_demo_accounts(
  p_password text
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public, auth, pg_temp AS $$
DECLARE
  v_pat_id uuid;
  v_doc_id uuid;
  v_adm_id uuid;
BEGIN
  -- Strict authorization: Only platform administrators or direct SQL editor sessions can provision
  IF auth.role() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Demo account provisioning is strictly restricted to platform administrators.';
  END IF;

  IF p_password IS NULL OR length(trim(p_password)) < 6 THEN
    RAISE EXCEPTION 'Password must be at least 6 characters long.';
  END IF;

  -- 1. Demo Patient (Anisur Rahman)
  v_pat_id := public.provision_demo_account(
    'patient.demo@meetdoc.com.bd', p_password, 'patient',
    'Anisur Rahman', 'আনিসুর রহমান', 'pat-101',
    '00000000-0000-0000-0000-000000000001'::uuid
  );

  -- 2. Demo Doctor (Dr. Rafiqul Islam)
  v_doc_id := public.provision_demo_account(
    'doctor.demo@meetdoc.com.bd', p_password, 'doctor',
    'Dr. Rafiqul Islam', 'ডা. রফিকুল ইসলাম', 'doc-001',
    '00000000-0000-0000-0000-000000000002'::uuid
  );

  -- 3. Demo Admin (Chief Medical Administrator)
  v_adm_id := public.provision_demo_account(
    'admin.demo@meetdoc.com.bd', p_password, 'admin',
    'Chief Medical Administrator', 'প্রধান মেডিকেল প্রশাসক', 'admin-01',
    '00000000-0000-0000-0000-000000000003'::uuid
  );

  -- 4. Additional Seed Doctors
  PERFORM public.provision_demo_account(
    'dr.nusrat@meetdoc.com.bd', p_password, 'doctor',
    'Dr. Nusrat Jahan', 'ডা. নুসরাত জাহান', 'doc-002',
    '00000000-0000-0000-0000-000000000004'::uuid
  );

  PERFORM public.provision_demo_account(
    'dr.tariq@meetdoc.com.bd', p_password, 'doctor',
    'Dr. Tariq Ahmed', 'ডা. তারিক আহমেদ', 'doc-003',
    '00000000-0000-0000-0000-000000000005'::uuid
  );

  PERFORM public.provision_demo_account(
    'dr.sadia@meetdoc.com.bd', p_password, 'doctor',
    'Dr. Sadia Rahman', 'ডা. সাদিয়া রহমান', 'doc-004',
    '00000000-0000-0000-0000-000000000006'::uuid
  );

  PERFORM public.provision_demo_account(
    'dr.michael@meetdoc.com.bd', p_password, 'doctor',
    'Dr. Michael Vance, MD', 'ডা. মাইকেল ভ্যান্স', 'doc-005',
    '00000000-0000-0000-0000-000000000007'::uuid
  );

  -- 5. Additional Seed Patients
  PERFORM public.provision_demo_account(
    'fahmida.akter@example.com', p_password, 'patient',
    'Fahmida Akter', 'ফাহমিদা আক্তার', 'pat-102',
    '00000000-0000-0000-0000-000000000008'::uuid
  );

  PERFORM public.provision_demo_account(
    'tanvir.hasan@example.com', p_password, 'patient',
    'Tanvir Hasan', 'তানভীর হাসান', 'pat-103',
    '00000000-0000-0000-0000-000000000009'::uuid
  );

  PERFORM public.provision_demo_account(
    'shamima.nasrin@example.com', p_password, 'patient',
    'Shamima Nasrin', 'শামীমা নাসরিন', 'pat-104',
    '00000000-0000-0000-0000-000000000010'::uuid
  );

  RETURN jsonb_build_object(
    'success', true,
    'accounts_provisioned', 10,
    'patient_id', v_pat_id,
    'doctor_id', v_doc_id,
    'admin_id', v_adm_id
  );
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 14. Access Control Grants & Revocations
-- Restrict sensitive administrative / provisioning RPCs from public and anon
-- ----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.admin_create_doctor(text, text, text, text, text, text, text, integer, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.provision_demo_account(text, text, text, text, text, text, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.provision_demo_accounts(text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.admin_create_doctor(text, text, text, text, text, text, text, integer, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.provision_demo_account(text, text, text, text, text, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.provision_demo_accounts(text) TO authenticated;

