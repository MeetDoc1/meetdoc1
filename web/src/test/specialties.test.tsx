import { describe, it, expect } from 'vitest'
import {
  CANONICAL_SPECIALTIES,
  matchDoctorSpecialty,
  normalizeSpecialtyName,
  resolveSpecialtyOptions,
} from '../constants/specialties'

const EXPECTED_20_SPECIALTIES = [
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
  'Radiology',
]

describe('20 Canonical Specialties & Legacy Specialty Replacement', () => {
  it('defines the exact 20 requested specialties', () => {
    expect(CANONICAL_SPECIALTIES.map((s) => s.name)).toEqual(EXPECTED_20_SPECIALTIES)
  })

  it('maps replaced legacy doctor specialties to the new canonical specialties', () => {
    expect(normalizeSpecialtyName('Family Medicine & Primary Care')).toBe('General Medicine')
    expect(normalizeSpecialtyName('Pediatrics (Child Health)')).toBe('Pediatrics')
    expect(normalizeSpecialtyName('Dermatology & Skin Care')).toBe('Dermatology')
    expect(normalizeSpecialtyName('Mental Health & Therapy')).toBe('Psychiatry')
    expect(normalizeSpecialtyName('Cardiology & Heart Health')).toBe('Cardiology')
    expect(normalizeSpecialtyName('Women’s Health & OB-GYN')).toBe('Gynecology & Obstetrics')
    expect(normalizeSpecialtyName('Urgent Care & Infections')).toBe('General Medicine')
  })

  it('prefers Supabase specialties when loaded and matches legacy doctors against new filters', () => {
    const supabaseItems = [
      {
        id: 'sp-uro',
        name: 'Urology',
        nameBn: 'ইউরোলজি',
        description: '',
        icon: 'StethoscopeIcon',
        popular: false,
        active: true,
      },
      {
        id: 'sp-ent',
        name: 'ENT (Otolaryngology)',
        nameBn: 'নাক, কান ও গলা (ইএনটি)',
        description: '',
        icon: 'StethoscopeIcon',
        popular: false,
        active: true,
      },
    ]

    expect(resolveSpecialtyOptions(supabaseItems).map((s) => s.name)).toEqual([
      'Urology',
      'ENT (Otolaryngology)',
    ])
    expect(matchDoctorSpecialty('Family Medicine & Primary Care', 'General Medicine')).toBe(true)
    expect(matchDoctorSpecialty('Women’s Health & OB-GYN', 'Gynecology & Obstetrics')).toBe(true)
    expect(matchDoctorSpecialty('Radiology', 'Radiology')).toBe(true)
  })
})
