-- ============================================================================
-- MeetDoc — Migration 29: Fix Admin Call Screenshot Insert & Storage RLS Policies
-- Description:
--   - Ensures call_screenshots_insert compares a.meeting_room_id against
--     call_screenshots.meeting_room_id (fixing a self-comparison typo).
--   - Ensures call_screenshots_storage_insert grants INSERT to public.is_admin()
--     so admins auditing live calls can upload verification JPG snapshots.
-- ============================================================================

DROP POLICY IF EXISTS "call_screenshots_insert" ON public.call_screenshots;
CREATE POLICY "call_screenshots_insert" ON public.call_screenshots
  FOR INSERT TO authenticated
  WITH CHECK (
    captured_by_user_id = (select auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.appointments a
      JOIN public.doctors d ON d.id = a.doctor_id
      JOIN public.patients p ON p.id = a.patient_id
      WHERE a.id = call_screenshots.appointment_id
        AND a.meeting_room_id = call_screenshots.meeting_room_id
        AND a.status IN ('UPCOMING', 'RESCHEDULED', 'IN_PROGRESS')
        AND NOT a.call_closed
        AND (
          (call_screenshots.captured_by_role = 'doctor' AND d.user_id = (select auth.uid()))
          OR (call_screenshots.captured_by_role = 'patient' AND p.user_id = (select auth.uid()))
          OR (call_screenshots.captured_by_role = 'admin' AND public.is_admin())
        )
    )
  );

DROP POLICY IF EXISTS "call_screenshots_storage_insert" ON storage.objects;
CREATE POLICY "call_screenshots_storage_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'call_screenshots'
    AND EXISTS (
      SELECT 1
      FROM public.appointments a
      JOIN public.doctors d ON d.id = a.doctor_id
      JOIN public.patients p ON p.id = a.patient_id
      WHERE a.meeting_room_id = (storage.foldername(storage.objects.name))[1]
        AND a.status IN ('UPCOMING', 'RESCHEDULED', 'IN_PROGRESS')
        AND NOT a.call_closed
        AND (
          (select auth.uid()) = d.user_id
          OR (select auth.uid()) = p.user_id
          OR public.is_admin()
        )
    )
  );
