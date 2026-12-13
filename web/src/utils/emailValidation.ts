const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i

/**
 * Normalizes an email address before sending to Supabase Auth / PostgreSQL.
 */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase()
}

/**
 * Validates any standard email address ending in any valid domain/TLD
 * (e.g. gmail.com, yahoo.com, university.edu, domain.edu.bd, etc.).
 * Returns null when valid, or a user-facing error message when invalid.
 */
export function validateEmailAddress(
  value: string,
  language: 'en' | 'bn' = 'en'
): string | null {
  const email = normalizeEmail(value)
  if (!email) {
    return language === 'bn'
      ? 'অনুগ্রহ করে আপনার ইমেইল ঠিকানা লিখুন।'
      : 'Please enter your email address.'
  }

  if (/\s/.test(email) || email.includes('..')) {
    return language === 'bn'
      ? 'সঠিক ইমেইল ঠিকানা দিন (যেমন: name@gmail.com, name@yahoo.com, name@university.edu)।'
      : 'Please enter a valid email address (e.g. name@gmail.com, name@yahoo.com, or name@university.edu).'
  }

  const atIndex = email.indexOf('@')
  const lastAtIndex = email.lastIndexOf('@')
  if (atIndex <= 0 || atIndex !== lastAtIndex) {
    return language === 'bn'
      ? 'সঠিক ইমেইল ঠিকানা দিন (যেমন: name@gmail.com, name@yahoo.com, name@university.edu)।'
      : 'Please enter a valid email address (e.g. name@gmail.com, name@yahoo.com, or name@university.edu).'
  }

  const localPart = email.slice(0, atIndex)
  const domainPart = email.slice(atIndex + 1)

  if (
    localPart.startsWith('.') ||
    localPart.endsWith('.') ||
    domainPart.startsWith('.') ||
    domainPart.endsWith('.') ||
    domainPart.startsWith('-') ||
    domainPart.endsWith('-') ||
    !EMAIL_PATTERN.test(email)
  ) {
    return language === 'bn'
      ? 'সঠিক ডোমেইনসহ ইমেইল ঠিকানা দিন (যেমন: gmail.com, yahoo.com, .edu)।'
      : 'Please enter a valid email with a full domain (e.g. name@gmail.com, name@yahoo.com, or name@university.edu).'
  }

  return null
}

/**
 * Translates raw Supabase Auth errors (such as built-in 2/hr email rate limit
 * or email domain rejection) into clear, actionable guidance.
 */
export function formatAuthErrorMessage(
  rawMessage: string,
  language: 'en' | 'bn' = 'en'
): string {
  const msg = rawMessage.trim()
  const lower = msg.toLowerCase()

  if (
    lower.includes('rate limit') ||
    lower.includes('over_email_send_rate_limit') ||
    lower.includes('too many requests')
  ) {
    return language === 'bn'
      ? 'সুপাবেজের ডিফল্ট ইমেইল যাচাইকরণ সীমা (ঘণ্টায় ২টি) পূর্ণ হয়েছে। দ্রুত নিবন্ধনের জন্য "গুগল দিয়ে চালিয়ে যান" ব্যবহার করুন, অথবা Supabase Dashboard → Authentication → Providers → Email থেকে "Confirm email" বন্ধ করুন / Custom SMTP যুক্ত করুন।'
      : 'Supabase email rate limit exceeded (the built-in mailer allows only ~2 confirmation emails/hour when Confirm Email is ON without Custom SMTP). Use "Continue with Google" now, or disable "Confirm email" / configure Custom SMTP in Supabase Dashboard → Authentication → Email.'
  }

  if (
    lower.includes('email_address_invalid') ||
    (lower.includes('email address') && lower.includes('invalid')) ||
    lower.includes('not authorized')
  ) {
    return language === 'bn'
      ? 'সুপাবেজ এই ইমেইলটি গ্রহণ করেনি কারণ Supabase-এ "Confirm email" চালু আছে এবং বিল্ট-ইন মেইলার ভুয়া বা অযাচাইকৃত ঠিকানা ব্লক করে। যেকোনো ইমেইল (যেমন fake@gmail.com, yahoo.com, .edu) দিয়ে সাইনআপ করতে Supabase Dashboard → Authentication → Providers → Email-এ "Confirm email" বন্ধ করুন, অথবা "গুগল দিয়ে চালিয়ে যান" ব্যবহার করুন।'
      : 'Supabase Auth rejected this email because "Confirm email" is currently ON with Supabase’s built-in mailer (which blocks unverified/fake addresses and limits sending to 2/hour). To allow any email (including test gmail.com, yahoo.com, or .edu addresses), turn OFF "Confirm email" in Supabase Dashboard → Authentication → Sign In / Providers → Email, or use "Continue with Google".'
  }

  return msg
}
