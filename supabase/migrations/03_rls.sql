-- ============================================================================
-- MeetDoc — Migration 03: Row Level Security (RLS) Policies
-- Architecture: Supabase PostgreSQL (HIPAA-grade Medical Privacy, Strict Data Isolation)
-- Idempotent: Can be safely re-run without duplicate policy errors
-- ============================================================================

-- 1. Enable RLS on All Tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.specialties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctor_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blackout_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments_and_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medical_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_sessions ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- Table 1: PROFILES Policies
-- ----------------------------------------------------------------------------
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

DROP POLICY IF EXISTS "profiles_update_policy" ON public.profiles;
CREATE POLICY "profiles_update_policy" ON public.profiles
  FOR UPDATE USING (
    id = auth.uid() OR public.is_admin()
  ) WITH CHECK (
    id = auth.uid() OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- Table 2: SPECIALTIES Policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "specialties_select_policy" ON public.specialties;
CREATE POLICY "specialties_select_policy" ON public.specialties
  FOR SELECT USING (active = true OR public.is_admin());

DROP POLICY IF EXISTS "specialties_admin_policy" ON public.specialties;
CREATE POLICY "specialties_admin_policy" ON public.specialties
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- Table 3: PATIENTS Policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "patients_select_policy" ON public.patients;
CREATE POLICY "patients_select_policy" ON public.patients
  FOR SELECT USING (
    user_id = auth.uid()
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.appointments a
      JOIN public.doctors d ON d.id = a.doctor_id
      WHERE a.patient_id = patients.id
        AND d.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "patients_update_policy" ON public.patients;
CREATE POLICY "patients_update_policy" ON public.patients
  FOR UPDATE USING (
    user_id = auth.uid() OR public.is_admin()
  ) WITH CHECK (
    user_id = auth.uid() OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- Table 4: DOCTORS Policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "doctors_select_policy" ON public.doctors;
CREATE POLICY "doctors_select_policy" ON public.doctors
  FOR SELECT USING (
    (status = 'active' AND is_verified = true)
    OR user_id = auth.uid()
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "doctors_update_policy" ON public.doctors;
CREATE POLICY "doctors_update_policy" ON public.doctors
  FOR UPDATE USING (
    user_id = auth.uid() OR public.is_admin()
  ) WITH CHECK (
    user_id = auth.uid() OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- Table 5: DOCTOR_SCHEDULES Policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "doctor_schedules_select_policy" ON public.doctor_schedules;
CREATE POLICY "doctor_schedules_select_policy" ON public.doctor_schedules
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "doctor_schedules_manage_policy" ON public.doctor_schedules;
CREATE POLICY "doctor_schedules_manage_policy" ON public.doctor_schedules
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.doctors d WHERE d.id = doctor_schedules.doctor_id AND d.user_id = auth.uid())
    OR public.is_admin()
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM public.doctors d WHERE d.id = doctor_schedules.doctor_id AND d.user_id = auth.uid())
    OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- Table 6: BLACKOUT_DATES Policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "blackout_dates_select_policy" ON public.blackout_dates;
CREATE POLICY "blackout_dates_select_policy" ON public.blackout_dates
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "blackout_dates_manage_policy" ON public.blackout_dates;
CREATE POLICY "blackout_dates_manage_policy" ON public.blackout_dates
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.doctors d WHERE d.id = blackout_dates.doctor_id AND d.user_id = auth.uid())
    OR public.is_admin()
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM public.doctors d WHERE d.id = blackout_dates.doctor_id AND d.user_id = auth.uid())
    OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- Table 7: APPOINTMENTS Policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "appointments_select_policy" ON public.appointments;
CREATE POLICY "appointments_select_policy" ON public.appointments
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.patients p WHERE p.id = appointments.patient_id AND p.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.doctors d WHERE d.id = appointments.doctor_id AND d.user_id = auth.uid())
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "appointments_update_policy" ON public.appointments;
CREATE POLICY "appointments_update_policy" ON public.appointments
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.doctors d WHERE d.id = appointments.doctor_id AND d.user_id = auth.uid())
    OR public.is_admin()
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM public.doctors d WHERE d.id = appointments.doctor_id AND d.user_id = auth.uid())
    OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- Table 8: PAYMENTS_AND_REFUNDS Policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "payments_select_policy" ON public.payments_and_refunds;
CREATE POLICY "payments_select_policy" ON public.payments_and_refunds
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.patients p WHERE p.id = payments_and_refunds.patient_id AND p.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.doctors d WHERE d.id = payments_and_refunds.doctor_id AND d.user_id = auth.uid())
    OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- Table 9: REVIEWS Policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "reviews_select_policy" ON public.reviews;
CREATE POLICY "reviews_select_policy" ON public.reviews
  FOR SELECT USING (
    status = 'visible'
    OR public.is_admin()
    OR EXISTS (SELECT 1 FROM public.patients p WHERE p.id = reviews.patient_id AND p.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "reviews_update_policy" ON public.reviews;
CREATE POLICY "reviews_update_policy" ON public.reviews
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.doctors d WHERE d.id = reviews.doctor_id AND d.user_id = auth.uid())
    OR public.is_admin()
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM public.doctors d WHERE d.id = reviews.doctor_id AND d.user_id = auth.uid())
    OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- Table 10: DISPUTES Policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "disputes_select_policy" ON public.disputes;
CREATE POLICY "disputes_select_policy" ON public.disputes
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.patients p WHERE p.id = disputes.patient_id AND p.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.doctors d WHERE d.id = disputes.doctor_id AND d.user_id = auth.uid())
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "disputes_insert_policy" ON public.disputes;
CREATE POLICY "disputes_insert_policy" ON public.disputes
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.patients p WHERE p.id = disputes.patient_id AND p.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "disputes_update_policy" ON public.disputes;
CREATE POLICY "disputes_update_policy" ON public.disputes
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- Table 11: MEDICAL_RECORDS Policies (STRICT CLINICAL PRIVACY)
-- ESTABLISHED REQUIREMENT: "Administrative access never grants unrestricted access to private patient medical records"
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "medical_records_select_policy" ON public.medical_records;
CREATE POLICY "medical_records_select_policy" ON public.medical_records
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.patients p WHERE p.id = medical_records.patient_id AND p.user_id = auth.uid())
    OR (
      EXISTS (
        SELECT 1 FROM public.appointments a
        JOIN public.doctors d ON d.id = a.doctor_id
        WHERE a.patient_id = medical_records.patient_id
          AND d.user_id = auth.uid()
          AND a.status IN ('UPCOMING', 'IN_PROGRESS', 'COMPLETED')
      )
    )
  );

DROP POLICY IF EXISTS "medical_records_patient_insert_policy" ON public.medical_records;
CREATE POLICY "medical_records_patient_insert_policy" ON public.medical_records
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.patients p WHERE p.id = medical_records.patient_id AND p.user_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.appointments a
      JOIN public.doctors d ON d.id = a.doctor_id
      WHERE a.patient_id = medical_records.patient_id
        AND d.id = medical_records.doctor_id
        AND d.user_id = auth.uid()
        AND a.status IN ('UPCOMING', 'IN_PROGRESS', 'COMPLETED')
    )
  );

DROP POLICY IF EXISTS "medical_records_patient_update_policy" ON public.medical_records;
CREATE POLICY "medical_records_patient_update_policy" ON public.medical_records
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.patients p WHERE p.id = medical_records.patient_id AND p.user_id = auth.uid())
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM public.patients p WHERE p.id = medical_records.patient_id AND p.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "medical_records_patient_delete_policy" ON public.medical_records;
CREATE POLICY "medical_records_patient_delete_policy" ON public.medical_records
  FOR DELETE USING (
    EXISTS (SELECT 1 FROM public.patients p WHERE p.id = medical_records.patient_id AND p.user_id = auth.uid())
  );

-- ----------------------------------------------------------------------------
-- Table 12: NOTIFICATIONS Policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "notifications_recipient_policy" ON public.notifications;
CREATE POLICY "notifications_recipient_policy" ON public.notifications
  FOR SELECT USING (recipient_id = auth.uid());

DROP POLICY IF EXISTS "notifications_recipient_update_policy" ON public.notifications;
CREATE POLICY "notifications_recipient_update_policy" ON public.notifications
  FOR UPDATE USING (recipient_id = auth.uid()) WITH CHECK (recipient_id = auth.uid());

DROP POLICY IF EXISTS "notifications_recipient_delete_policy" ON public.notifications;
CREATE POLICY "notifications_recipient_delete_policy" ON public.notifications
  FOR DELETE USING (recipient_id = auth.uid());

-- ----------------------------------------------------------------------------
-- Table 13: AUDIT_LOGS Policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "audit_logs_admin_select_policy" ON public.audit_logs;
CREATE POLICY "audit_logs_admin_select_policy" ON public.audit_logs
  FOR SELECT USING (public.is_admin());

-- ----------------------------------------------------------------------------
-- Table 14: AUDIT_SESSIONS Policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "audit_sessions_select_policy" ON public.audit_sessions;
CREATE POLICY "audit_sessions_select_policy" ON public.audit_sessions
  FOR SELECT USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.appointments a
      JOIN public.patients p ON p.id = a.patient_id
      WHERE a.id = audit_sessions.appointment_id AND p.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.appointments a
      JOIN public.doctors d ON d.id = a.doctor_id
      WHERE a.id = audit_sessions.appointment_id AND d.user_id = auth.uid()
    )
  );
