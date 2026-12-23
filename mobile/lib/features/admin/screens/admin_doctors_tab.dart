import 'package:flutter/material.dart';
import '../../../models/models.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';

class AdminDoctorsTab extends StatefulWidget {
  final AppState state;

  const AdminDoctorsTab({super.key, required this.state});

  @override
  State<AdminDoctorsTab> createState() => _AdminDoctorsTabState();
}

class _AdminDoctorsTabState extends State<AdminDoctorsTab> {
  final _searchController = TextEditingController();
  String _searchQuery = '';

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _showAddDoctorModal([Doctor? existing]) {
    final isEditing = existing != null;
    final nameController = TextEditingController(text: existing?.name ?? '');
    final emailController = TextEditingController(text: existing?.email ?? '');
    final passwordController = TextEditingController();
    final bmdcController = TextEditingController(text: existing?.bmdcRegNumber ?? '');
    final degreesController = TextEditingController(text: existing?.degrees ?? '');
    final feeController = TextEditingController(text: existing != null ? '${existing.consultationFee}' : '1000');
    String specialty = existing?.specialty ?? 'Family Medicine & Primary Care';
    String gender = existing?.gender ?? 'male';

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) => Container(
          padding: EdgeInsets.only(
            left: 20,
            right: 20,
            top: 20,
            bottom: MediaQuery.of(context).viewInsets.bottom + 20,
          ),
          decoration: BoxDecoration(
            color: Theme.of(context).cardTheme.color,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  isEditing ? 'Edit Doctor Profile' : 'Add New BMDC Doctor',
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: nameController,
                  decoration: const InputDecoration(labelText: 'Full Doctor Name (e.g. Dr. Sabrina Khan)'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: bmdcController,
                  decoration: const InputDecoration(labelText: 'BMDC Registration (e.g. A-62180)'),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: specialty,
                  decoration: const InputDecoration(labelText: 'Clinical Specialty'),
                  items: const [
                    DropdownMenuItem(value: 'Family Medicine & Primary Care', child: Text('Family Medicine')),
                    DropdownMenuItem(value: 'Pediatrics (Child Health)', child: Text('Pediatrics')),
                    DropdownMenuItem(value: 'Dermatology & Skin Care', child: Text('Dermatology')),
                    DropdownMenuItem(value: 'Gynecology & Obstetrics', child: Text('Gynecology')),
                    DropdownMenuItem(value: 'Cardiology & Heart Health', child: Text('Cardiology')),
                    DropdownMenuItem(value: 'Mental Health & Therapy', child: Text('Psychiatry')),
                  ],
                  onChanged: (val) {
                    if (val != null) setModalState(() => specialty = val);
                  },
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: degreesController,
                  decoration: const InputDecoration(labelText: 'Medical Degrees (e.g. MBBS, FCPS)'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: feeController,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Consultation Fee in ৳'),
                ),
                if (!isEditing) ...[
                  const SizedBox(height: 10),
                  TextField(
                    controller: emailController,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(labelText: 'Doctor Login Email'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: passwordController,
                    obscureText: true,
                    decoration: const InputDecoration(labelText: 'Initial Password (min 8 chars)'),
                  ),
                ],
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: FilledButton(
                    onPressed: () async {
                      final name = nameController.text.trim();
                      if (name.isEmpty) return;

                      final fee = int.tryParse(feeController.text.trim()) ?? 1000;
                      ActionResult res;

                      if (isEditing) {
                        final updated = existing.copyWith(
                          name: name,
                          bmdcRegNumber: bmdcController.text.trim(),
                          degrees: degreesController.text.trim(),
                          specialty: specialty,
                          consultationFee: fee,
                        );
                        res = await widget.state.updateDoctor(updated);
                      } else {
                        if (emailController.text.trim().isEmpty || passwordController.text.length < 8) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                              content: Text('Email and password (min 8 chars) are required.'),
                              backgroundColor: AppColors.danger,
                            ),
                          );
                          return;
                        }
                        final newDoc = Doctor(
                          id: '',
                          name: name,
                          nameBn: name,
                          degrees: degreesController.text.trim(),
                          specialty: specialty,
                          specialtyBn: specialty,
                          experienceYears: 8,
                          affiliation: 'Dhaka Central Medical Centre',
                          affiliationBn: 'ঢাকা সেন্ট্রাল মেডিকেল সেন্টার',
                          rating: 5.0,
                          reviewCount: 0,
                          languages: const ['English', 'Bengali'],
                          languagesBn: const ['ইংরেজি', 'বাংলা'],
                          consultationFee: fee,
                          nextAvailable: 'Available (Next 7 Days)',
                          nextAvailableBn: 'স্লট উপলব্ধ',
                          gender: gender,
                          isVerified: true,
                          status: 'active',
                          bmdcRegNumber: bmdcController.text.trim(),
                          email: emailController.text.trim(),
                          phone: '',
                          about: 'BMDC certified physician practicing telemedicine.',
                          aboutBn: 'বিএমডিসি নিবন্ধিত বিশেষজ্ঞ চিকিৎসক।',
                        );
                        res = await widget.state.addDoctor(newDoc, password: passwordController.text);
                      }

                      if (!ctx.mounted) return;
                      if (res.success) {
                        Navigator.pop(ctx);
                        if (mounted) setState(() {});
                      }
                      if (!mounted) return;
                      ScaffoldMessenger.of(this.context).showSnackBar(
                        SnackBar(
                          content: Text(
                            res.success
                                ? (isEditing ? 'Doctor updated in Supabase.' : 'Doctor provisioned in Supabase!')
                                : (res.error ?? 'Operation failed.'),
                          ),
                          backgroundColor: res.success ? AppColors.success : AppColors.danger,
                        ),
                      );
                    },
                    child: Text(isEditing ? 'Save Changes' : 'Register Doctor'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final doctors = widget.state.doctors.where((d) {
      if (_searchQuery.isEmpty) return true;
      return d.name.toLowerCase().contains(_searchQuery.toLowerCase()) ||
          d.bmdcRegNumber.toLowerCase().contains(_searchQuery.toLowerCase()) ||
          d.specialty.toLowerCase().contains(_searchQuery.toLowerCase());
    }).toList();

    return Scaffold(
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.add),
        label: const Text('Add Doctor'),
        backgroundColor: AppColors.primary,
        foregroundColor: Colors.white,
        onPressed: () => _showAddDoctorModal(),
      ),
      body: Column(
        children: [
          // Search & Filter header
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            color: Theme.of(context).cardTheme.color,
            child: TextField(
              controller: _searchController,
              onChanged: (val) => setState(() => _searchQuery = val),
              decoration: InputDecoration(
                hintText: 'Search by doctor name, BMDC, or specialty...',
                prefixIcon: const Icon(Icons.search, size: 20),
                contentPadding: const EdgeInsets.symmetric(vertical: 8),
              ),
            ),
          ),

          // Doctors List
          Expanded(
            child: ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: doctors.length,
              separatorBuilder: (_, _) => const SizedBox(height: 10),
              itemBuilder: (context, idx) {
                final doc = doctors[idx];
                final isActive = doc.status == 'active';

                return Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: Theme.of(context).cardTheme.color,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: AppColors.lightBorder),
                  ),
                  child: Column(
                    children: [
                      Row(
                        children: [
                          CircleAvatar(
                            radius: 24,
                            backgroundColor: AppColors.primary,
                            child: Text(
                              doc.name.substring(4, 5),
                              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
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
                                    const SizedBox(width: 4),
                                    if (doc.isVerified)
                                      const Icon(Icons.verified, color: AppColors.primary, size: 16),
                                  ],
                                ),
                                Text(
                                  'BMDC: ${doc.bmdcRegNumber} • Fee: ৳${doc.consultationFee}',
                                  style: const TextStyle(fontSize: 12, color: AppColors.primary, fontWeight: FontWeight.w600),
                                ),
                                Text(
                                  doc.specialty,
                                  style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted),
                                ),
                              ],
                            ),
                          ),
                          IconButton(
                            icon: const Icon(Icons.edit_outlined, size: 20),
                            onPressed: () => _showAddDoctorModal(doc),
                          ),
                        ],
                      ),
                      const Divider(height: 18),

                      // Action Toggles (Verification & Status)
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          // Verification Toggle
                          InkWell(
                            onTap: () {
                              widget.state.toggleDoctorVerification(doc.id);
                              setState(() {});
                            },
                            child: Row(
                              children: [
                                Icon(
                                  doc.isVerified ? Icons.check_circle : Icons.cancel_outlined,
                                  color: doc.isVerified ? AppColors.success : Colors.grey,
                                  size: 18,
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  doc.isVerified ? 'Verified' : 'Unverified',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.bold,
                                    color: doc.isVerified ? AppColors.success : Colors.grey,
                                  ),
                                ),
                              ],
                            ),
                          ),

                          // Status Switch
                          Row(
                            children: [
                              Text(
                                isActive ? 'Active' : 'Suspended',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.bold,
                                  color: isActive ? AppColors.primary : Colors.red,
                                ),
                              ),
                              const SizedBox(width: 6),
                              Switch(
                                value: isActive,
                                onChanged: (_) {
                                  widget.state.toggleDoctorStatus(doc.id);
                                  setState(() {});
                                },
                              ),
                            ],
                          ),
                        ],
                      ),
                    ],
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
