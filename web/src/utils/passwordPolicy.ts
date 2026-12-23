const COMMON_WEAK_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  '12345678',
  '123456789',
  'qwerty123',
  'letmein1',
  'admin123',
  'welcome1',
  'meetdoc123',
])

export function validatePasswordStrength(password: string, language: 'en' | 'bn' = 'en'): string | null {
  if (password.length < 8) {
    return language === 'bn'
      ? 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।'
      : 'Password must be at least 8 characters long.'
  }

  if (COMMON_WEAK_PASSWORDS.has(password.trim().toLowerCase())) {
    return language === 'bn'
      ? 'অনুগ্রহ করে আরও শক্তিশালী ও অনুমান-অযোগ্য পাসওয়ার্ড ব্যবহার করুন।'
      : 'Please choose a stronger, less predictable password.'
  }

  const hasLower = /[a-z]/.test(password)
  const hasUpper = /[A-Z]/.test(password)
  const hasDigit = /[0-9]/.test(password)
  const hasSymbol = /[^A-Za-z0-9]/.test(password)

  if (!hasLower || !hasUpper || !hasDigit || !hasSymbol) {
    return language === 'bn'
      ? 'পাসওয়ার্ডে বড় হাতের অক্ষর, ছোট হাতের অক্ষর, সংখ্যা এবং বিশেষ চিহ্ন (@, #, !, ইত্যাদি) থাকতে হবে।'
      : 'Password must include uppercase, lowercase, a number, and a special character (e.g. @, #, !).'
  }

  return null
}
