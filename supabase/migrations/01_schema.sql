-- ============================================================================
-- MeetDoc — Migration 01: Core Database Schema
-- Architecture: Supabase PostgreSQL (Normalized, Type-Safe, Relational)
-- Description: Extensions, Custom Types, Tables, Constraints, and Indexes
-- ============================================================================

-- 1. Enable Required Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "btree_gist";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. Generic updated_at Trigger Function
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- Table 1: PROFILES (Central Identity linked to auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  full_name_bn text,
  email text NOT NULL UNIQUE,
  phone text,
  avatar_url text,
  role text NOT NULL CHECK (role IN ('patient', 'doctor', 'admin')),
  account_status text NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended', 'inactive')),
  preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'bn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

-- ----------------------------------------------------------------------------
-- Table 2: SPECIALTIES (Medical Categories)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.specialties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  name_bn text NOT NULL,
  description text,
  icon text,
  popular boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_specialties_active ON public.specialties(active);

-- ----------------------------------------------------------------------------
-- Table 3: PATIENTS (Clinical & Demographic Profile)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.patients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  custom_id text UNIQUE, -- e.g. 'pat-101'
  date_of_birth date,
  age integer,
  gender text CHECK (gender IN ('male', 'female', 'other')),
  blood_group text CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  address text,
  emergency_contact jsonb NOT NULL DEFAULT '{}'::jsonb, -- {"name": "", "relationship": "", "phone": ""}
  allergies text[] NOT NULL DEFAULT '{}',
  chronic_conditions text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_patients_updated_at
  BEFORE UPDATE ON public.patients
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_patients_user_id ON public.patients(user_id);
CREATE INDEX IF NOT EXISTS idx_patients_custom_id ON public.patients(custom_id);

-- ----------------------------------------------------------------------------
-- Table 4: DOCTORS (Credentials & Professional Practice Profile)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.doctors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  custom_id text UNIQUE, -- e.g. 'doc-001'
  degrees text NOT NULL,
  specialty_id uuid REFERENCES public.specialties(id) ON DELETE SET NULL,
  specialty text NOT NULL,
  specialty_bn text,
  experience_years integer NOT NULL DEFAULT 0 CHECK (experience_years >= 0),
  affiliation text NOT NULL,
  affiliation_bn text,
  rating numeric(3, 2) NOT NULL DEFAULT 5.00 CHECK (rating >= 0 AND rating <= 5),
  review_count integer NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  languages text[] NOT NULL DEFAULT ARRAY['English', 'Bengali'],
  languages_bn text[] NOT NULL DEFAULT ARRAY['ইংরেজি', 'বাংলা'],
  consultation_fee integer NOT NULL DEFAULT 800 CHECK (consultation_fee > 0),
  currency text NOT NULL DEFAULT '৳',
  is_online boolean NOT NULL DEFAULT true,
  is_verified boolean NOT NULL DEFAULT false, -- Set exclusively by Admin
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'suspended')),
  bmdc_reg_number text NOT NULL UNIQUE,
  about text,
  about_bn text,
  gender text NOT NULL CHECK (gender IN ('male', 'female')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_doctors_updated_at
  BEFORE UPDATE ON public.doctors
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_doctors_user_id ON public.doctors(user_id);
CREATE INDEX IF NOT EXISTS idx_doctors_custom_id ON public.doctors(custom_id);
CREATE INDEX IF NOT EXISTS idx_doctors_specialty ON public.doctors(specialty);
CREATE INDEX IF NOT EXISTS idx_doctors_status_verified ON public.doctors(status, is_verified);

-- ----------------------------------------------------------------------------
-- Table 5: DOCTOR_SCHEDULES (Weekly Availability with Multiple Daily Intervals)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.doctor_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES public.doctors(id) ON DELETE CASCADE,
  day_of_week text NOT NULL CHECK (day_of_week IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')),
  is_available boolean NOT NULL DEFAULT true,
  slot_duration_minutes integer NOT NULL DEFAULT 20 CHECK (slot_duration_minutes = 20),
  intervals jsonb NOT NULL DEFAULT '[]'::jsonb, -- Array of {"startTime": "HH:mm", "endTime": "HH:mm"}
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unique_doctor_weekday UNIQUE (doctor_id, day_of_week)
);

CREATE TRIGGER trg_doctor_schedules_updated_at
  BEFORE UPDATE ON public.doctor_schedules
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_doctor_schedules_doctor_id ON public.doctor_schedules(doctor_id);

-- ----------------------------------------------------------------------------
-- Table 6: BLACKOUT_DATES (Doctor Leaves & Holidays)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.blackout_dates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES public.doctors(id) ON DELETE CASCADE,
  date date NOT NULL,
  reason text NOT NULL,
  reason_bn text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unique_doctor_blackout UNIQUE (doctor_id, date)
);

CREATE INDEX IF NOT EXISTS idx_blackout_dates_doctor_date ON public.blackout_dates(doctor_id, date);

-- ----------------------------------------------------------------------------
-- Table 7: APPOINTMENTS (Consultations with Strict Exclusion Overlap Prevention)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  custom_id text UNIQUE, -- e.g. 'APT-8401'
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  doctor_id uuid NOT NULL REFERENCES public.doctors(id) ON DELETE RESTRICT,
  appointment_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 20 CHECK (duration_minutes = 20),
  consultation_fee integer NOT NULL CHECK (consultation_fee > 0),
  doctor_share integer NOT NULL CHECK (doctor_share >= 0),
  platform_fee integer NOT NULL CHECK (platform_fee >= 0),
  rescheduling_fee integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'UPCOMING' CHECK (status IN ('PENDING', 'UPCOMING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'RESCHEDULED', 'NO_SHOW')),
  payment_status text NOT NULL DEFAULT 'PAID' CHECK (payment_status IN ('PENDING', 'PAID', 'REFUNDED', 'CREDITED')),
  reason_for_visit text NOT NULL,
  symptoms text[] NOT NULL DEFAULT '{}',
  clinical_notes text,
  prescription jsonb, -- {"diagnosis": "", "advice": "", "followUpDate": "", "medicines": [...]}
  meeting_room_id text NOT NULL,
  is_delayed boolean NOT NULL DEFAULT false,
  delay_minutes integer NOT NULL DEFAULT 0,
  delay_reason text,
  cancellation_reason text,
  cancelled_at timestamptz,
  cancelled_by_role text CHECK (cancelled_by_role IN ('patient', 'doctor', 'admin')),
  rescheduled_from_id uuid REFERENCES public.appointments(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  -- Composite timestamp range for strict concurrency double-booking prevention
  slot_interval tsrange GENERATED ALWAYS AS (
    tsrange((appointment_date + start_time), (appointment_date + end_time), '[)')
  ) STORED,

  CONSTRAINT no_doctor_overlapping_slots 
    EXCLUDE USING gist (doctor_id WITH =, slot_interval WITH &&) 
    WHERE (status NOT IN ('CANCELLED')),

  CONSTRAINT no_patient_overlapping_slots 
    EXCLUDE USING gist (patient_id WITH =, slot_interval WITH &&) 
    WHERE (status NOT IN ('CANCELLED'))
);

CREATE TRIGGER trg_appointments_updated_at
  BEFORE UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_appointments_patient_id ON public.appointments(patient_id);
CREATE INDEX IF NOT EXISTS idx_appointments_doctor_id ON public.appointments(doctor_id);
CREATE INDEX IF NOT EXISTS idx_appointments_date ON public.appointments(appointment_date);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON public.appointments(status);
CREATE INDEX IF NOT EXISTS idx_appointments_custom_id ON public.appointments(custom_id);

-- ----------------------------------------------------------------------------
-- Table 8: PAYMENTS_AND_REFUNDS (Immutable Financial Transaction Ledger)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments_and_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  custom_id text UNIQUE, -- e.g. 'TXN-901'
  appointment_id uuid NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  doctor_id uuid NOT NULL REFERENCES public.doctors(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN ('INITIAL_BOOKING', 'RESCHEDULING_FEE', 'PARTIAL_REFUND', 'FULL_REFUND', 'DISPUTE_REFUND')),
  amount integer NOT NULL,
  doctor_share integer NOT NULL DEFAULT 0,
  platform_fee integer NOT NULL DEFAULT 0,
  payment_method text NOT NULL CHECK (payment_method IN ('bKash', 'Nagad', 'Visa/Mastercard', 'Bank Transfer', 'Demo Credit', 'Escrow Refund')),
  transaction_reference text,
  status text NOT NULL DEFAULT 'PAID' CHECK (status IN ('PENDING', 'PAID', 'REFUNDED', 'FAILED')),
  refund_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_appointment_id ON public.payments_and_refunds(appointment_id);
CREATE INDEX IF NOT EXISTS idx_payments_patient_id ON public.payments_and_refunds(patient_id);
CREATE INDEX IF NOT EXISTS idx_payments_doctor_id ON public.payments_and_refunds(doctor_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments_and_refunds(status);

-- ----------------------------------------------------------------------------
-- Table 9: REVIEWS (Verified Consultation Ratings)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  custom_id text UNIQUE, -- e.g. 'rev-01'
  appointment_id uuid NOT NULL UNIQUE REFERENCES public.appointments(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  doctor_id uuid NOT NULL REFERENCES public.doctors(id) ON DELETE RESTRICT,
  rating integer NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment text NOT NULL,
  comment_bn text,
  doctor_response text,
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden', 'under_review')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reviews_doctor_status ON public.reviews(doctor_id, status);
CREATE INDEX IF NOT EXISTS idx_reviews_appointment_id ON public.reviews(appointment_id);

-- ----------------------------------------------------------------------------
-- Table 10: DISPUTES (Escalations & Resolution Desk)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  custom_id text UNIQUE, -- e.g. 'DSP-101'
  appointment_id uuid NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  doctor_id uuid NOT NULL REFERENCES public.doctors(id) ON DELETE RESTRICT,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'INVESTIGATING', 'RESOLVED', 'REJECTED')),
  resolution_notes text,
  refund_granted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_disputes_updated_at
  BEFORE UPDATE ON public.disputes
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_disputes_appointment_id ON public.disputes(appointment_id);
CREATE INDEX IF NOT EXISTS idx_disputes_status ON public.disputes(status);

-- ----------------------------------------------------------------------------
-- Table 11: MEDICAL_RECORDS (Patient Health Vault - Private)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.medical_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  custom_id text UNIQUE, -- e.g. 'REC-01'
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  doctor_id uuid REFERENCES public.doctors(id) ON DELETE SET NULL,
  appointment_id uuid REFERENCES public.appointments(id) ON DELETE SET NULL,
  title text NOT NULL,
  title_bn text,
  type text NOT NULL CHECK (type IN ('Prescription', 'Lab Report', 'Imaging', 'Clinical Summary')),
  doctor_name text,
  record_date date NOT NULL DEFAULT CURRENT_DATE,
  file_name text NOT NULL,
  file_size text,
  file_url text, -- Storage path within 'medical_vault'
  interpretation jsonb NOT NULL DEFAULT '{}'::jsonb, -- {"summary": "", "findings": [], "medicines": []}
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_medical_records_patient_id ON public.medical_records(patient_id);
CREATE INDEX IF NOT EXISTS idx_medical_records_doctor_id ON public.medical_records(doctor_id);

-- ----------------------------------------------------------------------------
-- Table 12: NOTIFICATIONS (Cross-Platform User Inbox)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_role text NOT NULL CHECK (recipient_role IN ('patient', 'doctor', 'admin')),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  title_bn text NOT NULL,
  message text NOT NULL,
  message_bn text NOT NULL,
  read boolean NOT NULL DEFAULT false,
  category text NOT NULL CHECK (category IN ('appointment', 'reschedule', 'cancellation', 'refund', 'reminder', 'system')),
  link text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications(recipient_id, read);

-- ----------------------------------------------------------------------------
-- Table 13: AUDIT_LOGS (Compliance & Security Trail)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name text NOT NULL,
  actor_role text NOT NULL,
  target text NOT NULL,
  details jsonb,
  status text NOT NULL DEFAULT 'SUCCESS',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

-- ----------------------------------------------------------------------------
-- Table 14: AUDIT_SESSIONS (Telehealth Virtual Room Compliance Monitoring)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  custom_id text UNIQUE, -- e.g. 'AUD-501'
  appointment_id uuid NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  doctor_name text NOT NULL,
  patient_name text NOT NULL,
  start_time text NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 20,
  status text NOT NULL CHECK (status IN ('PENDING', 'ACTIVE', 'ENDED')),
  verified_status text NOT NULL DEFAULT 'VERIFIED',
  encryption text NOT NULL DEFAULT 'E2EE (Simulated)',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_sessions_appointment ON public.audit_sessions(appointment_id);

