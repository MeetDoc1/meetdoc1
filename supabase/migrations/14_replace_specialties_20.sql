-- ============================================================================
-- MeetDoc — Migration 14: Replace Medical Specialties with 20 Canonical Specialties
-- Architecture: Idempotent PostgreSQL Migration
-- Purpose:
--   1. Upserts the 20 canonical specialties into public.specialties.
--   2. Remaps existing public.doctors and public.doctor_applications rows from
--      legacy specialty names to the corresponding new specialty + specialty_id + specialty_bn.
--   3. Removes the replaced legacy rows from public.specialties.
-- ============================================================================

BEGIN;

-- 1. Upsert all 20 canonical specialties cleanly (preserving Neurology UUID if already seeded)
INSERT INTO public.specialties (name, name_bn, description, icon, popular, active)
VALUES
  ('Cardiology', 'হৃদরোগ (কার্ডিওলজি)', 'Cardiovascular evaluation, hypertension control, ECG review, and preventive heart care.', 'HeartPulseIcon', true, true),
  ('Dermatology', 'চর্ম ও ত্বক রোগ (ডার্মাটোলজি)', 'Clinical dermatology, acne, eczema, psoriasis, and skin allergy diagnostics.', 'SparklesIcon', true, true),
  ('Urology', 'ইউরোলজি', 'Urinary tract, kidney stone, bladder, and prostate specialist consultations.', 'StethoscopeIcon', false, true),
  ('Neurology', 'স্নায়ুরোগ (নিউরোলজি)', 'Migraine, headache, neuropathy, seizure, and stroke follow-up consultations.', 'VideoIcon', true, true),
  ('Orthopedics', 'অর্থোপেডিক্স ও হাড়ের রোগ', 'Bone, joint, spine, sports injury, and musculoskeletal specialist care.', 'ShieldCheckIcon', true, true),
  ('Gynecology & Obstetrics', 'স্ত্রীরোগ ও প্রসূতিবিদ্যা', 'Women’s reproductive health, maternal care, PCOS, and prenatal consultation.', 'ShieldCheckIcon', true, true),
  ('Pediatrics', 'শিশু রোগ (পেডিয়াট্রিক্স)', 'Pediatric medicine, newborn wellness, childhood infections, and growth tracking.', 'HeartPulseIcon', true, true),
  ('Ophthalmology', 'চক্ষু রোগ (অফথালমোলজি)', 'Eye care, vision issues, conjunctivitis, cataract screening, and ocular health.', 'VideoIcon', false, true),
  ('ENT (Otolaryngology)', 'নাক, কান ও গলা (ইএনটি)', 'Ear, nose, throat, sinusitis, tonsillitis, and allergy specialist care.', 'StethoscopeIcon', false, true),
  ('Gastroenterology', 'পরিপাকতন্ত্র (গ্যাস্ট্রোএন্টারোলজি)', 'Digestive health, acid reflux, gastritis, liver, and abdominal care.', 'PrescriptionIcon', false, true),
  ('Endocrinology', 'হরমোন ও ডায়াবেটিস (এন্ডোক্রাইনোলজি)', 'Diabetes, thyroid disorders, hormonal balance, and metabolic care.', 'PrescriptionIcon', false, true),
  ('Nephrology', 'কিডনি রোগ (নেফ্রোলজি)', 'Kidney function, chronic kidney disease, electrolyte balance, and hypertension care.', 'StethoscopeIcon', false, true),
  ('Pulmonology', 'বক্ষব্যাধি ও শ্বাসতন্ত্র (পালমোনোলজি)', 'Asthma, chronic cough, bronchitis, respiratory infections, and lung health.', 'HeartPulseIcon', false, true),
  ('Psychiatry', 'মানসিক স্বাস্থ্য (সাইকিয়াট্রি)', 'Psychiatric evaluation, anxiety, depression, insomnia, and behavioral health.', 'UserIcon', true, true),
  ('Oncology', 'ক্যান্সার চিকিৎসা (অনকোলজি)', 'Cancer screening guidance, oncology second opinions, and supportive care.', 'ShieldCheckIcon', false, true),
  ('Dentistry', 'দন্ত চিকিৎসা (ডেন্টিস্ট্রি)', 'Dental pain, oral infections, gum health, and preventive dental guidance.', 'SparklesIcon', false, true),
  ('General Medicine', 'সাধারণ চিকিৎসা (জেনারেল মেডিসিন)', 'Primary care consultations, acute fevers, chronic disease management, and triage.', 'StethoscopeIcon', true, true),
  ('General Surgery', 'সাধারণ সার্জারি', 'Surgical evaluation, post-operative follow-up, hernia, and wound care.', 'StethoscopeIcon', false, true),
  ('Rheumatology', 'বাত ও জয়েন্ট রোগ (রিউমাটোলজি)', 'Autoimmune arthritis, joint inflammation, lupus, and musculoskeletal pain care.', 'ShieldCheckIcon', false, true),
  ('Radiology', 'রেডিওলজি ও ইমেজিং', 'Diagnostic imaging review (X-ray, CT, MRI, ultrasound) and second opinions.', 'VideoIcon', false, true)
ON CONFLICT (name) DO UPDATE SET
  name_bn = EXCLUDED.name_bn,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  popular = EXCLUDED.popular,
  active = true;

-- 2. Map legacy specialty names on existing doctors to the 20 new canonical specialties
WITH mapped_doctors AS (
  SELECT
    d.id,
    CASE lower(trim(COALESCE(d.specialty, '')))
      WHEN 'family medicine & primary care' THEN 'General Medicine'
      WHEN 'family medicine' THEN 'General Medicine'
      WHEN 'primary care' THEN 'General Medicine'
      WHEN 'medicine' THEN 'General Medicine'
      WHEN 'internal medicine' THEN 'General Medicine'
      WHEN 'urgent care & infections' THEN 'General Medicine'
      WHEN 'urgent care' THEN 'General Medicine'
      WHEN 'pediatrics (child health)' THEN 'Pediatrics'
      WHEN 'pediatrics' THEN 'Pediatrics'
      WHEN 'dermatology & skin care' THEN 'Dermatology'
      WHEN 'dermatology' THEN 'Dermatology'
      WHEN 'mental health & therapy' THEN 'Psychiatry'
      WHEN 'mental health' THEN 'Psychiatry'
      WHEN 'psychiatry' THEN 'Psychiatry'
      WHEN 'cardiology & heart health' THEN 'Cardiology'
      WHEN 'cardiology' THEN 'Cardiology'
      WHEN 'women’s health & ob-gyn' THEN 'Gynecology & Obstetrics'
      WHEN 'women''s health & ob-gyn' THEN 'Gynecology & Obstetrics'
      WHEN 'women''s health' THEN 'Gynecology & Obstetrics'
      WHEN 'women’s health' THEN 'Gynecology & Obstetrics'
      WHEN 'gynecology' THEN 'Gynecology & Obstetrics'
      WHEN 'gynecology & obstetrics' THEN 'Gynecology & Obstetrics'
      WHEN 'obstetrics & gynecology' THEN 'Gynecology & Obstetrics'
      WHEN 'urology' THEN 'Urology'
      WHEN 'neurology' THEN 'Neurology'
      WHEN 'orthopedics' THEN 'Orthopedics'
      WHEN 'ophthalmology' THEN 'Ophthalmology'
      WHEN 'ent' THEN 'ENT (Otolaryngology)'
      WHEN 'ent (otolaryngology)' THEN 'ENT (Otolaryngology)'
      WHEN 'otolaryngology' THEN 'ENT (Otolaryngology)'
      WHEN 'gastroenterology' THEN 'Gastroenterology'
      WHEN 'endocrinology' THEN 'Endocrinology'
      WHEN 'nephrology' THEN 'Nephrology'
      WHEN 'pulmonology' THEN 'Pulmonology'
      WHEN 'oncology' THEN 'Oncology'
      WHEN 'dental' THEN 'Dentistry'
      WHEN 'dentistry' THEN 'Dentistry'
      WHEN 'general medicine' THEN 'General Medicine'
      WHEN 'general surgery' THEN 'General Surgery'
      WHEN 'rheumatology' THEN 'Rheumatology'
      WHEN 'radiology' THEN 'Radiology'
      ELSE 'General Medicine'
    END AS target_name
  FROM public.doctors d
)
UPDATE public.doctors d
SET
  specialty = s.name,
  specialty_bn = s.name_bn,
  specialty_id = s.id
FROM mapped_doctors md
JOIN public.specialties s ON s.name = md.target_name
WHERE d.id = md.id;

-- 3. Map legacy specialty names on existing doctor_applications (if table exists)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'doctor_applications'
  ) THEN
    UPDATE public.doctor_applications a
    SET specialty = CASE lower(trim(COALESCE(a.specialty, '')))
      WHEN 'family medicine & primary care' THEN 'General Medicine'
      WHEN 'family medicine' THEN 'General Medicine'
      WHEN 'primary care' THEN 'General Medicine'
      WHEN 'medicine' THEN 'General Medicine'
      WHEN 'internal medicine' THEN 'General Medicine'
      WHEN 'urgent care & infections' THEN 'General Medicine'
      WHEN 'urgent care' THEN 'General Medicine'
      WHEN 'pediatrics (child health)' THEN 'Pediatrics'
      WHEN 'pediatrics' THEN 'Pediatrics'
      WHEN 'dermatology & skin care' THEN 'Dermatology'
      WHEN 'dermatology' THEN 'Dermatology'
      WHEN 'mental health & therapy' THEN 'Psychiatry'
      WHEN 'mental health' THEN 'Psychiatry'
      WHEN 'psychiatry' THEN 'Psychiatry'
      WHEN 'cardiology & heart health' THEN 'Cardiology'
      WHEN 'cardiology' THEN 'Cardiology'
      WHEN 'women’s health & ob-gyn' THEN 'Gynecology & Obstetrics'
      WHEN 'women''s health & ob-gyn' THEN 'Gynecology & Obstetrics'
      WHEN 'women''s health' THEN 'Gynecology & Obstetrics'
      WHEN 'women’s health' THEN 'Gynecology & Obstetrics'
      WHEN 'gynecology' THEN 'Gynecology & Obstetrics'
      WHEN 'gynecology & obstetrics' THEN 'Gynecology & Obstetrics'
      WHEN 'obstetrics & gynecology' THEN 'Gynecology & Obstetrics'
      WHEN 'urology' THEN 'Urology'
      WHEN 'neurology' THEN 'Neurology'
      WHEN 'orthopedics' THEN 'Orthopedics'
      WHEN 'ophthalmology' THEN 'Ophthalmology'
      WHEN 'ent' THEN 'ENT (Otolaryngology)'
      WHEN 'ent (otolaryngology)' THEN 'ENT (Otolaryngology)'
      WHEN 'otolaryngology' THEN 'ENT (Otolaryngology)'
      WHEN 'gastroenterology' THEN 'Gastroenterology'
      WHEN 'endocrinology' THEN 'Endocrinology'
      WHEN 'nephrology' THEN 'Nephrology'
      WHEN 'pulmonology' THEN 'Pulmonology'
      WHEN 'oncology' THEN 'Oncology'
      WHEN 'dental' THEN 'Dentistry'
      WHEN 'dentistry' THEN 'Dentistry'
      WHEN 'general medicine' THEN 'General Medicine'
      WHEN 'general surgery' THEN 'General Surgery'
      WHEN 'rheumatology' THEN 'Rheumatology'
      WHEN 'radiology' THEN 'Radiology'
      ELSE 'General Medicine'
    END;
  END IF;
END $$;

-- 4. Remove all replaced legacy specialties so ONLY the 20 new specialties remain
DELETE FROM public.specialties
WHERE name NOT IN (
  'Cardiology',
  'Dermatology',
  'Urology',
  'Neurology',
  'Orthopedics',
  'Gynecology & Obstetrics',
  'Pediatrics',
  'Ophthalmology',
  'ENT (Otolaryngology)',
  'Gastroenterology',
  'Endocrinology',
  'Nephrology',
  'Pulmonology',
  'Psychiatry',
  'Oncology',
  'Dentistry',
  'General Medicine',
  'General Surgery',
  'Rheumatology',
  'Radiology'
);

COMMIT;
