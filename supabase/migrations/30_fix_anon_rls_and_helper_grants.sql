-- ============================================================================
-- MeetDoc — Migration 30: Scope Private RLS Policies to authenticated & InitPlan
-- Fixes:
--   1. `permission denied for function get_current_patient_id` when anon
--      queries public `reviews` (because `{public}` policies call helpers
--      only granted to `authenticated`).
--   2. Scopes private patient/doctor/appointment/payment/dispute/record/audit
--      policies to `TO authenticated` so anon never invokes private helpers.
--   3. Wraps `auth.uid()` and zero-arg helper calls in `(SELECT ...)` so
--      Postgres evaluates them once per query (initPlan) instead of per row,
--      reducing latency and preventing statement timeouts (57014).
-- ============================================================================

-- REVIEWS (keep visible reviews readable by anon without calling private helpers)
DROP POLICY IF EXISTS "reviews_select_policy" ON public.reviews;
DROP POLICY IF EXISTS "reviews_select_anon_policy" ON public.reviews;
DROP POLICY IF EXISTS "reviews_select_authenticated_policy" ON public.reviews;

CREATE POLICY "reviews_select_anon_policy" ON public.reviews
  FOR SELECT TO anon
  USING (status = 'visible'::text);

CREATE POLICY "reviews_select_authenticated_policy" ON public.reviews
  FOR SELECT TO authenticated
  USING (
    status = 'visible'::text
    OR (SELECT public.is_admin())
    OR patient_id = (SELECT public.get_current_patient_id())
  );

DROP POLICY IF EXISTS "reviews_update_policy" ON public.reviews;
CREATE POLICY "reviews_update_policy" ON public.reviews
  FOR UPDATE TO authenticated
  USING (
    doctor_id = (SELECT public.get_current_doctor_id())
    OR (SELECT public.is_admin())
  )
  WITH CHECK (
    doctor_id = (SELECT public.get_current_doctor_id())
    OR (SELECT public.is_admin())
  );

-- APPOINTMENTS
DROP POLICY IF EXISTS "appointments_select_policy" ON public.appointments;
CREATE POLICY "appointments_select_policy" ON public.appointments
  FOR SELECT TO authenticated
  USING (
    patient_id = (SELECT public.get_current_patient_id())
    OR doctor_id = (SELECT public.get_current_doctor_id())
    OR (SELECT public.is_admin())
  );

DROP POLICY IF EXISTS "appointments_update_policy" ON public.appointments;
CREATE POLICY "appointments_update_policy" ON public.appointments
  FOR UPDATE TO authenticated
  USING (
    patient_id = (SELECT public.get_current_patient_id())
    OR doctor_id = (SELECT public.get_current_doctor_id())
    OR (SELECT public.is_admin())
  )
  WITH CHECK (
    patient_id = (SELECT public.get_current_patient_id())
    OR doctor_id = (SELECT public.get_current_doctor_id())
    OR (SELECT public.is_admin())
  );

-- PAYMENTS_AND_REFUNDS
DROP POLICY IF EXISTS "payments_select_policy" ON public.payments_and_refunds;
CREATE POLICY "payments_select_policy" ON public.payments_and_refunds
  FOR SELECT TO authenticated
  USING (
    patient_id = (SELECT public.get_current_patient_id())
    OR doctor_id = (SELECT public.get_current_doctor_id())
    OR (SELECT public.is_admin())
  );

-- DISPUTES
DROP POLICY IF EXISTS "disputes_insert_policy" ON public.disputes;
CREATE POLICY "disputes_insert_policy" ON public.disputes
  FOR INSERT TO authenticated
  WITH CHECK (patient_id = (SELECT public.get_current_patient_id()));

DROP POLICY IF EXISTS "disputes_select_policy" ON public.disputes;
CREATE POLICY "disputes_select_policy" ON public.disputes
  FOR SELECT TO authenticated
  USING (
    patient_id = (SELECT public.get_current_patient_id())
    OR doctor_id = (SELECT public.get_current_doctor_id())
    OR (SELECT public.is_admin())
  );

DROP POLICY IF EXISTS "disputes_update_policy" ON public.disputes;
CREATE POLICY "disputes_update_policy" ON public.disputes
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- AUDIT_SESSIONS
DROP POLICY IF EXISTS "audit_sessions_select_policy" ON public.audit_sessions;
CREATE POLICY "audit_sessions_select_policy" ON public.audit_sessions
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_admin())
    OR public.user_is_appointment_participant(appointment_id)
  );

-- PATIENTS
DROP POLICY IF EXISTS "patients_select_policy" ON public.patients;
CREATE POLICY "patients_select_policy" ON public.patients
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT public.is_admin())
    OR public.doctor_has_patient_appointment(id)
  );

DROP POLICY IF EXISTS "patients_update_policy" ON public.patients;
CREATE POLICY "patients_update_policy" ON public.patients
  FOR UPDATE TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT public.is_admin())
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    OR (SELECT public.is_admin())
  );

-- MEDICAL_RECORDS (admins remain blocked by design)
DROP POLICY IF EXISTS "medical_records_select_policy" ON public.medical_records;
CREATE POLICY "medical_records_select_policy" ON public.medical_records
  FOR SELECT TO authenticated
  USING (
    patient_id = (SELECT public.get_current_patient_id())
    OR public.doctor_has_patient_appointment(patient_id)
  );

DROP POLICY IF EXISTS "medical_records_patient_insert_policy" ON public.medical_records;
CREATE POLICY "medical_records_patient_insert_policy" ON public.medical_records
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.patients p
      WHERE p.id = medical_records.patient_id
        AND p.user_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.appointments a
      JOIN public.doctors d ON d.id = a.doctor_id
      WHERE a.patient_id = medical_records.patient_id
        AND d.id = medical_records.doctor_id
        AND d.user_id = (SELECT auth.uid())
        AND a.status = ANY (ARRAY['UPCOMING'::text, 'IN_PROGRESS'::text, 'COMPLETED'::text])
    )
  );

DROP POLICY IF EXISTS "medical_records_patient_update_policy" ON public.medical_records;
CREATE POLICY "medical_records_patient_update_policy" ON public.medical_records
  FOR UPDATE TO authenticated
  USING (patient_id = (SELECT public.get_current_patient_id()))
  WITH CHECK (patient_id = (SELECT public.get_current_patient_id()));

DROP POLICY IF EXISTS "medical_records_patient_delete_policy" ON public.medical_records;
CREATE POLICY "medical_records_patient_delete_policy" ON public.medical_records
  FOR DELETE TO authenticated
  USING (patient_id = (SELECT public.get_current_patient_id()));

-- DOCTOR_SCHEDULES & BLACKOUT_DATES (keep public SELECT, scope ALL writes to authenticated)
DROP POLICY IF EXISTS "doctor_schedules_manage_policy" ON public.doctor_schedules;
CREATE POLICY "doctor_schedules_manage_policy" ON public.doctor_schedules
  FOR ALL TO authenticated
  USING (
    doctor_id = (SELECT public.get_current_doctor_id())
    OR (SELECT public.is_admin())
  )
  WITH CHECK (
    doctor_id = (SELECT public.get_current_doctor_id())
    OR (SELECT public.is_admin())
  );

DROP POLICY IF EXISTS "blackout_dates_manage_policy" ON public.blackout_dates;
CREATE POLICY "blackout_dates_manage_policy" ON public.blackout_dates
  FOR ALL TO authenticated
  USING (
    doctor_id = (SELECT public.get_current_doctor_id())
    OR (SELECT public.is_admin())
  )
  WITH CHECK (
    doctor_id = (SELECT public.get_current_doctor_id())
    OR (SELECT public.is_admin())
  );
