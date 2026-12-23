import type { SpecialtyItem } from '../types/models'

/**
 * Fallback list matching the 20 canonical specialties in `public.specialties`
 * (used only before Supabase data loads or when offline/mocked in tests).
 */
export const CANONICAL_SPECIALTIES: SpecialtyItem[] = [
  {
    id: '11111111-0000-0000-0000-000000000001',
    name: 'Cardiology',
    nameBn: 'হৃদরোগ (কার্ডিওলজি)',
    description: 'Cardiovascular evaluation, hypertension control, ECG review, and preventive heart care.',
    icon: 'HeartPulseIcon',
    popular: true,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000002',
    name: 'Dermatology',
    nameBn: 'চর্ম ও ত্বক রোগ (ডার্মাটোলজি)',
    description: 'Clinical dermatology, acne, eczema, psoriasis, and skin allergy diagnostics.',
    icon: 'SparklesIcon',
    popular: true,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000003',
    name: 'Urology',
    nameBn: 'ইউরোলজি',
    description: 'Urinary tract, kidney stone, bladder, and prostate specialist consultations.',
    icon: 'StethoscopeIcon',
    popular: false,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000004',
    name: 'Neurology',
    nameBn: 'স্নায়ুরোগ (নিউরোলজি)',
    description: 'Migraine, headache, neuropathy, seizure, and stroke follow-up consultations.',
    icon: 'VideoIcon',
    popular: true,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000005',
    name: 'Orthopedics',
    nameBn: 'অর্থোপেডিক্স ও হাড়ের রোগ',
    description: 'Bone, joint, spine, sports injury, and musculoskeletal specialist care.',
    icon: 'ShieldCheckIcon',
    popular: true,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000006',
    name: 'Gynecology & Obstetrics',
    nameBn: 'স্ত্রীরোগ ও প্রসূতিবিদ্যা',
    description: 'Women’s reproductive health, maternal care, PCOS, and prenatal consultation.',
    icon: 'ShieldCheckIcon',
    popular: true,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000007',
    name: 'Pediatrics',
    nameBn: 'শিশু রোগ (পেডিয়াট্রিক্স)',
    description: 'Pediatric medicine, newborn wellness, childhood infections, and growth tracking.',
    icon: 'HeartPulseIcon',
    popular: true,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000008',
    name: 'Ophthalmology',
    nameBn: 'চক্ষু রোগ (অফথালমোলজি)',
    description: 'Eye care, vision issues, conjunctivitis, cataract screening, and ocular health.',
    icon: 'VideoIcon',
    popular: false,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000009',
    name: 'ENT (Otolaryngology)',
    nameBn: 'নাক, কান ও গলা (ইএনটি)',
    description: 'Ear, nose, throat, sinusitis, tonsillitis, and allergy specialist care.',
    icon: 'StethoscopeIcon',
    popular: false,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000010',
    name: 'Gastroenterology',
    nameBn: 'পরিপাকতন্ত্র (গ্যাস্ট্রোএন্টারোলজি)',
    description: 'Digestive health, acid reflux, gastritis, liver, and abdominal care.',
    icon: 'PrescriptionIcon',
    popular: false,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000011',
    name: 'Endocrinology',
    nameBn: 'হরমোন ও ডায়াবেটিস (এন্ডোক্রাইনোলজি)',
    description: 'Diabetes, thyroid disorders, hormonal balance, and metabolic care.',
    icon: 'PrescriptionIcon',
    popular: false,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000012',
    name: 'Nephrology',
    nameBn: 'কিডনি রোগ (নেফ্রোলজি)',
    description: 'Kidney function, chronic kidney disease, electrolyte balance, and hypertension care.',
    icon: 'StethoscopeIcon',
    popular: false,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000013',
    name: 'Pulmonology',
    nameBn: 'বক্ষব্যাধি ও শ্বাসতন্ত্র (পালমোনোলজি)',
    description: 'Asthma, chronic cough, bronchitis, respiratory infections, and lung health.',
    icon: 'HeartPulseIcon',
    popular: false,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000014',
    name: 'Psychiatry',
    nameBn: 'মানসিক স্বাস্থ্য (সাইকিয়াট্রি)',
    description: 'Psychiatric evaluation, anxiety, depression, insomnia, and behavioral health.',
    icon: 'UserIcon',
    popular: true,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000015',
    name: 'Oncology',
    nameBn: 'ক্যান্সার চিকিৎসা (অনকোলজি)',
    description: 'Cancer screening guidance, oncology second opinions, and supportive care.',
    icon: 'ShieldCheckIcon',
    popular: false,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000016',
    name: 'Dentistry',
    nameBn: 'দন্ত চিকিৎসা (ডেন্টিস্ট্রি)',
    description: 'Dental pain, oral infections, gum health, and preventive dental guidance.',
    icon: 'SparklesIcon',
    popular: false,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000017',
    name: 'General Medicine',
    nameBn: 'সাধারণ চিকিৎসা (জেনারেল মেডিসিন)',
    description: 'Primary care consultations, acute fevers, chronic disease management, and triage.',
    icon: 'StethoscopeIcon',
    popular: true,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000018',
    name: 'General Surgery',
    nameBn: 'সাধারণ সার্জারি',
    description: 'Surgical evaluation, post-operative follow-up, hernia, and wound care.',
    icon: 'StethoscopeIcon',
    popular: false,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000019',
    name: 'Rheumatology',
    nameBn: 'বাত ও জয়েন্ট রোগ (রিউমাটোলজি)',
    description: 'Autoimmune arthritis, joint inflammation, lupus, and musculoskeletal pain care.',
    icon: 'ShieldCheckIcon',
    popular: false,
    active: true,
  },
  {
    id: '11111111-0000-0000-0000-000000000020',
    name: 'Radiology',
    nameBn: 'রেডিওলজি ও ইমেজিং',
    description: 'Diagnostic imaging review (X-ray, CT, MRI, ultrasound) and second opinions.',
    icon: 'VideoIcon',
    popular: false,
    active: true,
  },
]

const LEGACY_TO_CANONICAL: Record<string, string> = {
  'family medicine & primary care': 'General Medicine',
  'family medicine': 'General Medicine',
  'primary care': 'General Medicine',
  medicine: 'General Medicine',
  'internal medicine': 'General Medicine',
  'urgent care & infections': 'General Medicine',
  'urgent care': 'General Medicine',
  'pediatrics (child health)': 'Pediatrics',
  pediatrics: 'Pediatrics',
  'dermatology & skin care': 'Dermatology',
  dermatology: 'Dermatology',
  'mental health & therapy': 'Psychiatry',
  'mental health': 'Psychiatry',
  psychiatry: 'Psychiatry',
  'cardiology & heart health': 'Cardiology',
  cardiology: 'Cardiology',
  "women's health & ob-gyn": 'Gynecology & Obstetrics',
  'women’s health & ob-gyn': 'Gynecology & Obstetrics',
  "women's health": 'Gynecology & Obstetrics',
  'women’s health': 'Gynecology & Obstetrics',
  gynecology: 'Gynecology & Obstetrics',
  'gynecology & obstetrics': 'Gynecology & Obstetrics',
  'obstetrics & gynecology': 'Gynecology & Obstetrics',
  urology: 'Urology',
  neurology: 'Neurology',
  orthopedics: 'Orthopedics',
  ophthalmology: 'Ophthalmology',
  ent: 'ENT (Otolaryngology)',
  'ent (otolaryngology)': 'ENT (Otolaryngology)',
  otolaryngology: 'ENT (Otolaryngology)',
  gastroenterology: 'Gastroenterology',
  endocrinology: 'Endocrinology',
  nephrology: 'Nephrology',
  pulmonology: 'Pulmonology',
  oncology: 'Oncology',
  dental: 'Dentistry',
  dentistry: 'Dentistry',
  'general medicine': 'General Medicine',
  'general surgery': 'General Surgery',
  rheumatology: 'Rheumatology',
  radiology: 'Radiology',
}

const CANONICAL_BN_BY_NAME: Record<string, string> = Object.fromEntries(
  CANONICAL_SPECIALTIES.map((s) => [s.name.toLowerCase(), s.nameBn])
)

/** Map replaced/legacy specialty strings to their new canonical MeetDoc specialty name. */
export const normalizeSpecialtyName = (raw?: string | null): string => {
  const trimmed = (raw || '').trim()
  if (!trimmed) return 'General Medicine'
  return LEGACY_TO_CANONICAL[trimmed.toLowerCase()] || trimmed
}

/** Resolve the Bangla label for a canonical or legacy specialty string. */
export const normalizeSpecialtyNameBn = (rawName?: string | null, rawBn?: string | null): string => {
  const canonical = normalizeSpecialtyName(rawName)
  return CANONICAL_BN_BY_NAME[canonical.toLowerCase()] || (rawBn || '').trim() || canonical
}

/** Prefer specialties loaded from Supabase (`useApp().specialties`), falling back only if empty. */
export const resolveSpecialtyOptions = (supabaseSpecialties?: SpecialtyItem[]): SpecialtyItem[] => {
  if (!supabaseSpecialties || supabaseSpecialties.length === 0) {
    return CANONICAL_SPECIALTIES
  }

  const seen = new Set<string>()
  const resolved: SpecialtyItem[] = []
  for (const item of supabaseSpecialties) {
    if (item.active === false) continue
    const canonicalName = normalizeSpecialtyName(item.name)
    const key = canonicalName.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    resolved.push({
      ...item,
      name: canonicalName,
      nameBn: normalizeSpecialtyNameBn(canonicalName, item.nameBn),
    })
  }
  return resolved.length > 0 ? resolved : CANONICAL_SPECIALTIES
}

/**
 * Resolve Supabase specialties and ensure all 20 canonical specialties are present
 * (used by doctor onboarding/application selectors so the full 20-item list is always available).
 */
export const ensureAllCanonicalSpecialties = (supabaseSpecialties?: SpecialtyItem[]): SpecialtyItem[] => {
  const base = resolveSpecialtyOptions(supabaseSpecialties)
  const seen = new Set(base.map((s) => s.name.toLowerCase()))
  const merged = [...base]
  for (const canonical of CANONICAL_SPECIALTIES) {
    if (!seen.has(canonical.name.toLowerCase())) {
      seen.add(canonical.name.toLowerCase())
      merged.push(canonical)
    }
  }
  return merged
}

/** Match a doctor/appointment specialty against a filter string (supports canonical and legacy stems). */
export const matchDoctorSpecialty = (doctorSpec: string, filterVal: string): boolean => {
  if (!filterVal || filterVal === 'all') return true
  const canonicalDoc = normalizeSpecialtyName(doctorSpec).toLowerCase()
  const canonicalFilter = normalizeSpecialtyName(filterVal).toLowerCase()
  const docLower = doctorSpec.toLowerCase().trim()
  const filterLower = filterVal.toLowerCase().trim()

  if (canonicalDoc === canonicalFilter) return true
  if (docLower.includes(filterLower) || filterLower.includes(docLower)) return true
  if (canonicalDoc.includes(filterLower) || filterLower.includes(canonicalDoc)) return true

  const rootPairs: [string, string][] = [
    ['cardiolog', 'cardiology'],
    ['dermatolog', 'dermatology'],
    ['urolog', 'urology'],
    ['neurolog', 'neurology'],
    ['orthoped', 'orthopedics'],
    ['gynecolog', 'gynecology & obstetrics'],
    ['obstetric', 'gynecology & obstetrics'],
    ['pediatric', 'pediatrics'],
    ['ophthalmolog', 'ophthalmology'],
    ['ent', 'ent (otolaryngology)'],
    ['otolaryngolog', 'ent (otolaryngology)'],
    ['gastroenterol', 'gastroenterology'],
    ['endocrinolog', 'endocrinology'],
    ['nephrolog', 'nephrology'],
    ['pulmonolog', 'pulmonology'],
    ['psychiatr', 'psychiatry'],
    ['psycholog', 'psychiatry'],
    ['oncolog', 'oncology'],
    ['dent', 'dentistry'],
    ['general physician', 'general medicine'],
    ['general medicine', 'general medicine'],
    ['general surg', 'general surgery'],
    ['rheumatolog', 'rheumatology'],
    ['radiolog', 'radiology'],
  ]

  for (const [stem, target] of rootPairs) {
    if (filterLower.includes(stem) || canonicalFilter.includes(stem)) {
      return canonicalDoc.includes(stem) || canonicalDoc.includes(target)
    }
  }

  return false
}
