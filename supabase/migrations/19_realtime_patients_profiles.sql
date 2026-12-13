-- ============================================================================
-- Migration 19: Enable Supabase Realtime for patients, profiles & doctors
-- ============================================================================
-- Ensures updates to patient allergies, chronic conditions, ages, genders,
-- blood groups, and profile details (whether via Supabase Dashboard, Web, or
-- Mobile) propagate immediately to connected Web & Mobile sessions.

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['patients', 'profiles', 'doctors']
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;
