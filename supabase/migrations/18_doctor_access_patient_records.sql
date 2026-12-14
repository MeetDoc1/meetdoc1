-- ============================================================================
-- Migration 18: Allow Attending Doctors to View All Past Medical Records of
-- Patients With Upcoming / Active / Completed Appointments
-- ============================================================================
-- Fixes medical_records_select_policy which previously required
-- `doctor_id = get_current_doctor_id()`, blocking doctors from viewing
-- patient-uploaded lab reports (`doctor_id IS NULL`) and prior records from
-- other clinicians when preparing for or conducting an upcoming consultation.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.doctor_has_patient_appointment(p_patient_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.appointments a
    WHERE a.patient_id = p_patient_id
      AND a.doctor_id = (SELECT id FROM public.doctors WHERE user_id = auth.uid() LIMIT 1)
      AND a.status IN ('UPCOMING', 'RESCHEDULED', 'IN_PROGRESS', 'COMPLETED')
  );
$$;

DROP POLICY IF EXISTS medical_records_select_policy ON public.medical_records;
CREATE POLICY medical_records_select_policy
  ON public.medical_records
  FOR SELECT
  TO public
  USING (
    (patient_id = get_current_patient_id())
    OR doctor_has_patient_appointment(patient_id)
  );
