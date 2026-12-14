import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/core/constants/specialties.dart';

void main() {
  const expected20 = [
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
  ];

  test('canonicalSpecialties contains the exact 20 requested specialties', () {
    expect(
      canonicalSpecialties.map((s) => s['name'] as String).toList(),
      expected20,
    );
  });

  test('normalizeSpecialtyName maps legacy specialties to replacements', () {
    expect(
      normalizeSpecialtyName('Family Medicine & Primary Care'),
      'General Medicine',
    );
    expect(normalizeSpecialtyName('Pediatrics (Child Health)'), 'Pediatrics');
    expect(normalizeSpecialtyName('Dermatology & Skin Care'), 'Dermatology');
    expect(normalizeSpecialtyName('Mental Health & Therapy'), 'Psychiatry');
    expect(normalizeSpecialtyName('Cardiology & Heart Health'), 'Cardiology');
    expect(
      normalizeSpecialtyName('Women’s Health & OB-GYN'),
      'Gynecology & Obstetrics',
    );
    expect(normalizeSpecialtyName('Urgent Care & Infections'), 'General Medicine');
  });

  test('resolveSpecialtyOptions prefers Supabase rows when provided', () {
    final fromSupabase = [
      {'id': '1', 'name': 'Urology', 'name_bn': 'ইউরোলজি', 'active': true},
      {
        'id': '2',
        'name': 'ENT (Otolaryngology)',
        'name_bn': 'নাক, কান ও গলা (ইএনটি)',
        'active': true,
      },
    ];

    expect(
      resolveSpecialtyOptions(fromSupabase).map((s) => s['name']).toList(),
      ['Urology', 'ENT (Otolaryngology)'],
    );
    expect(
      matchesDoctorSpecialty('Cardiology & Heart Health', 'Cardiology'),
      isTrue,
    );
    expect(matchesDoctorSpecialty('Radiology', 'Radiology'), isTrue);
  });
}
