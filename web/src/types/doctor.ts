export interface Doctor {
  /** PostgreSQL public.doctors.id UUID */
  id: string
  /** Linked auth.users / public.profiles UUID */
  userId?: string
  /** Optional human-readable code e.g. 'doc-001' */
  customId?: string
  name: string
  nameBn: string
  avatarUrl?: string
  degrees: string
  specialtyId?: string
  specialty: string
  specialtyBn: string
  experienceYears: number
  affiliation: string
  affiliationBn: string
  rating: number
  reviewCount: number
  languages: string[]
  languagesBn: string[]
  consultationFee: number
  currency: string
  nextAvailable: string
  nextAvailableBn: string
  isOnline: boolean
  gender: 'male' | 'female'
  about: string
  aboutBn: string
  isVerified?: boolean
  status?: 'active' | 'inactive' | 'suspended'
  bmdcRegNumber?: string
  email?: string
  phone?: string
  age?: number
  graceStartTime?: string
  graceEndTime?: string
}

export type DoctorFilterOptions = {
  searchTerm: string
  specialty: string
  availability: 'all' | 'today' | 'online'
  gender: 'all' | 'female' | 'male'
}
