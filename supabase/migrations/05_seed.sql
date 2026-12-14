-- ============================================================================
-- MeetDoc — Migration 05: Seed Data & Demonstration Records
-- Architecture: Supabase PostgreSQL (Dynamic ID Resolution, Safe Re-runnable, Bilingual)
-- Dependency: Requires Demo Auth accounts provisioned first via:
--             SELECT public.provision_demo_accounts('YourSecurePassword');
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Seed Medical Specialties (20 Canonical Specialties)
-- ----------------------------------------------------------------------------
INSERT INTO public.specialties (id, name, name_bn, description, icon, popular, active)
VALUES
  ('11111111-0000-0000-0000-000000000001', 'Cardiology', 'হৃদরোগ (কার্ডিওলজি)', 'Cardiovascular evaluation, hypertension control, ECG review, and preventive heart care.', 'HeartPulseIcon', true, true),
  ('11111111-0000-0000-0000-000000000002', 'Dermatology', 'চর্ম ও ত্বক রোগ (ডার্মাটোলজি)', 'Clinical dermatology, acne, eczema, psoriasis, and skin allergy diagnostics.', 'SparklesIcon', true, true),
  ('11111111-0000-0000-0000-000000000003', 'Urology', 'ইউরোলজি', 'Urinary tract, kidney stone, bladder, and prostate specialist consultations.', 'StethoscopeIcon', false, true),
  ('11111111-0000-0000-0000-000000000004', 'Neurology', 'স্নায়ুরোগ (নিউরোলজি)', 'Migraine, headache, neuropathy, seizure, and stroke follow-up consultations.', 'VideoIcon', true, true),
  ('11111111-0000-0000-0000-000000000005', 'Orthopedics', 'অর্থোপেডিক্স ও হাড়ের রোগ', 'Bone, joint, spine, sports injury, and musculoskeletal specialist care.', 'ShieldCheckIcon', true, true),
  ('11111111-0000-0000-0000-000000000006', 'Gynecology & Obstetrics', 'স্ত্রীরোগ ও প্রসূতিবিদ্যা', 'Women’s reproductive health, maternal care, PCOS, and prenatal consultation.', 'ShieldCheckIcon', true, true),
  ('11111111-0000-0000-0000-000000000007', 'Pediatrics', 'শিশু রোগ (পেডিয়াট্রিক্স)', 'Pediatric medicine, newborn wellness, childhood infections, and growth tracking.', 'HeartPulseIcon', true, true),
  ('11111111-0000-0000-0000-000000000008', 'Ophthalmology', 'চক্ষু রোগ (অফথালমোলজি)', 'Eye care, vision issues, conjunctivitis, cataract screening, and ocular health.', 'VideoIcon', false, true),
  ('11111111-0000-0000-0000-000000000009', 'ENT (Otolaryngology)', 'নাক, কান ও গলা (ইএনটি)', 'Ear, nose, throat, sinusitis, tonsillitis, and allergy specialist care.', 'StethoscopeIcon', false, true),
  ('11111111-0000-0000-0000-000000000010', 'Gastroenterology', 'পরিপাকতন্ত্র (গ্যাস্ট্রোএন্টারোলজি)', 'Digestive health, acid reflux, gastritis, liver, and abdominal care.', 'PrescriptionIcon', false, true),
  ('11111111-0000-0000-0000-000000000011', 'Endocrinology', 'হরমোন ও ডায়াবেটিস (এন্ডোক্রাইনোলজি)', 'Diabetes, thyroid disorders, hormonal balance, and metabolic care.', 'PrescriptionIcon', false, true),
  ('11111111-0000-0000-0000-000000000012', 'Nephrology', 'কিডনি রোগ (নেফ্রোলজি)', 'Kidney function, chronic kidney disease, electrolyte balance, and hypertension care.', 'StethoscopeIcon', false, true),
  ('11111111-0000-0000-0000-000000000013', 'Pulmonology', 'বক্ষব্যাধি ও শ্বাসতন্ত্র (পালমোনোলজি)', 'Asthma, chronic cough, bronchitis, respiratory infections, and lung health.', 'HeartPulseIcon', false, true),
  ('11111111-0000-0000-0000-000000000014', 'Psychiatry', 'মানসিক স্বাস্থ্য (সাইকিয়াট্রি)', 'Psychiatric evaluation, anxiety, depression, insomnia, and behavioral health.', 'UserIcon', true, true),
  ('11111111-0000-0000-0000-000000000015', 'Oncology', 'ক্যান্সার চিকিৎসা (অনকোলজি)', 'Cancer screening guidance, oncology second opinions, and supportive care.', 'ShieldCheckIcon', false, true),
  ('11111111-0000-0000-0000-000000000016', 'Dentistry', 'দন্ত চিকিৎসা (ডেন্টিস্ট্রি)', 'Dental pain, oral infections, gum health, and preventive dental guidance.', 'SparklesIcon', false, true),
  ('11111111-0000-0000-0000-000000000017', 'General Medicine', 'সাধারণ চিকিৎসা (জেনারেল মেডিসিন)', 'Primary care consultations, acute fevers, chronic disease management, and triage.', 'StethoscopeIcon', true, true),
  ('11111111-0000-0000-0000-000000000018', 'General Surgery', 'সাধারণ সার্জারি', 'Surgical evaluation, post-operative follow-up, hernia, and wound care.', 'StethoscopeIcon', false, true),
  ('11111111-0000-0000-0000-000000000019', 'Rheumatology', 'বাত ও জয়েন্ট রোগ (রিউমাটোলজি)', 'Autoimmune arthritis, joint inflammation, lupus, and musculoskeletal pain care.', 'ShieldCheckIcon', false, true),
  ('11111111-0000-0000-0000-000000000020', 'Radiology', 'রেডিওলজি ও ইমেজিং', 'Diagnostic imaging review (X-ray, CT, MRI, ultrasound) and second opinions.', 'VideoIcon', false, true)
ON CONFLICT (name) DO UPDATE SET
  name_bn = EXCLUDED.name_bn,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  popular = EXCLUDED.popular,
  active = true;

-- ----------------------------------------------------------------------------
-- 2. Seed Clinical Entities with Dynamic Auth User ID Resolution
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  -- Resolved Auth/Profile User IDs
  v_pat1_user_id uuid;
  v_pat2_user_id uuid;
  v_pat3_user_id uuid;
  v_pat4_user_id uuid;
  v_doc1_user_id uuid;
  v_doc2_user_id uuid;
  v_doc3_user_id uuid;
  v_doc4_user_id uuid;
  v_doc5_user_id uuid;
  v_admin_user_id uuid;

  -- Resolved Relational Table Primary Keys
  v_pat1_id uuid;
  v_pat2_id uuid;
  v_doc1_id uuid;
  v_doc3_id uuid;
  v_apt1_id uuid;
  v_apt2_id uuid;
  v_apt3_id uuid;
BEGIN
  -- Verify that demo accounts have been provisioned in auth.users
  SELECT id INTO v_pat1_user_id FROM public.profiles WHERE email = 'patient.demo@meetdoc.com.bd';
  SELECT id INTO v_doc1_user_id FROM public.profiles WHERE email = 'doctor.demo@meetdoc.com.bd';
  SELECT id INTO v_admin_user_id FROM public.profiles WHERE email = 'admin.demo@meetdoc.com.bd';

  IF v_pat1_user_id IS NULL OR v_doc1_user_id IS NULL OR v_admin_user_id IS NULL THEN
    RAISE EXCEPTION 'Demo accounts not found in auth.users / profiles. Please run: SELECT public.provision_demo_accounts(''YourSecurePassword''); before running 05_seed.sql.';
  END IF;

  -- Resolve additional doctor and patient profile user IDs
  SELECT id INTO v_doc2_user_id FROM public.profiles WHERE email = 'dr.nusrat@meetdoc.com.bd';
  SELECT id INTO v_doc3_user_id FROM public.profiles WHERE email = 'dr.tariq@meetdoc.com.bd';
  SELECT id INTO v_doc4_user_id FROM public.profiles WHERE email = 'dr.sadia@meetdoc.com.bd';
  SELECT id INTO v_doc5_user_id FROM public.profiles WHERE email = 'dr.michael@meetdoc.com.bd';

  SELECT id INTO v_pat2_user_id FROM public.profiles WHERE email = 'fahmida.akter@example.com';
  SELECT id INTO v_pat3_user_id FROM public.profiles WHERE email = 'tanvir.hasan@example.com';
  SELECT id INTO v_pat4_user_id FROM public.profiles WHERE email = 'shamima.nasrin@example.com';

  -- --------------------------------------------------------------------------
  -- A. Seed Patients (Clinical Details)
  -- --------------------------------------------------------------------------
  INSERT INTO public.patients (user_id, custom_id, age, gender, blood_group, address, emergency_contact, allergies, chronic_conditions)
  VALUES
    (v_pat1_user_id, 'pat-101', 34, 'male', 'B+', 'House 42, Road 11, Banani, Dhaka-1213', '{"name": "Farzana Rahman", "relationship": "Spouse", "phone": "+880 1715-998877"}'::jsonb, ARRAY['Penicillin', 'Dust mite'], ARRAY['Hypertension (Stage 1)'])
  ON CONFLICT (user_id) DO UPDATE SET
    custom_id = EXCLUDED.custom_id,
    blood_group = EXCLUDED.blood_group,
    address = EXCLUDED.address
  RETURNING id INTO v_pat1_id;

  IF v_pat2_user_id IS NOT NULL THEN
    INSERT INTO public.patients (user_id, custom_id, age, gender, blood_group, address, emergency_contact, allergies, chronic_conditions)
    VALUES
      (v_pat2_user_id, 'pat-102', 28, 'female', 'O+', 'Sector 4, Uttara, Dhaka-1230', '{"name": "Mohammad Kabir", "relationship": "Brother", "phone": "+880 1811-223344"}'::jsonb, ARRAY['Sulfa drugs'], ARRAY['PCOS'])
    ON CONFLICT (user_id) DO UPDATE SET custom_id = EXCLUDED.custom_id
    RETURNING id INTO v_pat2_id;
  END IF;

  IF v_pat3_user_id IS NOT NULL THEN
    INSERT INTO public.patients (user_id, custom_id, age, gender, blood_group, address, emergency_contact, allergies, chronic_conditions)
    VALUES
      (v_pat3_user_id, 'pat-103', 42, 'male', 'A+', 'Dhanmondi 27, Dhaka-1209', '{"name": "Nasrin Sultana", "relationship": "Spouse", "phone": "+880 1918-334455"}'::jsonb, ARRAY[]::text[], ARRAY['Type 2 Diabetes'])
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  IF v_pat4_user_id IS NOT NULL THEN
    INSERT INTO public.patients (user_id, custom_id, age, gender, blood_group, address, emergency_contact, allergies, chronic_conditions)
    VALUES
      (v_pat4_user_id, 'pat-104', 31, 'female', 'AB+', 'Mirpur DOHS, Dhaka-1216', '{"name": "Dr. Tarique Nasrin", "relationship": "Father", "phone": "+880 1618-889900"}'::jsonb, ARRAY['NSAIDs (Ibuprofen)'], ARRAY['Migraine'])
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  -- --------------------------------------------------------------------------
  -- B. Seed Doctors (Practice Credentials & Fees)
  -- --------------------------------------------------------------------------
  -- Doctor 1: Dr. Rafiqul Islam (doc-001)
  INSERT INTO public.doctors (
    user_id, custom_id, degrees, specialty_id, specialty, specialty_bn,
    experience_years, affiliation, affiliation_bn, rating, review_count,
    consultation_fee, is_online, is_verified, status, bmdc_reg_number, gender, about, about_bn
  ) VALUES (
    v_doc1_user_id, 'doc-001',
    'MBBS, FCPS (Medicine), MD (Internal Medicine)',
    '11111111-0000-0000-0000-000000000017', 'General Medicine', 'সাধারণ চিকিৎসা (জেনারেল মেডিসিন)',
    14, 'Dhaka Medical College & Hospital', 'ঢাকা মেডিকেল কলেজ হাসপাতাল', 4.90, 384,
    800, true, true, 'active', 'A-45892', 'male',
    'Senior consultant in general medicine and lifestyle disease prevention with extensive experience in outpatient telehealth and chronic condition management.',
    'সাধারণ চিকিৎসা এবং লাইফস্টাইল রোগ প্রতিরোধে অভিজ্ঞ সিনিয়র কনসালট্যান্ট। টেলিহেলথ ও দীর্ঘমেয়াদী স্বাস্থ্য ব্যবস্থাপনায় পারদর্শী।'
  ) ON CONFLICT (user_id) DO UPDATE SET
    degrees = EXCLUDED.degrees,
    specialty = EXCLUDED.specialty,
    consultation_fee = EXCLUDED.consultation_fee,
    is_verified = true,
    status = 'active'
  RETURNING id INTO v_doc1_id;

  -- Doctor 2: Dr. Nusrat Jahan (doc-002)
  IF v_doc2_user_id IS NOT NULL THEN
    INSERT INTO public.doctors (
      user_id, custom_id, degrees, specialty_id, specialty, specialty_bn,
      experience_years, affiliation, affiliation_bn, rating, review_count,
      consultation_fee, is_online, is_verified, status, bmdc_reg_number, gender, about, about_bn
    ) VALUES (
      v_doc2_user_id, 'doc-002',
      'MBBS, DCH, MRCPCH (UK)',
      '11111111-0000-0000-0000-000000000007', 'Pediatrics', 'শিশু রোগ (পেডিয়াট্রিক্স)',
      11, 'Bangabandhu Sheikh Mujib Medical University (BSMMU)', 'বঙ্গবন্ধু শেখ মুজিব মেডিকেল বিশ্ববিদ্যালয় (বিএসএমএমইউ)', 4.95, 520,
      1000, true, true, 'active', 'A-51204', 'female',
      'Compassionate pediatrician specializing in childhood infections, allergy management, neonatal care, and developmental wellness.',
      'শিশুরোগ, অ্যালার্জি, নবজাতকের যত্ন ও শিশু বিকাশ বিষয়ক অভিজ্ঞ ও যত্নশীল শিশু বিশেষজ্ঞ।'
    ) ON CONFLICT (user_id) DO UPDATE SET is_verified = true, status = 'active';
  END IF;

  -- Doctor 3: Dr. Tariq Ahmed (doc-003)
  IF v_doc3_user_id IS NOT NULL THEN
    INSERT INTO public.doctors (
      user_id, custom_id, degrees, specialty_id, specialty, specialty_bn,
      experience_years, affiliation, affiliation_bn, rating, review_count,
      consultation_fee, is_online, is_verified, status, bmdc_reg_number, gender, about, about_bn
    ) VALUES (
      v_doc3_user_id, 'doc-003',
      'MBBS, DDV, FCPS (Dermatology)',
      '11111111-0000-0000-0000-000000000002', 'Dermatology', 'চর্ম ও ত্বক রোগ (ডার্মাটোলজি)',
      16, 'Apollo Health Center & Laser Institute, Dhaka', 'অ্যাপোলো হেলথ সেন্টার অ্যান্ড লেজার ইনস্টিটিউট, ঢাকা', 4.88, 295,
      900, false, true, 'active', 'A-38719', 'male',
      'Expert dermatologist focusing on acne therapy, eczema, psoriasis, autoimmune skin disorders, and tele-dermatology assessments.',
      'ব্রণ, একজিমা, সোরিয়াসিস এবং বিভিন্ন ত্বকের জটিল সমস্যায় অভিজ্ঞ চর্ম ও এলার্জি রোগ বিশেষজ্ঞ।'
    ) ON CONFLICT (user_id) DO UPDATE SET is_verified = true, status = 'active'
    RETURNING id INTO v_doc3_id;
  END IF;

  -- Doctor 4: Dr. Sadia Rahman (doc-004)
  IF v_doc4_user_id IS NOT NULL THEN
    INSERT INTO public.doctors (
      user_id, custom_id, degrees, specialty_id, specialty, specialty_bn,
      experience_years, affiliation, affiliation_bn, rating, review_count,
      consultation_fee, is_online, is_verified, status, bmdc_reg_number, gender, about, about_bn
    ) VALUES (
      v_doc4_user_id, 'doc-004',
      'MBBS, M.Phil (Psychiatry), MACP',
      '11111111-0000-0000-0000-000000000014', 'Psychiatry', 'মানসিক স্বাস্থ্য (সাইকিয়াট্রি)',
      9, 'National Institute of Mental Health (NIMH), Dhaka', 'জাতীয় মানসিক স্বাস্থ্য ইনস্টিটিউট, ঢাকা', 4.92, 410,
      1200, true, true, 'active', 'A-60412', 'female',
      'Empathetic psychiatrist and psychotherapist experienced in adult depressive disorders, cognitive reframing, and stress management.',
      'উদ্বেগ, হতাশা, স্ট্রেস ও অনিদ্রা নিরাময়ে অভিজ্ঞ সাইকিয়াট্রিস্ট ও সাইকোথেরাপিস্ট।'
    ) ON CONFLICT (user_id) DO UPDATE SET is_verified = true, status = 'active';
  END IF;

  -- Doctor 5: Dr. Michael Vance (doc-005)
  IF v_doc5_user_id IS NOT NULL THEN
    INSERT INTO public.doctors (
      user_id, custom_id, degrees, specialty_id, specialty, specialty_bn,
      experience_years, affiliation, affiliation_bn, rating, review_count,
      consultation_fee, is_online, is_verified, status, bmdc_reg_number, gender, about, about_bn
    ) VALUES (
      v_doc5_user_id, 'doc-005',
      'MBBS, MD (Cardiology), FACC',
      '11111111-0000-0000-0000-000000000001', 'Cardiology', 'হৃদরোগ (কার্ডিওলজি)',
      18, 'National Heart Foundation Hospital & Research Institute', 'ন্যাশনাল হার্ট ফাউন্ডেশন হসপিটাল অ্যান্ড রিসার্চ ইনস্টিটিউট', 4.96, 615,
      1500, true, true, 'active', 'A-29401', 'male',
      'Distinguished clinical cardiologist providing telehealth monitoring for ischemic heart disease, post-angioplasty care, and lipid disorders.',
      'হৃদরোগ, উচ্চ রক্তচাপ এবং এনজিওপ্লাস্টি পরবর্তী চিকিৎসায় আন্তর্জাতিকভাবে অভিজ্ঞ কনসালট্যান্ট কার্ডিওলজিস্ট।'
    ) ON CONFLICT (user_id) DO UPDATE SET is_verified = true, status = 'active';
  END IF;

  -- --------------------------------------------------------------------------
  -- C. Seed Doctor Schedules (Multi-Interval Weekly Availability, 20-min Slots)
  -- --------------------------------------------------------------------------
  INSERT INTO public.doctor_schedules (doctor_id, day_of_week, is_available, slot_duration_minutes, intervals)
  VALUES
    (v_doc1_id, 'Monday', true, 20, '[{"startTime": "10:00", "endTime": "13:00"}, {"startTime": "17:00", "endTime": "19:00"}, {"startTime": "20:30", "endTime": "21:30"}]'::jsonb),
    (v_doc1_id, 'Tuesday', true, 20, '[{"startTime": "18:30", "endTime": "19:30"}, {"startTime": "20:00", "endTime": "21:30"}]'::jsonb),
    (v_doc1_id, 'Wednesday', true, 20, '[{"startTime": "09:00", "endTime": "13:00"}, {"startTime": "14:30", "endTime": "18:00"}]'::jsonb),
    (v_doc1_id, 'Thursday', true, 20, '[{"startTime": "09:00", "endTime": "12:00"}, {"startTime": "15:00", "endTime": "19:00"}]'::jsonb),
    (v_doc1_id, 'Friday', false, 20, '[]'::jsonb),
    (v_doc1_id, 'Saturday', true, 20, '[{"startTime": "10:00", "endTime": "14:00"}, {"startTime": "16:00", "endTime": "20:00"}]'::jsonb),
    (v_doc1_id, 'Sunday', true, 20, '[{"startTime": "10:00", "endTime": "14:00"}, {"startTime": "17:00", "endTime": "21:00"}]'::jsonb)
  ON CONFLICT (doctor_id, day_of_week) DO UPDATE SET
    intervals = EXCLUDED.intervals,
    is_available = EXCLUDED.is_available;

  -- --------------------------------------------------------------------------
  -- D. Seed Blackout Dates
  -- --------------------------------------------------------------------------
  INSERT INTO public.blackout_dates (doctor_id, date, reason, reason_bn)
  VALUES
    (v_doc1_id, (CURRENT_DATE + interval '5 days')::date, 'BMDC Annual Clinical Conference', 'বিএমডিসি বার্ষিক ক্লিনিক্যাল সম্মেলন'),
    (v_doc1_id, (CURRENT_DATE + interval '12 days')::date, 'Personal Family Leave', 'ব্যক্তিগত পারিবারিক ছুটি')
  ON CONFLICT (doctor_id, date) DO NOTHING;

  -- --------------------------------------------------------------------------
  -- E. Seed Appointments & Financial Ledger
  -- --------------------------------------------------------------------------
  -- Appointment 1: Tomorrow 10:00 (Upcoming)
  INSERT INTO public.appointments (
    custom_id, patient_id, doctor_id, appointment_date, start_time, end_time,
    duration_minutes, consultation_fee, doctor_share, platform_fee, status, payment_status,
    reason_for_visit, symptoms, meeting_room_id
  ) VALUES (
    'APT-8401', v_pat1_id, v_doc1_id,
    (CURRENT_DATE + interval '1 day')::date, '10:00:00', '10:20:00',
    20, 800, 600, 200, 'UPCOMING', 'PAID',
    'Persistent fatigue, morning headaches and blood pressure review',
    ARRAY['Fatigue', 'Headache', 'Dizziness'],
    'meetdoc-apt-8401'
  ) ON CONFLICT (custom_id) DO UPDATE SET
    appointment_date = EXCLUDED.appointment_date,
    start_time = EXCLUDED.start_time,
    end_time = EXCLUDED.end_time
  RETURNING id INTO v_apt1_id;

  IF v_apt1_id IS NULL THEN
    SELECT id INTO v_apt1_id FROM public.appointments WHERE custom_id = 'APT-8401';
  END IF;

  INSERT INTO public.payments_and_refunds (
    custom_id, appointment_id, patient_id, doctor_id, event_type, amount,
    doctor_share, platform_fee, payment_method, status
  ) VALUES (
    'TXN-901', v_apt1_id, v_pat1_id, v_doc1_id,
    'INITIAL_BOOKING', 800, 600, 200, 'bKash', 'PAID'
  ) ON CONFLICT (custom_id) DO NOTHING;

  -- Appointment 2: Tomorrow 11:00 (Upcoming, Patient 2)
  IF v_pat2_id IS NOT NULL THEN
    INSERT INTO public.appointments (
      custom_id, patient_id, doctor_id, appointment_date, start_time, end_time,
      duration_minutes, consultation_fee, doctor_share, platform_fee, status, payment_status,
      reason_for_visit, symptoms, meeting_room_id
    ) VALUES (
      'APT-8402', v_pat2_id, v_doc1_id,
      (CURRENT_DATE + interval '1 day')::date, '11:00:00', '11:20:00',
      20, 800, 600, 200, 'UPCOMING', 'PAID',
      'Seasonal fever, sore throat and dry cough consultation',
      ARRAY['Fever', 'Sore Throat', 'Dry Cough'],
      'meetdoc-apt-8402'
    ) ON CONFLICT (custom_id) DO UPDATE SET
      appointment_date = EXCLUDED.appointment_date,
      start_time = EXCLUDED.start_time,
      end_time = EXCLUDED.end_time
    RETURNING id INTO v_apt2_id;

    IF v_apt2_id IS NULL THEN
      SELECT id INTO v_apt2_id FROM public.appointments WHERE custom_id = 'APT-8402';
    END IF;

    INSERT INTO public.payments_and_refunds (
      custom_id, appointment_id, patient_id, doctor_id, event_type, amount,
      doctor_share, platform_fee, payment_method, status
    ) VALUES (
      'TXN-902', v_apt2_id, v_pat2_id, v_doc1_id,
      'INITIAL_BOOKING', 800, 600, 200, 'Nagad', 'PAID'
    ) ON CONFLICT (custom_id) DO NOTHING;
  END IF;

  -- Appointment 3: Completed with Clinical Notes & Prescription (Dr. Tariq Ahmed)
  IF v_doc3_id IS NOT NULL THEN
    INSERT INTO public.appointments (
      custom_id, patient_id, doctor_id, appointment_date, start_time, end_time,
      duration_minutes, consultation_fee, doctor_share, platform_fee, status, payment_status,
      reason_for_visit, symptoms, meeting_room_id, clinical_notes, prescription
    ) VALUES (
      'APT-8390', v_pat1_id, v_doc3_id,
      (CURRENT_DATE - interval '3 days')::date, '16:00:00', '16:20:00',
      20, 900, 700, 200, 'COMPLETED', 'PAID',
      'Allergic skin rash on forearm with itching',
      ARRAY['Skin Rash', 'Itching'],
      'meetdoc-apt-8390',
      'Patient presented with erythematous pruritic patches on bilateral forearms. Consistent with contact dermatitis. Advised barrier protection and mild corticosteroid ointment.',
      jsonb_build_object(
        'diagnosis', 'Allergic Contact Dermatitis',
        'advice', 'Avoid harsh laundry detergents and scented moisturizers. Keep skin hydrated.',
        'followUpDate', (CURRENT_DATE + interval '11 days')::date,
        'medicines', jsonb_build_array(
          jsonb_build_object('name', 'Fexofenadine 120mg (Fexo)', 'dosage', '1 tablet', 'frequency', 'Once daily at night', 'duration', '7 days', 'instructions', 'Take after dinner', 'instructionsBn', 'রাতের খাবারের পরে ১টি ট্যাবলেট সেব্য'),
          jsonb_build_object('name', 'Hydrocortisone 1% Cream', 'dosage', 'Thin layer', 'frequency', 'Twice daily', 'duration', '5 days', 'instructions', 'Apply gently to affected skin after cleansing', 'instructionsBn', 'আক্রান্ত স্থানে দিনে দুইবার পাতলা করে লাগান')
        )
      )
    ) ON CONFLICT (custom_id) DO UPDATE SET status = 'COMPLETED'
    RETURNING id INTO v_apt3_id;

    IF v_apt3_id IS NULL THEN
      SELECT id INTO v_apt3_id FROM public.appointments WHERE custom_id = 'APT-8390';
    END IF;

    -- Review for completed appointment
    IF v_apt3_id IS NOT NULL THEN
      INSERT INTO public.reviews (custom_id, appointment_id, patient_id, doctor_id, rating, comment, comment_bn, status)
      VALUES (
        'rev-01', v_apt3_id, v_pat1_id, v_doc3_id,
        5,
        'Very patient and accurate diagnosis. The prescribed ointment relieved my dermatitis in 2 days.',
        'খুব ধৈর্যশীল এবং নির্ভুল রোগ নির্ণয়। মলম ব্যবহারের মাত্র ২ দিনের মধ্যে আরাম পেয়েছি।',
        'visible'
      ) ON CONFLICT (appointment_id) DO NOTHING;

      -- Medical record for completed appointment
      INSERT INTO public.medical_records (
        custom_id, patient_id, doctor_id, appointment_id, title, title_bn, type,
        doctor_name, file_name, file_size, interpretation
      ) VALUES (
        'REC-01', v_pat1_id, v_doc3_id, v_apt3_id,
        'E-Prescription — Allergic Contact Dermatitis',
        'ই-প্রেসক্রিপশন — অ্যালার্জিক কন্টাক্ট ডার্মাটাইটিস',
        'Prescription',
        'Dr. Tariq Ahmed',
        'prescription_apt-8390.pdf',
        '342 KB',
        jsonb_build_object(
          'summary', 'Electronic prescription for Acute Contact Dermatitis and pruritus relief.',
          'summaryBn', 'তীব্র কন্টাক্ট ডার্মাটাইটিস এবং চুলকানি নিরাময়ের জন্য ইলেকট্রনিক প্রেসক্রিপশন।',
          'findings', ARRAY['Skin redness and papules on bilateral forearms', 'Normal temperature, non-infected rash'],
          'medicines', jsonb_build_array(
            jsonb_build_object('name', 'Fexofenadine 120mg', 'dosage', '1 tab', 'frequency', 'Once daily at bedtime', 'instructions', 'Take with full glass of water.'),
            jsonb_build_object('name', 'Hydrocortisone 1% Topical Cream', 'dosage', 'Pea-sized amount', 'frequency', 'Twice daily for 5 days', 'instructions', 'Apply only to affected red skin area.')
          )
        )
      ) ON CONFLICT (custom_id) DO NOTHING;
    END IF;
  END IF;

  -- --------------------------------------------------------------------------
  -- F. Seed Sample Notifications (Deterministic IDs prevent duplication)
  -- --------------------------------------------------------------------------
  INSERT INTO public.notifications (id, recipient_role, recipient_id, title, title_bn, message, message_bn, category, link)
  VALUES
    (
      '55555555-0000-0000-0000-000000000001',
      'patient', v_pat1_user_id,
      'Appointment Confirmed', 'অ্যাপয়েন্টমেন্ট নিশ্চিত হয়েছে',
      'Your telehealth visit with Dr. Rafiqul Islam is confirmed for tomorrow at 10:00 AM.',
      'ডা. রফিকুল ইসলামের সাথে আগামীকাল সকাল ১০:০০ টায় আপনার টেলিহেলথ পরামর্শ নিশ্চিত করা হয়েছে।',
      'appointment', '/patient/appointments'
    ),
    (
      '55555555-0000-0000-0000-000000000002',
      'doctor', v_doc1_user_id,
      'Upcoming Consultation Reminder (24h)', 'আসন্ন সাক্ষাতকার অনুস্মারক (২৪ ঘণ্টা)',
      'You have scheduled consultations tomorrow starting at 10:00 AM.',
      'আগামীকাল সকাল ১০:০০ থেকে আপনার সাক্ষাতকার নির্ধারিত আছে।',
      'reminder', '/doctor/appointments'
    ),
    (
      '55555555-0000-0000-0000-000000000003',
      'admin', v_admin_user_id,
      'Doctor BMDC Credential Audit', 'ডাক্তার বিএমডিসি যাচাইকরণ নিরীক্ষা',
      'All active doctor licenses validated against the BMDC regulatory registry.',
      'সকল সক্রিয় চিকিৎসকের বিএমডিসি সনদ যাচাই সম্পন্ন হয়েছে।',
      'system', '/admin/doctors'
    )
  ON CONFLICT (id) DO NOTHING;

END $$;
