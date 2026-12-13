/// Canonical 20 MeetDoc medical specialties matching `public.specialties` in Supabase.
/// Used only as an offline/initial fallback when `state.specialties` has not yet loaded from Supabase.
const List<Map<String, dynamic>> canonicalSpecialties = [
  {
    'id': '11111111-0000-0000-0000-000000000001',
    'name': 'Cardiology',
    'name_bn': 'হৃদরোগ (কার্ডিওলজি)',
    'popular': true,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000002',
    'name': 'Dermatology',
    'name_bn': 'চর্ম ও ত্বক রোগ (ডার্মাটোলজি)',
    'popular': true,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000003',
    'name': 'Urology',
    'name_bn': 'ইউরোলজি',
    'popular': false,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000004',
    'name': 'Neurology',
    'name_bn': 'স্নায়ুরোগ (নিউরোলজি)',
    'popular': true,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000005',
    'name': 'Orthopedics',
    'name_bn': 'অর্থোপেডিক্স ও হাড়ের রোগ',
    'popular': true,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000006',
    'name': 'Gynecology & Obstetrics',
    'name_bn': 'স্ত্রীরোগ ও প্রসূতিবিদ্যা',
    'popular': true,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000007',
    'name': 'Pediatrics',
    'name_bn': 'শিশু রোগ (পেডিয়াট্রিক্স)',
    'popular': true,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000008',
    'name': 'Ophthalmology',
    'name_bn': 'চক্ষু রোগ (অফথালমোলজি)',
    'popular': false,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000009',
    'name': 'ENT (Otolaryngology)',
    'name_bn': 'নাক, কান ও গলা (ইএনটি)',
    'popular': false,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000010',
    'name': 'Gastroenterology',
    'name_bn': 'পরিপাকতন্ত্র (গ্যাস্ট্রোএন্টারোলজি)',
    'popular': false,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000011',
    'name': 'Endocrinology',
    'name_bn': 'হরমোন ও ডায়াবেটিস (এন্ডোক্রাইনোলজি)',
    'popular': false,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000012',
    'name': 'Nephrology',
    'name_bn': 'কিডনি রোগ (নেফ্রোলজি)',
    'popular': false,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000013',
    'name': 'Pulmonology',
    'name_bn': 'বক্ষব্যাধি ও শ্বাসতন্ত্র (পালমোনোলজি)',
    'popular': false,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000014',
    'name': 'Psychiatry',
    'name_bn': 'মানসিক স্বাস্থ্য (সাইকিয়াট্রি)',
    'popular': true,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000015',
    'name': 'Oncology',
    'name_bn': 'ক্যান্সার চিকিৎসা (অনকোলজি)',
    'popular': false,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000016',
    'name': 'Dentistry',
    'name_bn': 'দন্ত চিকিৎসা (ডেন্টিস্ট্রি)',
    'popular': false,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000017',
    'name': 'General Medicine',
    'name_bn': 'সাধারণ চিকিৎসা (জেনারেল মেডিসিন)',
    'popular': true,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000018',
    'name': 'General Surgery',
    'name_bn': 'সাধারণ সার্জারি',
    'popular': false,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000019',
    'name': 'Rheumatology',
    'name_bn': 'বাত ও জয়েন্ট রোগ (রিউমাটোলজি)',
    'popular': false,
    'active': true,
  },
  {
    'id': '11111111-0000-0000-0000-000000000020',
    'name': 'Radiology',
    'name_bn': 'রেডিওলজি ও ইমেজিং',
    'popular': false,
    'active': true,
  },
];

const Map<String, String> _legacySpecialtyToCanonical = {
  'family medicine & primary care': 'General Medicine',
  'family medicine': 'General Medicine',
  'primary care': 'General Medicine',
  'medicine': 'General Medicine',
  'internal medicine': 'General Medicine',
  'urgent care & infections': 'General Medicine',
  'urgent care': 'General Medicine',
  'pediatrics (child health)': 'Pediatrics',
  'pediatrics': 'Pediatrics',
  'dermatology & skin care': 'Dermatology',
  'dermatology': 'Dermatology',
  'mental health & therapy': 'Psychiatry',
  'mental health': 'Psychiatry',
  'psychiatry': 'Psychiatry',
  'cardiology & heart health': 'Cardiology',
  'cardiology': 'Cardiology',
  "women's health & ob-gyn": 'Gynecology & Obstetrics',
  'women’s health & ob-gyn': 'Gynecology & Obstetrics',
  "women's health": 'Gynecology & Obstetrics',
  'women’s health': 'Gynecology & Obstetrics',
  'gynecology': 'Gynecology & Obstetrics',
  'gynecology & obstetrics': 'Gynecology & Obstetrics',
  'obstetrics & gynecology': 'Gynecology & Obstetrics',
  'urology': 'Urology',
  'neurology': 'Neurology',
  'orthopedics': 'Orthopedics',
  'ophthalmology': 'Ophthalmology',
  'ent': 'ENT (Otolaryngology)',
  'ent (otolaryngology)': 'ENT (Otolaryngology)',
  'otolaryngology': 'ENT (Otolaryngology)',
  'gastroenterology': 'Gastroenterology',
  'endocrinology': 'Endocrinology',
  'nephrology': 'Nephrology',
  'pulmonology': 'Pulmonology',
  'oncology': 'Oncology',
  'dental': 'Dentistry',
  'dentistry': 'Dentistry',
  'general medicine': 'General Medicine',
  'general surgery': 'General Surgery',
  'rheumatology': 'Rheumatology',
  'radiology': 'Radiology',
};

final Map<String, String> _canonicalBnByLowerName = {
  for (final s in canonicalSpecialties)
    (s['name'] as String).toLowerCase(): s['name_bn'] as String,
};

String normalizeSpecialtyName(String? raw) {
  final trimmed = (raw ?? '').trim();
  if (trimmed.isEmpty) return 'General Medicine';
  return _legacySpecialtyToCanonical[trimmed.toLowerCase()] ?? trimmed;
}

String normalizeSpecialtyNameBn(String? rawName, [String? rawBn]) {
  final canonical = normalizeSpecialtyName(rawName);
  return _canonicalBnByLowerName[canonical.toLowerCase()] ??
      ((rawBn ?? '').trim().isNotEmpty ? rawBn!.trim() : canonical);
}

List<Map<String, dynamic>> resolveSpecialtyOptions(
  List<Map<String, dynamic>> supabaseRows,
) {
  if (supabaseRows.isEmpty) return canonicalSpecialties;

  final seen = <String>{};
  final resolved = <Map<String, dynamic>>[];

  for (final row in supabaseRows) {
    if (row['active'] == false) continue;
    final rawName = row['name']?.toString() ?? '';
    if (rawName.trim().isEmpty) continue;
    final canonical = normalizeSpecialtyName(rawName);
    final key = canonical.toLowerCase();
    if (!seen.add(key)) continue;
    resolved.add({
      ...row,
      'name': canonical,
      'name_bn': normalizeSpecialtyNameBn(canonical, row['name_bn']?.toString()),
    });
  }

  return resolved.isNotEmpty ? resolved : canonicalSpecialties;
}

/// Resolves Supabase specialties and appends any missing canonical specialties
/// so all 20 database specialties are always available in application pickers.
List<Map<String, dynamic>> ensureAllCanonicalSpecialties(
  List<Map<String, dynamic>> supabaseRows,
) {
  final base = resolveSpecialtyOptions(supabaseRows);
  final seen = <String>{
    for (final s in base) (s['name']?.toString() ?? '').toLowerCase(),
  };
  final merged = List<Map<String, dynamic>>.from(base);
  for (final canonical in canonicalSpecialties) {
    final key = (canonical['name']?.toString() ?? '').toLowerCase();
    if (seen.add(key)) {
      merged.add(canonical);
    }
  }
  return merged;
}

bool matchesDoctorSpecialty(String docSpecialty, String filterVal) {
  if (filterVal.trim().isEmpty || filterVal.trim().toLowerCase() == 'all') {
    return true;
  }

  final canonicalDoc = normalizeSpecialtyName(docSpecialty).toLowerCase();
  final canonicalFilter = normalizeSpecialtyName(filterVal).toLowerCase();
  final docLower = docSpecialty.toLowerCase().trim();
  final filterLower = filterVal.toLowerCase().trim();

  if (canonicalDoc == canonicalFilter) return true;
  if (docLower.contains(filterLower) || filterLower.contains(docLower)) {
    return true;
  }
  if (canonicalDoc.contains(filterLower) || filterLower.contains(canonicalDoc)) {
    return true;
  }

  const rootPairs = [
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
  ];

  for (final pair in rootPairs) {
    final stem = pair[0];
    final target = pair[1];
    if (filterLower.contains(stem) || canonicalFilter.contains(stem)) {
      return canonicalDoc.contains(stem) || canonicalDoc.contains(target);
    }
  }

  return false;
}
