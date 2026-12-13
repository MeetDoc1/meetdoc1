-- ============================================================================
-- Migration 15: Populate Ages Across All Accounts & Sync Age Across Profiles
-- ============================================================================
-- 1. Adds `age` column to `public.profiles` (so patients, doctors, and admins
--    all have an explicit age in Supabase) with valid range constraints.
-- 2. Backfills all NULL or <= 0 ages across `public.patients` and
--    `public.profiles` with realistic random adult ages (and consistent DOBs).
-- 3. Keeps `public.patients.age` and `public.profiles.age` synchronized on edits
--    and assigns a valid default/random age inside `public.handle_new_user()`.
-- ============================================================================

-- 1. Add age column to public.profiles and range check constraints
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS age integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_profiles_age_range'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_age_range
      CHECK (age IS NULL OR (age >= 1 AND age <= 120));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_patients_age_range'
      AND conrelid = 'public.patients'::regclass
  ) THEN
    ALTER TABLE public.patients
      ADD CONSTRAINT chk_patients_age_range
      CHECK (age IS NULL OR (age >= 1 AND age <= 120));
  END IF;
END $$;

-- 2. Backfill missing or 0 patient ages with realistic random ages (19..66)
UPDATE public.patients
SET age = 19 + floor(random() * 48)::integer
WHERE age IS NULL OR age <= 0;

-- Backfill missing patient date_of_birth consistently from age
UPDATE public.patients
SET date_of_birth = (
  current_date
  - make_interval(years => age)
  - ((floor(random() * 300))::integer || ' days')::interval
)::date
WHERE date_of_birth IS NULL
  AND age IS NOT NULL
  AND age BETWEEN 1 AND 120;

-- 3. Sync/backfill public.profiles.age across ALL accounts (patients, doctors, admins)
UPDATE public.profiles pr
SET age = p.age
FROM public.patients p
WHERE p.user_id = pr.id
  AND (pr.age IS NULL OR pr.age <= 0)
  AND p.age IS NOT NULL
  AND p.age > 0;

UPDATE public.profiles
SET age = CASE
  WHEN role IN ('doctor', 'admin') THEN 27 + floor(random() * 36)::integer
  ELSE 19 + floor(random() * 48)::integer
END
WHERE age IS NULL OR age <= 0;

-- 4. Keep patients.age and profiles.age synchronized on future edits
CREATE OR REPLACE FUNCTION public.sync_patient_age_to_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NEW.age IS NOT NULL AND NEW.age > 0 AND (TG_OP = 'INSERT' OR NEW.age IS DISTINCT FROM OLD.age) THEN
    UPDATE public.profiles
    SET age = NEW.age
    WHERE id = NEW.user_id
      AND age IS DISTINCT FROM NEW.age;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_patient_age_to_profile ON public.patients;
CREATE TRIGGER trg_sync_patient_age_to_profile
  AFTER INSERT OR UPDATE OF age ON public.patients
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_patient_age_to_profile();

CREATE OR REPLACE FUNCTION public.sync_profile_age_to_patient()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NEW.age IS NOT NULL AND NEW.age > 0 AND NEW.age IS DISTINCT FROM OLD.age THEN
    UPDATE public.patients
    SET age = NEW.age
    WHERE user_id = NEW.id
      AND age IS DISTINCT FROM NEW.age;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_profile_age_to_patient ON public.profiles;
CREATE TRIGGER trg_sync_profile_age_to_patient
  AFTER UPDATE OF age ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profile_age_to_patient();

-- 5. Update handle_new_user() so new signups never start with NULL or 0 age
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_role text;
  v_is_doctor_applicant boolean := false;
  v_account_status text := 'active';
  v_full_name text;
  v_phone text;
  v_avatar_url text;
  v_language text;
  v_custom_id text;
  v_raw_age text;
  v_age integer;
BEGIN
  IF NEW.raw_app_meta_data IS NOT NULL
     AND NEW.raw_app_meta_data ? 'provisioned_role'
     AND NEW.raw_app_meta_data->>'provisioned_role' IN ('doctor', 'admin') THEN
    v_role := NEW.raw_app_meta_data->>'provisioned_role';
  ELSE
    v_role := 'patient';
  END IF;

  IF v_role = 'patient'
     AND COALESCE(NEW.raw_user_meta_data->>'signup_intent', '') = 'doctor' THEN
    v_is_doctor_applicant := true;
    v_account_status := 'inactive';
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

  v_raw_age := COALESCE(NEW.raw_user_meta_data->>'age', '');
  IF v_raw_age ~ '^[0-9]{1,3}$' AND v_raw_age::integer BETWEEN 1 AND 120 THEN
    v_age := v_raw_age::integer;
  ELSIF v_role IN ('doctor', 'admin') OR v_is_doctor_applicant THEN
    v_age := 27 + floor(random() * 36)::integer;
  ELSE
    v_age := 19 + floor(random() * 48)::integer;
  END IF;

  INSERT INTO public.profiles (
    id,
    full_name,
    full_name_bn,
    email,
    phone,
    avatar_url,
    age,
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
    v_age,
    v_role,
    v_account_status,
    v_language
  )
  ON CONFLICT (id) DO UPDATE SET
    role = v_role,
    full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name),
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
    age = COALESCE(NULLIF(public.profiles.age, 0), EXCLUDED.age),
    email = EXCLUDED.email;

  -- Automatically create patient row only for regular patients (not pending doctor applicants)
  IF v_role = 'patient' AND NOT v_is_doctor_applicant THEN
    v_custom_id := 'pat-' || nextval('public.seq_patient_custom_id')::text;
    INSERT INTO public.patients (
      user_id,
      custom_id,
      age,
      date_of_birth,
      address,
      emergency_contact,
      allergies,
      chronic_conditions
    )
    VALUES (
      NEW.id,
      v_custom_id,
      v_age,
      (current_date - make_interval(years => v_age))::date,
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
