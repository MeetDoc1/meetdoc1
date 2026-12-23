import 'package:flutter/material.dart';
import '../../../models/models.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/localization/app_translations.dart';
import '../../../shared/widgets/slot_picker_sheet.dart';
import 'doctor_detail_screen.dart';

class DoctorDirectoryTab extends StatefulWidget {
  final AppState state;
  final String? initialSpecialty;
  final VoidCallback? onSpecialtyCleared;

  const DoctorDirectoryTab({
    super.key,
    required this.state,
    this.initialSpecialty,
    this.onSpecialtyCleared,
  });

  @override
  State<DoctorDirectoryTab> createState() => _DoctorDirectoryTabState();
}

class _DoctorDirectoryTabState extends State<DoctorDirectoryTab> {
  final _searchController = TextEditingController();
  late String _selectedSpecialty;
  String _searchQuery = '';
  late String _selectedDateStr;

  @override
  void initState() {
    super.initState();
    _selectedSpecialty = widget.initialSpecialty ?? 'All';
    final tomorrow = DateTime.now().add(const Duration(days: 1));
    _selectedDateStr =
        '${tomorrow.year.toString().padLeft(4, '0')}-${tomorrow.month.toString().padLeft(2, '0')}-${tomorrow.day.toString().padLeft(2, '0')}';
  }

  @override
  void didUpdateWidget(covariant DoctorDirectoryTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialSpecialty != null &&
        widget.initialSpecialty != oldWidget.initialSpecialty) {
      setState(() {
        _selectedSpecialty = widget.initialSpecialty!;
      });
    }
  }

  bool _matchesDoctorSpecialty(String docSpecialty, String filterVal) {
    if (filterVal.isEmpty || filterVal.toLowerCase() == 'all') return true;
    final docLower = docSpecialty.toLowerCase().trim();
    final filterLower = filterVal.toLowerCase().trim();

    // Exact or substring match
    if (docLower.contains(filterLower) || filterLower.contains(docLower)) {
      return true;
    }

    // Clinical root pairs
    const rootPairs = [
      ['cardiolog', 'cardiology'],
      ['dermatolog', 'dermatology'],
      ['neurolog', 'neurology'],
      ['pediatric', 'pediatrics'],
      ['psychiatr', 'mental health'],
      ['psycholog', 'mental health'],
      ['gynecolog', 'women'],
      ['obstetric', 'women'],
      ['urgent care', 'urgent care'],
      ['infectious', 'infections'],
      ['family medicine', 'family medicine'],
      ['primary care', 'primary care'],
      ['general physician', 'family medicine'],
      ['gastroenterol', 'gastroenterology'],
      ['pulmonolog', 'pulmonology'],
      ['ophthalmolog', 'ophthalmology'],
      ['endocrinolog', 'endocrinology'],
      ['nephrolog', 'nephrology'],
      ['urolog', 'urology'],
    ];

    for (final pair in rootPairs) {
      final stem = pair[0];
      final target = pair[1];
      if (filterLower.contains(stem)) {
        return docLower.contains(stem) || docLower.contains(target);
      }
    }

    return false;
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final baseSpecialties = [
      'All',
      'Family Medicine & Primary Care',
      'Pediatrics (Child Health)',
      'Dermatology & Skin Care',
      'Gynecology & Obstetrics',
      'Cardiology & Heart Health',
      'Mental Health & Therapy',
      'Neurology',
      'Urgent Care & Infections',
    ];

    final specialties = List<String>.from(baseSpecialties);
    if (_selectedSpecialty != 'All' && !specialties.contains(_selectedSpecialty)) {
      specialties.insert(1, _selectedSpecialty);
    }

    // Filter doctors
    final filteredDoctors = widget.state.doctors.where((doc) {
      if (doc.status != 'active') return false;

      final matchesQuery = _searchQuery.isEmpty ||
          doc.name.toLowerCase().contains(_searchQuery.toLowerCase()) ||
          doc.nameBn.contains(_searchQuery) ||
          doc.specialty.toLowerCase().contains(_searchQuery.toLowerCase()) ||
          doc.degrees.toLowerCase().contains(_searchQuery.toLowerCase());

      final matchesSpecialty = _matchesDoctorSpecialty(doc.specialty, _selectedSpecialty);

      return matchesQuery && matchesSpecialty;
    }).toList();

    return Column(
      children: [
        // Top Filter & Search Section
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          decoration: BoxDecoration(
            color: Theme.of(context).cardTheme.color,
            border: const Border(bottom: BorderSide(color: AppColors.lightBorder)),
          ),
          child: Column(
            children: [
              // Search Input
              TextField(
                controller: _searchController,
                onChanged: (val) => setState(() => _searchQuery = val),
                decoration: InputDecoration(
                  hintText: AppTranslations.get('search', lang),
                  prefixIcon: const Icon(Icons.search_rounded, size: 20),
                  suffixIcon: _searchQuery.isNotEmpty
                      ? IconButton(
                          icon: const Icon(Icons.clear, size: 18),
                          onPressed: () {
                            _searchController.clear();
                            setState(() => _searchQuery = '');
                          },
                        )
                      : null,
                  contentPadding: const EdgeInsets.symmetric(vertical: 10),
                ),
              ),
              const SizedBox(height: 10),

              // Date Selector for Availability simulation
              Row(
                children: [
                  const Icon(Icons.calendar_today_rounded, size: 14, color: AppColors.primary),
                  const SizedBox(width: 6),
                  Text(
                    lang == 'bn' ? 'তারিখের ভিত্তিতে উন্মুক্ততা:' : 'Check Date Availability:',
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(width: 8),
                  GestureDetector(
                    onTap: () async {
                      final picked = await showDatePicker(
                        context: context,
                        initialDate: DateTime.now().add(const Duration(days: 1)),
                        firstDate: DateTime.now().add(const Duration(days: 1)),
                        lastDate: DateTime.now().add(const Duration(days: 7)),
                      );
                      if (picked != null) {
                        setState(() {
                          _selectedDateStr =
                              '${picked.year.toString().padLeft(4, '0')}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}';
                        });
                      }
                    },
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: AppColors.primary.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        _selectedDateStr,
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppColors.primary,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),

              // Horizontal Specialty Chips
              SizedBox(
                height: 36,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: specialties.length,
                  separatorBuilder: (_, _) => const SizedBox(width: 8),
                  itemBuilder: (context, idx) {
                    final spec = specialties[idx];
                    final isSelected = _selectedSpecialty == spec;
                    final label = spec == 'All'
                        ? AppTranslations.get('all', lang)
                        : spec.split(' & ')[0];

                    return FilterChip(
                      selected: isSelected,
                      label: Text(label),
                      labelStyle: TextStyle(
                        fontSize: 12,
                        fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
                        color: isSelected ? Colors.white : AppColors.lightTextBody,
                      ),
                      backgroundColor: AppColors.lightCardAlt,
                      selectedColor: AppColors.primary,
                      showCheckmark: false,
                      onSelected: (_) => setState(() {
                        _selectedSpecialty = spec;
                        if (spec == 'All') {
                          widget.onSpecialtyCleared?.call();
                        }
                      }),
                    );
                  },
                ),
              ),
            ],
          ),
        ),

        // Doctor Cards List
        Expanded(
          child: filteredDoctors.isEmpty
              ? Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Icon(Icons.person_off_rounded, size: 48, color: AppColors.lightTextMuted),
                      const SizedBox(height: 10),
                      Text(
                        lang == 'bn' ? 'কোনো ডাক্তার পাওয়া যায়নি' : 'No doctors matching criteria',
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                      ),
                    ],
                  ),
                )
              : ListView.separated(
                  padding: const EdgeInsets.all(16),
                  itemCount: filteredDoctors.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 12),
                  itemBuilder: (context, idx) {
                    final doc = filteredDoctors[idx];
                    return _buildDoctorCard(context, doc, lang);
                  },
                ),
        ),
      ],
    );
  }

  Widget _buildDoctorCard(BuildContext context, Doctor doc, String lang) {
    final availableSlots = widget.state.getAvailableSlots(doc.id, _selectedDateStr);
    final isFull = availableSlots.isEmpty;

    return Opacity(
      opacity: isFull ? 0.65 : 1.0,
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Theme.of(context).cardTheme.color,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(
            color: isFull ? AppColors.lightBorder : AppColors.primary.withValues(alpha: 0.3),
            width: isFull ? 1 : 1.5,
          ),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.03),
              blurRadius: 8,
              offset: const Offset(0, 3),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                CircleAvatar(
                  radius: 26,
                  backgroundColor: AppColors.primary,
                  child: Text(
                    doc.name.substring(4, 5),
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 18),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Flexible(
                            child: Text(
                              lang == 'bn' ? doc.nameBn : doc.name,
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                            ),
                          ),
                          if (doc.isVerified) ...[
                            const SizedBox(width: 4),
                            const Icon(Icons.verified, color: AppColors.primary, size: 16),
                          ],
                        ],
                      ),
                      Text(
                        lang == 'bn' ? doc.specialtyBn : doc.specialty,
                        style: const TextStyle(fontSize: 12, color: AppColors.primary, fontWeight: FontWeight.w600),
                      ),
                      Text(
                        doc.degrees,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted),
                      ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      '৳${doc.consultationFee}',
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: AppColors.primary,
                      ),
                    ),
                    Row(
                      children: [
                        const Icon(Icons.star_rounded, color: Colors.amber, size: 14),
                        const SizedBox(width: 2),
                        Text(
                          '${doc.rating}',
                          style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold),
                        ),
                      ],
                    ),
                  ],
                ),
              ],
            ),
            const SizedBox(height: 12),

            // Availability status
            if (isFull)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: Colors.red.withValues(alpha: 0.08),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.info_outline, size: 14, color: Colors.red),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        AppTranslations.get('noSlotsOnDate', lang),
                        style: const TextStyle(fontSize: 11, color: Colors.red, fontWeight: FontWeight.w600),
                      ),
                    ),
                  ],
                ),
              )
            else
              Text(
                '${availableSlots.length} ${lang == 'bn' ? 'টি স্লট উন্মুক্ত' : 'slots available on'} $_selectedDateStr',
                style: const TextStyle(fontSize: 11, color: AppColors.success, fontWeight: FontWeight.bold),
              ),

            const SizedBox(height: 12),

            // Action Buttons (View Profile & Book)
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => DoctorDetailScreen(
                            doctor: doc,
                            state: widget.state,
                          ),
                        ),
                      );
                    },
                    child: Text(AppTranslations.get('viewDetails', lang), style: const TextStyle(fontSize: 12)),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: FilledButton(
                    onPressed: isFull
                        ? null
                        : () {
                            showModalBottomSheet(
                              context: context,
                              isScrollControlled: true,
                              backgroundColor: Colors.transparent,
                              builder: (_) => SlotPickerSheet(
                                doctor: doc,
                                state: widget.state,
                                onBookingComplete: () {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(
                                      content: Text(AppTranslations.get('bookingSuccessDesc', lang)),
                                      backgroundColor: AppColors.success,
                                    ),
                                  );
                                },
                              ),
                            );
                          },
                    child: Text(AppTranslations.get('book', lang), style: const TextStyle(fontSize: 12)),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
