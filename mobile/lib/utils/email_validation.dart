final RegExp _emailPattern = RegExp(
  r'^[^\s@]+@[^\s@]+\.[a-z]{2,}$',
  caseSensitive: false,
);

/// Normalizes an email address before sending to Supabase Auth / PostgreSQL.
String normalizeEmail(String value) => value.trim().toLowerCase();

/// Validates any standard email address ending in any valid domain/TLD
/// (e.g. gmail.com, yahoo.com, university.edu, domain.edu.bd, etc.).
/// Returns null when valid, or a user-facing error message when invalid.
String? validateEmailAddress(String value, {String language = 'en'}) {
  final email = normalizeEmail(value);
  if (email.isEmpty) {
    return language == 'bn'
        ? 'অনুগ্রহ করে আপনার ইমেইল ঠিকানা লিখুন।'
        : 'Please enter your email address.';
  }

  if (RegExp(r'\s').hasMatch(email) || email.contains('..')) {
    return language == 'bn'
        ? 'সঠিক ইমেইল ঠিকানা দিন (যেমন: name@gmail.com, name@yahoo.com, name@university.edu)।'
        : 'Please enter a valid email address (e.g. name@gmail.com, name@yahoo.com, or name@university.edu).';
  }

  final atIndex = email.indexOf('@');
  final lastAtIndex = email.lastIndexOf('@');
  if (atIndex <= 0 || atIndex != lastAtIndex) {
    return language == 'bn'
        ? 'সঠিক ইমেইল ঠিকানা দিন (যেমন: name@gmail.com, name@yahoo.com, name@university.edu)।'
        : 'Please enter a valid email address (e.g. name@gmail.com, name@yahoo.com, or name@university.edu).';
  }

  final localPart = email.substring(0, atIndex);
  final domainPart = email.substring(atIndex + 1);

  if (localPart.startsWith('.') ||
      localPart.endsWith('.') ||
      domainPart.startsWith('.') ||
      domainPart.endsWith('.') ||
      domainPart.startsWith('-') ||
      domainPart.endsWith('-') ||
      !_emailPattern.hasMatch(email)) {
    return language == 'bn'
        ? 'সঠিক ডোমেইনসহ ইমেইল ঠিকানা দিন (যেমন: gmail.com, yahoo.com, .edu)।'
        : 'Please enter a valid email with a full domain (e.g. name@gmail.com, name@yahoo.com, or name@university.edu).';
  }

  return null;
}

/// Translates raw Supabase Auth errors (such as built-in 2/hr email rate limit
/// or email domain rejection) into clear, actionable guidance.
String formatAuthErrorMessage(String rawMessage, {String language = 'en'}) {
  final msg = rawMessage.trim();
  final lower = msg.toLowerCase();

  if (lower.contains('rate limit') ||
      lower.contains('over_email_send_rate_limit') ||
      lower.contains('too many requests')) {
    return language == 'bn'
        ? 'সুপাবেজের ডিফল্ট ইমেইল যাচাইকরণ সীমা (ঘণ্টায় ২টি) পূর্ণ হয়েছে। দ্রুত নিবন্ধনের জন্য "Continue with Google" ব্যবহার করুন, অথবা Supabase Dashboard → Authentication → Email থেকে "Confirm email" বন্ধ করুন / Custom SMTP যুক্ত করুন।'
        : 'Supabase email rate limit exceeded (the built-in mailer allows only ~2 confirmation emails/hour when Confirm Email is ON without Custom SMTP). Use "Continue with Google" now, or disable "Confirm email" / configure Custom SMTP in Supabase Dashboard → Authentication → Email.';
  }

  if (lower.contains('email_address_invalid') ||
      (lower.contains('email address') && lower.contains('invalid')) ||
      lower.contains('not authorized')) {
    return language == 'bn'
        ? 'সুপাবেজ এই ইমেইলটি গ্রহণ করেনি কারণ Supabase-এ "Confirm email" চালু আছে এবং বিল্ট-ইন মেইলার ভুয়া বা অযাচাইকৃত ঠিকানা ব্লক করে। যেকোনো ইমেইল (যেমন fake@gmail.com, yahoo.com, .edu) দিয়ে সাইনআপ করতে Supabase Dashboard → Authentication → Providers → Email-এ "Confirm email" বন্ধ করুন, অথবা "Continue with Google" ব্যবহার করুন।'
        : 'Supabase Auth rejected this email because "Confirm email" is currently ON with Supabase’s built-in mailer (which blocks unverified/fake addresses and limits sending to 2/hour). To allow any email (including test gmail.com, yahoo.com, or .edu addresses), turn OFF "Confirm email" in Supabase Dashboard → Authentication → Sign In / Providers → Email, or use "Continue with Google".';
  }

  return msg;
}
