import { describe, it, expect } from 'vitest'
import {
  formatAuthErrorMessage,
  normalizeEmail,
  validateEmailAddress,
} from '../utils/emailValidation'

describe('Email validation, normalization, and auth error formatting', () => {
  it('accepts any valid email ending including gmail.com, yahoo.com, .edu, .edu.bd, and custom domains', () => {
    expect(validateEmailAddress('doctor@gmail.com')).toBeNull()
    expect(validateEmailAddress('dr.rahman@yahoo.com')).toBeNull()
    expect(validateEmailAddress('faculty@harvard.edu')).toBeNull()
    expect(validateEmailAddress('student@northsouth.edu')).toBeNull()
    expect(validateEmailAddress('clinician@dmc.edu.bd')).toBeNull()
    expect(validateEmailAddress('Dr.User+test@clinic.org')).toBeNull()
    expect(normalizeEmail('  Doctor@NorthSouth.EDU ')).toBe('doctor@northsouth.edu')
  })

  it('rejects malformed addresses before hitting Supabase Auth', () => {
    expect(validateEmailAddress('')).toMatch(/enter your email/i)
    expect(validateEmailAddress('doctor@gmail')).toMatch(/valid email/i)
    expect(validateEmailAddress('invalid email@gmail.com')).toMatch(/valid email/i)
    expect(validateEmailAddress('bad..dot@yahoo.com')).toMatch(/valid email/i)
  })

  it('formats Supabase rate limit and invalid domain errors with clear guidance', () => {
    expect(formatAuthErrorMessage('email rate limit exceeded')).toMatch(
      /Continue with Google|Confirm email/i
    )
    expect(formatAuthErrorMessage('Email address "foo@gmail.com" is invalid')).toMatch(
      /Confirm email/i
    )
  })
})
