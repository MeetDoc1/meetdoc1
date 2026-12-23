class Doctor {
  /// PostgreSQL public.doctors.id UUID
  final String id;
  final String? userId;
  final String? customId;
  final String? avatarUrl;
  final String name;
  final String nameBn;
  final String degrees;
  final String? specialtyId;
  final String specialty;
  final String specialtyBn;
  final int experienceYears;
  final String affiliation;
  final String affiliationBn;
  final double rating;
  final int reviewCount;
  final List<String> languages;
  final List<String> languagesBn;
  final int consultationFee;
  final String currency;
  final String nextAvailable;
  final String nextAvailableBn;
  final bool isOnline;
  final String gender;
  bool isVerified;
  String status; // 'active' | 'inactive' | 'suspended'
  final String bmdcRegNumber;
  final String email;
  final String phone;
  final String about;
  final String aboutBn;

  Doctor({
    required this.id,
    this.userId,
    this.customId,
    this.avatarUrl,
    required this.name,
    required this.nameBn,
    required this.degrees,
    this.specialtyId,
    required this.specialty,
    required this.specialtyBn,
    required this.experienceYears,
    required this.affiliation,
    required this.affiliationBn,
    required this.rating,
    required this.reviewCount,
    required this.languages,
    required this.languagesBn,
    required this.consultationFee,
    this.currency = '৳',
    required this.nextAvailable,
    required this.nextAvailableBn,
    this.isOnline = true,
    required this.gender,
    this.isVerified = true,
    this.status = 'active',
    required this.bmdcRegNumber,
    required this.email,
    required this.phone,
    required this.about,
    required this.aboutBn,
  });

  Doctor copyWith({
    String? name,
    String? nameBn,
    String? avatarUrl,
    String? degrees,
    String? specialty,
    String? specialtyBn,
    int? experienceYears,
    String? affiliation,
    String? affiliationBn,
    double? rating,
    int? reviewCount,
    List<String>? languages,
    List<String>? languagesBn,
    int? consultationFee,
    String? currency,
    String? nextAvailable,
    String? nextAvailableBn,
    bool? isOnline,
    String? gender,
    bool? isVerified,
    String? status,
    String? bmdcRegNumber,
    String? email,
    String? phone,
    String? about,
    String? aboutBn,
  }) {
    return Doctor(
      id: id,
      userId: userId,
      customId: customId,
      avatarUrl: avatarUrl ?? this.avatarUrl,
      name: name ?? this.name,
      nameBn: nameBn ?? this.nameBn,
      degrees: degrees ?? this.degrees,
      specialtyId: specialtyId,
      specialty: specialty ?? this.specialty,
      specialtyBn: specialtyBn ?? this.specialtyBn,
      experienceYears: experienceYears ?? this.experienceYears,
      affiliation: affiliation ?? this.affiliation,
      affiliationBn: affiliationBn ?? this.affiliationBn,
      rating: rating ?? this.rating,
      reviewCount: reviewCount ?? this.reviewCount,
      languages: languages ?? this.languages,
      languagesBn: languagesBn ?? this.languagesBn,
      consultationFee: consultationFee ?? this.consultationFee,
      currency: currency ?? this.currency,
      nextAvailable: nextAvailable ?? this.nextAvailable,
      nextAvailableBn: nextAvailableBn ?? this.nextAvailableBn,
      isOnline: isOnline ?? this.isOnline,
      gender: gender ?? this.gender,
      isVerified: isVerified ?? this.isVerified,
      status: status ?? this.status,
      bmdcRegNumber: bmdcRegNumber ?? this.bmdcRegNumber,
      email: email ?? this.email,
      phone: phone ?? this.phone,
      about: about ?? this.about,
      aboutBn: aboutBn ?? this.aboutBn,
    );
  }
}

class DoctorApplicationItem {
  final String id;
  final String userId;
  final String fullName;
  final String fullNameBn;
  final String email;
  final String phone;
  final String bmdcRegNumber;
  final String degrees;
  final String specialty;
  final String affiliation;
  final String gender;
  final int consultationFee;
  final String status; // 'PENDING' | 'APPROVED' | 'REJECTED'
  final String? rejectionReason;
  final String? reviewedAt;
  final String createdAt;

  DoctorApplicationItem({
    required this.id,
    required this.userId,
    required this.fullName,
    required this.fullNameBn,
    required this.email,
    required this.phone,
    required this.bmdcRegNumber,
    required this.degrees,
    required this.specialty,
    required this.affiliation,
    required this.gender,
    required this.consultationFee,
    required this.status,
    this.rejectionReason,
    this.reviewedAt,
    required this.createdAt,
  });
}
