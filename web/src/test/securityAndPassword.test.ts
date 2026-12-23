import { describe, it, expect } from 'vitest'
import { validatePasswordStrength } from '../utils/passwordPolicy'

describe('Account Password & Frontend Secret Hygiene Policy', () => {
  it('rejects short, predictable, or single-class passwords and accepts strong ones', () => {
    expect(validatePasswordStrength('short1!')).toMatch(/at least 8 characters/i)
    expect(validatePasswordStrength('password123')).toMatch(/stronger|less predictable/i)
    expect(validatePasswordStrength('alllowercase1!')).toMatch(/uppercase, lowercase, a number, and a special character/i)
    expect(validatePasswordStrength('NoSpecialChar123')).toMatch(/uppercase, lowercase, a number, and a special character/i)

    expect(validatePasswordStrength('SecurePass123!')).toBeNull()
    expect(validatePasswordStrength('Med#Portal2026')).toBeNull()
  })
})
