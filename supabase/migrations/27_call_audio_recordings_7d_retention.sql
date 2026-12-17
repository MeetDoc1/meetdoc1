-- ============================================================================
-- MeetDoc — Migration 27: Ultra-Compressed Consultation Audio Recordings
-- Format: Opus Mono @ 16-24 kbps (~120-180 KB/min, ~98% smaller than WAV)
-- Retention: Strict 7-Day Auto-Expiry (aligned with call_screenshots)
-- ============================================================================

-- 1. Private Storage Bucket for Compact Consultation Audio (Opus WebM/Ogg/MP4, max 10 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'call_audio_recordings',
  'call_audio_recordings',
  false,
  10485760,
  ARRAY['audio/webm', 'audio/ogg', 'audio/mp4']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Consultation Audio Metadata Table
CREATE TABLE IF NOT EXISTS public.call_audio_recordings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  meeting_room_id text NOT NULL,
  appointment_custom_id text,
  doctor_name text NOT NULL,
  patient_name text NOT NULL,
  recorded_by_role text NOT NULL CHECK (recorded_by_role IN ('doctor', 'patient')),
  recorded_by_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  duration_seconds integer NOT NULL CHECK (duration_seconds >= 0),
  size_bytes integer NOT NULL CHECK (size_bytes > 0),
  bitrate_bps integer NOT NULL DEFAULT 16000,
  mime_type text NOT NULL DEFAULT 'audio/webm',
  storage_path text NOT NULL UNIQUE,
  recorded_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Dhaka')::date),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days')
);

CREATE INDEX IF NOT EXISTS idx_call_audio_date_at
  ON public.call_audio_recordings (recorded_date DESC, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_call_audio_apt_at
  ON public.call_audio_recordings (appointment_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_call_audio_expires_at
  ON public.call_audio_recordings (expires_at);

GRANT SELECT, INSERT, DELETE ON public.call_audio_recordings TO authenticated;
ALTER TABLE public.call_audio_recordings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "call_audio_select" ON public.call_audio_recordings;
CREATE POLICY "call_audio_select" ON public.call_audio_recordings
  FOR SELECT TO authenticated
  USING (
    expires_at > now()
    AND (
      public.is_admin()
      OR EXISTS (
        SELECT 1
        FROM public.appointments a
        LEFT JOIN public.doctors d ON d.id = a.doctor_id
        LEFT JOIN public.patients p ON p.id = a.patient_id
        WHERE a.id = appointment_id
          AND ((select auth.uid()) = d.user_id OR (select auth.uid()) = p.user_id)
      )
    )
  );

DROP POLICY IF EXISTS "call_audio_insert" ON public.call_audio_recordings;
CREATE POLICY "call_audio_insert" ON public.call_audio_recordings
  FOR INSERT TO authenticated
  WITH CHECK (
    recorded_by_user_id = (select auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.appointments a
      JOIN public.doctors d ON d.id = a.doctor_id
      JOIN public.patients p ON p.id = a.patient_id
      WHERE a.id = appointment_id
        AND a.meeting_room_id = meeting_room_id
        AND (
          (recorded_by_role = 'doctor' AND d.user_id = (select auth.uid()))
          OR (recorded_by_role = 'patient' AND p.user_id = (select auth.uid()))
        )
    )
  );

DROP POLICY IF EXISTS "call_audio_admin_delete" ON public.call_audio_recordings;
CREATE POLICY "call_audio_admin_delete" ON public.call_audio_recordings
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- 3. Private Storage Object Policies ({meeting_room_id}/{date}/audio.webm)
DROP POLICY IF EXISTS "call_audio_storage_select" ON storage.objects;
CREATE POLICY "call_audio_storage_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'call_audio_recordings'
    AND (
      public.is_admin()
      OR EXISTS (
        SELECT 1
        FROM public.appointments a
        JOIN public.doctors d ON d.id = a.doctor_id
        JOIN public.patients p ON p.id = a.patient_id
        WHERE a.meeting_room_id = (storage.foldername(storage.objects.name))[1]
          AND ((select auth.uid()) = d.user_id OR (select auth.uid()) = p.user_id)
      )
    )
  );

DROP POLICY IF EXISTS "call_audio_storage_insert" ON storage.objects;
CREATE POLICY "call_audio_storage_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'call_audio_recordings'
    AND EXISTS (
      SELECT 1
      FROM public.appointments a
      JOIN public.doctors d ON d.id = a.doctor_id
      JOIN public.patients p ON p.id = a.patient_id
      WHERE a.meeting_room_id = (storage.foldername(storage.objects.name))[1]
        AND ((select auth.uid()) = d.user_id OR (select auth.uid()) = p.user_id)
    )
  );

DROP POLICY IF EXISTS "call_audio_storage_delete" ON storage.objects;
CREATE POLICY "call_audio_storage_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'call_audio_recordings'
    AND public.is_admin()
  );

-- 4. 7-Day Expiration Cleanup RPCs
CREATE OR REPLACE FUNCTION public.list_expired_call_audio_recordings(
  p_limit integer DEFAULT 200
)
RETURNS TABLE (
  id uuid,
  storage_path text
)
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required.';
  END IF;

  RETURN QUERY
  SELECT ca.id, ca.storage_path
  FROM public.call_audio_recordings ca
  WHERE ca.expires_at <= now()
  ORDER BY ca.expires_at ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 1000);
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.list_expired_call_audio_recordings(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_expired_call_audio_recordings(integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.delete_expired_call_audio_rows(
  p_ids uuid[]
)
RETURNS integer
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required.';
  END IF;

  DELETE FROM public.call_audio_recordings
  WHERE id = ANY(COALESCE(p_ids, ARRAY[]::uuid[]))
    AND expires_at <= now();

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.delete_expired_call_audio_rows(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_expired_call_audio_rows(uuid[]) TO authenticated, service_role;
