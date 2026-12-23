-- Migration: 07_oauth_profile_metadata.sql
-- Purpose: Support Google OAuth (and other social providers) metadata cleanly when
-- creating public.profiles rows, while strictly enforcing role = 'patient' for all
-- self-registered / OAuth users.

CREATE SEQUENCE IF NOT EXISTS public.seq_patient_custom_id START WITH 1001;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role text;
  v_full_name text;
  v_phone text;
  v_avatar_url text;
  v_language text;
  v_custom_id text;
BEGIN
  -- Security hardening: Public / OAuth sign-ups can ONLY ever be 'patient'.
  -- Admin-created doctors/admins pass 'provisioned_role' inside raw_app_meta_data.
  IF NEW.raw_app_meta_data IS NOT NULL
     AND NEW.raw_app_meta_data ? 'provisioned_role'
     AND NEW.raw_app_meta_data->>'provisioned_role' IN ('doctor', 'admin') THEN
    v_role := NEW.raw_app_meta_data->>'provisioned_role';
  ELSE
    v_role := 'patient';
  END IF;

  v_full_name := COALESCE(
    NULLIF(NEW.raw_user_meta_data->>'full_name', ''),
    NULLIF(NEW.raw_user_meta_data->>'name', ''),
    split_part(NEW.email, '@', 1)
  );

  v_phone := NULLIF(NEW.raw_user_meta_data->>'phone', '');

  v_avatar_url := COALESCE(
    NULLIF(NEW.raw_user_meta_data->>'avatar_url', ''),
    NULLIF(NEW.raw_user_meta_data->>'picture', '')
  );

  v_language := CASE
    WHEN NEW.raw_user_meta_data->>'preferred_language' IN ('en', 'bn')
      THEN NEW.raw_user_meta_data->>'preferred_language'
    ELSE 'en'
  END;

  INSERT INTO public.profiles (
    id,
    full_name,
    full_name_bn,
    email,
    phone,
    avatar_url,
    role,
    account_status,
    preferred_language
  )
  VALUES (
    NEW.id,
    v_full_name,
    v_full_name,
    NEW.email,
    v_phone,
    v_avatar_url,
    v_role,
    'active',
    v_language
  )
  ON CONFLICT (id) DO UPDATE SET
    role = v_role,
    full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name),
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
    email = EXCLUDED.email;

  -- Automatically create patient row if patient
  IF v_role = 'patient' THEN
    v_custom_id := 'pat-' || nextval('public.seq_patient_custom_id')::text;
    INSERT INTO public.patients (
      user_id,
      custom_id,
      address,
      emergency_contact,
      allergies,
      chronic_conditions
    )
    VALUES (
      NEW.id,
      v_custom_id,
      '',
      '{"name": "", "relationship": "", "phone": ""}'::jsonb,
      '{}',
      '{}'
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
