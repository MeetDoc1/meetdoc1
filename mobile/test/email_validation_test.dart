import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/utils/email_validation.dart';

void main() {
  test('accepts any valid email ending including gmail.com, yahoo.com, .edu, .edu.bd', () {
    expect(validateEmailAddress('doctor@gmail.com'), isNull);
    expect(validateEmailAddress('dr.rahman@yahoo.com'), isNull);
    expect(validateEmailAddress('faculty@harvard.edu'), isNull);
    expect(validateEmailAddress('student@northsouth.edu'), isNull);
    expect(validateEmailAddress('clinician@dmc.edu.bd'), isNull);
    expect(validateEmailAddress('Dr.User+test@clinic.org'), isNull);
    expect(normalizeEmail('  Doctor@NorthSouth.EDU '), 'doctor@northsouth.edu');
  });

  test('rejects malformed email addresses cleanly before hitting Supabase Auth', () {
    expect(validateEmailAddress(''), isNotNull);
    expect(validateEmailAddress('doctor@gmail'), isNotNull);
    expect(validateEmailAddress('bad email@gmail.com'), isNotNull);
    expect(validateEmailAddress('bad..dot@yahoo.com'), isNotNull);
  });

  test('formats Supabase rate limit and invalid domain errors clearly', () {
    expect(
      formatAuthErrorMessage('email rate limit exceeded'),
      contains('Continue with Google'),
    );
    expect(
      formatAuthErrorMessage('Email address "foo@gmail.com" is invalid'),
      contains('Confirm email'),
    );
  });
}
