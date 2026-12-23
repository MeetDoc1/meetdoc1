-- ============================================================================
-- Migration 17: Add `patient_name` Column Right After `user_id` on `public.patients`
-- ============================================================================
-- Preserves `id` and `user_id` in place (keeping all external FKs and storage
-- RLS policies intact), snapshots existing row data, replaces columns 3..13
-- with `patient_name` placed immediately after `user_id`, restores all data,
-- constraints, indexes, and triggers, and keeps `patient_name` synchronized
-- with `public.profiles.full_name`.
-- ============================================================================

-- 1. Snapshot all existing patient rows + full_name from profiles
CREATE TEMP TABLE _patients_backup AS
SELECT
  p.id,
  p.user_id,
  COALESCE(NULLIF(btrim(pr.full_name), ''), 'Patient') AS patient_name,
  p.custom_id,
  p.date_of_birth,
  p.age,
  p.gender,
  p.blood_group,
  p.address,
  p.emergency_contact,
  p.allergies,
  p.chronic_conditions,
  p.created_at,
  p.updated_at
FROM public.patients p
LEFT JOIN public.profiles pr ON pr.id = p.user_id;

-- 2. Drop triggers & column constraints/indexes on columns after user_id
DROP TRIGGER IF EXISTS trg_patients_assign_custom_id ON public.patients;
DROP TRIGGER IF EXISTS trg_patients_preserve_custom_id ON public.patients;
DROP TRIGGER IF EXISTS trg_patients_updated_at ON public.patients;
DROP TRIGGER IF EXISTS trg_sync_patient_age_to_profile ON public.patients;

DROP INDEX IF EXISTS public.idx_patients_custom_id;
ALTER TABLE public.patients
  DROP CONSTRAINT IF EXISTS patients_custom_id_key,
  DROP CONSTRAINT IF EXISTS chk_patients_age_range,
  DROP CONSTRAINT IF EXISTS patients_gender_check,
  DROP CONSTRAINT IF EXISTS patients_blood_group_check;

-- 3. Drop columns 3..13 while keeping `id` and `user_id` intact
ALTER TABLE public.patients
  DROP COLUMN custom_id,
  DROP COLUMN date_of_birth,
  DROP COLUMN age,
  DROP COLUMN gender,
  DROP COLUMN blood_group,
  DROP COLUMN address,
  DROP COLUMN emergency_contact,
  DROP COLUMN allergies,
  DROP COLUMN chronic_conditions,
  DROP COLUMN created_at,
  DROP COLUMN updated_at;

-- 4. Re-add columns with `patient_name` directly after `user_id`
ALTER TABLE public.patients
  ADD COLUMN patient_name text,
  ADD COLUMN custom_id text,
  ADD COLUMN date_of_birth date,
  ADD COLUMN age integer,
  ADD COLUMN gender text,
  ADD COLUMN blood_group text,
  ADD COLUMN address text,
  ADD COLUMN emergency_contact jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN allergies text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN chronic_conditions text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

-- 5. Restore all row data cleanly
UPDATE public.patients p
SET
  patient_name = b.patient_name,
  custom_id = b.custom_id,
  date_of_birth = b.date_of_birth,
  age = b.age,
  gender = b.gender,
  blood_group = b.blood_group,
  address = b.address,
  emergency_contact = b.emergency_contact,
  allergies = b.allergies,
  chronic_conditions = b.chronic_conditions,
  created_at = b.created_at,
  updated_at = b.updated_at
FROM _patients_backup b
WHERE p.id = b.id;

DROP TABLE _patients_backup;

-- 6. Restore constraints & index
ALTER TABLE public.patients
  ALTER COLUMN custom_id SET NOT NULL,
  ADD CONSTRAINT patients_custom_id_key UNIQUE (custom_id),
  ADD CONSTRAINT chk_patients_age_range CHECK (age IS NULL OR (age >= 1 AND age <= 120)),
  ADD CONSTRAINT patients_gender_check CHECK (gender IN ('male', 'female', 'other')),
  ADD CONSTRAINT patients_blood_group_check CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'));

CREATE INDEX idx_patients_custom_id ON public.patients USING btree (custom_id);

-- 7. Restore triggers & add bidirectional patient_name <-> profiles.full_name sync
CREATE TRIGGER trg_patients_assign_custom_id
  BEFORE INSERT ON public.patients
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_custom_id_from_seq('pat-', 'public.seq_patient_custom_id');

CREATE TRIGGER trg_patients_preserve_custom_id
  BEFORE UPDATE ON public.patients
  FOR EACH ROW
  EXECUTE FUNCTION public.preserve_custom_id();

CREATE TRIGGER trg_patients_updated_at
  BEFORE UPDATE ON public.patients
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE TRIGGER trg_sync_patient_age_to_profile
  AFTER INSERT OR UPDATE OF age ON public.patients
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_patient_age_to_profile();

CREATE OR REPLACE FUNCTION public.fill_patient_name_from_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF NEW.patient_name IS NULL OR btrim(NEW.patient_name) = '' THEN
    SELECT NULLIF(btrim(full_name), '')
    INTO NEW.patient_name
    FROM public.profiles
    WHERE id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_fill_patient_name_before_insert ON public.patients;
CREATE TRIGGER trg_fill_patient_name_before_insert
  BEFORE INSERT ON public.patients
  FOR EACH ROW
  EXECUTE FUNCTION public.fill_patient_name_from_profile();

CREATE OR REPLACE FUNCTION public.sync_patient_name_to_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NEW.patient_name IS NOT NULL
     AND btrim(NEW.patient_name) <> ''
     AND NEW.patient_name IS DISTINCT FROM OLD.patient_name THEN
    UPDATE public.profiles
    SET full_name = NEW.patient_name
    WHERE id = NEW.user_id
      AND full_name IS DISTINCT FROM NEW.patient_name;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_patient_name_to_profile ON public.patients;
CREATE TRIGGER trg_sync_patient_name_to_profile
  AFTER UPDATE OF patient_name ON public.patients
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_patient_name_to_profile();

CREATE OR REPLACE FUNCTION public.sync_profile_full_name_to_patient()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NEW.full_name IS NOT NULL
     AND btrim(NEW.full_name) <> ''
     AND NEW.full_name IS DISTINCT FROM OLD.full_name THEN
    UPDATE public.patients
    SET patient_name = NEW.full_name
    WHERE user_id = NEW.id
      AND patient_name IS DISTINCT FROM NEW.full_name;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_profile_full_name_to_patient ON public.profiles;
CREATE TRIGGER trg_sync_profile_full_name_to_patient
  AFTER UPDATE OF full_name ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profile_full_name_to_patient();

-- 8. Update handle_new_user() to include patient_name when inserting new patients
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
  v_gender text;
  v_blood_group text;
  v_address text;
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

  v_gender := CASE
    WHEN lower(COALESCE(NEW.raw_user_meta_data->>'gender', '')) IN ('male', 'female', 'other')
      THEN lower(NEW.raw_user_meta_data->>'gender')
    ELSE (ARRAY['male', 'female'])[1 + floor(random() * 2)::integer]
  END;

  v_blood_group := CASE
    WHEN COALESCE(NEW.raw_user_meta_data->>'blood_group', '') IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')
      THEN NEW.raw_user_meta_data->>'blood_group'
    ELSE (ARRAY['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'])[1 + floor(random() * 8)::integer]
  END;

  v_address := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data->>'address'), ''),
    'Dhaka, Bangladesh'
  );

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

  IF v_role = 'patient' AND NOT v_is_doctor_applicant THEN
    v_custom_id := 'pat-' || nextval('public.seq_patient_custom_id')::text;
    INSERT INTO public.patients (
      user_id,
      patient_name,
      custom_id,
      age,
      date_of_birth,
      gender,
      blood_group,
      address,
      emergency_contact,
      allergies,
      chronic_conditions
    )
    VALUES (
      NEW.id,
      v_full_name,
      v_custom_id,
      v_age,
      (current_date - make_interval(years => v_age))::date,
      v_gender,
      v_blood_group,
      v_address,
      '{"name": "", "relationship": "", "phone": ""}'::jsonb,
      '{}',
      '{}'
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;
