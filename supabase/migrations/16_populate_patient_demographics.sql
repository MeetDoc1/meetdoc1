-- ============================================================================
-- Migration 16: Populate Patient Gender, Bangladesh Addresses, Blood Groups,
-- Selective Allergies & Selective Chronic Conditions
-- ============================================================================

-- 1. Fill missing genders realistically across all patient rows
UPDATE public.patients p
SET gender = CASE
  WHEN pr.full_name ILIKE '%fahmida%'
    OR pr.full_name ILIKE '%shamima%'
    OR pr.full_name ILIKE '%ayesha%'
    OR pr.full_name ILIKE '%tania%'
    OR pr.full_name ILIKE '%nusrat%'
    OR pr.full_name ILIKE '%sadia%'
    OR pr.full_name ILIKE '%farzana%'
    THEN 'female'
  WHEN pr.full_name ILIKE '%anisur%'
    OR pr.full_name ILIKE '%tanvir%'
    OR pr.full_name ILIKE '%najmus%'
    OR pr.full_name ILIKE '%kamal%'
    OR pr.full_name ILIKE '%mahin%'
    OR pr.full_name ILIKE '%hasan%'
    OR pr.full_name ILIKE '%borshan%'
    THEN 'male'
  WHEN (ARRAY['male', 'female'])[1 + floor(random() * 2)::integer] = 'female'
    THEN 'female'
  ELSE 'male'
END
FROM public.profiles pr
WHERE pr.id = p.user_id
  AND (p.gender IS NULL OR btrim(p.gender) = '');

-- Fallback for any remaining rows without gender
UPDATE public.patients
SET gender = (ARRAY['male', 'female'])[1 + floor(random() * 2)::integer]
WHERE gender IS NULL OR btrim(gender) = '';

-- 2. Fill missing addresses with realistic Bangladesh residential addresses
WITH bangladesh_addresses AS (
  SELECT ARRAY[
    'House 14, Road 6, Dhanmondi, Dhaka-1205',
    'Sector 11, Road 9, Uttara, Dhaka-1230',
    'Mirpur DOHS, Road 3, Dhaka-1216',
    'Flat 4B, Nasirabad Housing Society, Chattogram-4000',
    'House 9, Zindabazar Main Road, Sylhet-3100',
    'House 27, Road 71, Gulshan-2, Dhaka-1212',
    '19 KDA Avenue, Sonadanga, Khulna-9100',
    'House 8, Sector 2, Uposhohor, Rajshahi-6202',
    '48 Station Road, Kandirpar, Cumilla-3500',
    'Plot 31, Chashara Main Road, Narayanganj-1400',
    'House 22, Block D, Banani, Dhaka-1213',
    'House 16, Road 2, Khulshi, Chattogram-4225'
  ] AS items
),
missing_addrs AS (
  SELECT id, row_number() OVER (ORDER BY created_at, id) AS rn
  FROM public.patients
  WHERE address IS NULL OR btrim(address) = ''
)
UPDATE public.patients p
SET address = ba.items[1 + ((ma.rn - 1) % array_length(ba.items, 1))]
FROM missing_addrs ma
CROSS JOIN bangladesh_addresses ba
WHERE p.id = ma.id;

-- 3. Populate missing blood_groups and diversify default B+ demo/test rows
UPDATE public.patients p
SET blood_group = CASE p.custom_id
  WHEN 'pat-102' THEN 'O+'
  WHEN 'pat-220' THEN 'A+'
  WHEN 'pat-176' THEN 'AB+'
  WHEN 'pat-586' THEN 'O-'
  WHEN 'pat-1003' THEN 'AB-'
  WHEN 'pat-630' THEN 'A-'
  WHEN 'pat-1004' THEN 'A+'
  WHEN 'pat-1006' THEN 'O+'
  WHEN 'pat-1007' THEN 'B-'
  WHEN 'pat-1009' THEN 'AB+'
  ELSE COALESCE(
    NULLIF(btrim(p.blood_group), ''),
    (ARRAY['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'])[1 + floor(random() * 8)::integer]
  )
END
WHERE p.blood_group IS NULL
   OR btrim(p.blood_group) = ''
   OR p.custom_id IN ('pat-102', 'pat-220', 'pat-176', 'pat-586', 'pat-1003', 'pat-630');

-- 4. Populate allergies selectively (not every patient has allergies)
UPDATE public.patients p
SET allergies = CASE p.custom_id
  WHEN 'pat-101' THEN ARRAY['Penicillin', 'Dust mite']
  WHEN 'pat-102' THEN ARRAY['Sulfa drugs']
  WHEN 'pat-176' THEN ARRAY['NSAIDs (Ibuprofen)']
  WHEN 'pat-1002' THEN ARRAY['Shellfish']
  WHEN 'pat-1005' THEN ARRAY['Pollen', 'Aspirin']
  WHEN 'pat-1009' THEN ARRAY['Lactose']
  ELSE p.allergies
END
WHERE (p.allergies IS NULL OR cardinality(p.allergies) = 0)
  AND p.custom_id IN ('pat-101', 'pat-102', 'pat-176', 'pat-1002', 'pat-1005', 'pat-1009');

-- 5. Populate chronic_conditions selectively (not every patient has chronic conditions)
UPDATE public.patients p
SET chronic_conditions = CASE p.custom_id
  WHEN 'pat-101' THEN ARRAY['Hypertension (Stage 1)']
  WHEN 'pat-102' THEN ARRAY['PCOS']
  WHEN 'pat-220' THEN ARRAY['Type 2 Diabetes']
  WHEN 'pat-176' THEN ARRAY['Migraine']
  WHEN 'pat-1003' THEN ARRAY['Mild Asthma']
  WHEN 'pat-1006' THEN ARRAY['Hypothyroidism']
  ELSE p.chronic_conditions
END
WHERE (p.chronic_conditions IS NULL OR cardinality(p.chronic_conditions) = 0)
  AND p.custom_id IN ('pat-101', 'pat-102', 'pat-220', 'pat-176', 'pat-1003', 'pat-1006');

-- 6. Ensure new regular patient signups start with non-null gender, blood_group, and BD address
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
