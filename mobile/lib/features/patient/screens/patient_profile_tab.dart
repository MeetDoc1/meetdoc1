import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/localization/app_translations.dart';
import '../../../shared/widgets/medication_reminder_settings_card.dart';
import '../../../utils/display_id.dart';
import '../../../shared/widgets/medicine_reminder_card.dart';
import '../../auth/login_screen.dart';

class PatientProfileTab extends StatefulWidget {
  final AppState state;

  const PatientProfileTab({super.key, required this.state});

  @override
  State<PatientProfileTab> createState() => _PatientProfileTabState();
}

class _PatientProfileTabState extends State<PatientProfileTab> {
  late TextEditingController _phoneController;
  late TextEditingController _emailController;
  late TextEditingController _ageController;
  late TextEditingController _addressController;
  final TextEditingController _allergyController = TextEditingController();
  final TextEditingController _chronicController = TextEditingController();
  List<String> _allergies = [];
  List<String> _chronicConditions = [];
  String _syncedPatientId = '';
  int _syncedAge = 0;
  List<String> _syncedAllergies = [];
  List<String> _syncedChronicConditions = [];

  @override
  void initState() {
    super.initState();
    unawaited(widget.state.syncPatientsFromSupabase());
    final p = widget.state.currentPatient;
    _syncedPatientId = p.id;
    _syncedAge = p.age;
    _allergies = List<String>.from(p.allergies);
    _chronicConditions = List<String>.from(p.chronicConditions);
    _syncedAllergies = List<String>.from(p.allergies);
    _syncedChronicConditions = List<String>.from(p.chronicConditions);
    _phoneController = TextEditingController(text: p.phone);
    _emailController = TextEditingController(text: p.email);
    _ageController = TextEditingController(text: p.age > 0 ? p.age.toString() : '');
    _addressController = TextEditingController(text: p.address);
  }

  @override
  void didUpdateWidget(covariant PatientProfileTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    final p = widget.state.currentPatient;
    if (p.id != _syncedPatientId ||
        p.age != _syncedAge ||
        !listEquals(p.allergies, _syncedAllergies) ||
        !listEquals(p.chronicConditions, _syncedChronicConditions)) {
      _syncedPatientId = p.id;
      _syncedAge = p.age;
      _syncedAllergies = List<String>.from(p.allergies);
      _syncedChronicConditions = List<String>.from(p.chronicConditions);
      _allergies = List<String>.from(p.allergies);
      _chronicConditions = List<String>.from(p.chronicConditions);
      _phoneController.text = p.phone;
      _emailController.text = p.email;
      _ageController.text = p.age > 0 ? p.age.toString() : '';
      _addressController.text = p.address;
    }
  }

  @override
  void dispose() {
    _phoneController.dispose();
    _emailController.dispose();
    _ageController.dispose();
    _addressController.dispose();
    _allergyController.dispose();
    _chronicController.dispose();
    super.dispose();
  }

  Future<void> _saveProfile() async {
    final isBn = widget.state.language == 'bn';
    final parsedAge = int.tryParse(_ageController.text.trim());
    if (parsedAge == null || parsedAge < 1 || parsedAge > 120) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            isBn
                ? '১ থেকে ১২০ এর মধ্যে সঠিক বয়স লিখুন।'
                : 'Please enter a valid age between 1 and 120.',
          ),
          backgroundColor: AppColors.danger,
        ),
      );
      return;
    }
    final res = await widget.state.updatePatientProfile(
      phone: _phoneController.text.trim(),
      address: _addressController.text.trim(),
      age: parsedAge,
      allergies: _allergies,
      chronicConditions: _chronicConditions,
    );
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          res.success
              ? (isBn ? 'প্রোফাইল সফলভাবে সংরক্ষিত হয়েছে!' : 'Profile updated in Supabase!')
              : (res.error ?? (isBn ? 'প্রোফাইল আপডেট ব্যর্থ হয়েছে।' : 'Profile update failed.')),
        ),
        backgroundColor: res.success ? AppColors.success : AppColors.danger,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final isBn = lang == 'bn';
    final patient = widget.state.currentPatient;
    final genderLabel = switch (patient.gender.toLowerCase()) {
      'male' => isBn ? 'পুরুষ' : 'Male',
      'female' => isBn ? 'মহিলা' : 'Female',
      _ => isBn ? 'অন্যান্য' : 'Other',
    };

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Profile Avatar & Name
          Center(
            child: Column(
              children: [
                CircleAvatar(
                  radius: 40,
                  backgroundColor: AppColors.primary,
                  child: Text(
                    patient.name.substring(0, 1),
                    style: const TextStyle(fontSize: 32, color: Colors.white, fontWeight: FontWeight.bold),
                  ),
                ),
                const SizedBox(height: 10),
                Text(
                  isBn ? patient.nameBn : patient.name,
                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                ),
                Text(
                  '${isBn ? 'আইডি' : 'ID'}: ${formatDisplayId(patient.customId, rawId: patient.id)} • ${isBn ? 'যোগদান' : 'Joined'} ${patient.joinedDate}',
                  style: const TextStyle(fontSize: 12, color: AppColors.lightTextMuted),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),

          // Demographics & Medical Info
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Theme.of(context).cardTheme.color,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.lightBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  isBn ? 'ক্লিনিক্যাল প্রোফাইল' : 'Clinical Profile',
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
                const SizedBox(height: 10),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceAround,
                  children: [
                    _buildInfoColumn(isBn ? 'রক্তের গ্রুপ' : 'Blood Group', patient.bloodGroup.isNotEmpty ? patient.bloodGroup : '—'),
                    _buildInfoColumn(isBn ? 'বয়স' : 'Age', patient.age > 0 ? (isBn ? '${patient.age} বছর' : '${patient.age} yrs') : '—'),
                    _buildInfoColumn(isBn ? 'লিঙ্গ' : 'Gender', genderLabel),
                  ],
                ),
                const Divider(height: 20),
                Text(
                  isBn ? 'জানা অ্যালার্জি:' : 'Known Allergies:',
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 6),
                if (_allergies.isEmpty)
                  Text(isBn ? 'নেই' : 'None', style: const TextStyle(fontSize: 12, color: AppColors.lightTextMuted))
                else
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: _allergies
                        .map((a) => Chip(
                              label: Text(a, style: const TextStyle(fontSize: 11)),
                              backgroundColor: Colors.red.withValues(alpha: 0.1),
                              labelStyle: const TextStyle(color: Colors.red),
                              deleteIconColor: Colors.red,
                              onDeleted: () => setState(() => _allergies.remove(a)),
                              padding: EdgeInsets.zero,
                            ))
                        .toList(),
                  ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _allergyController,
                        decoration: InputDecoration(
                          hintText: isBn ? 'অ্যালার্জি যোগ করুন (যেমন: ধুলাবালি, পেনিসিলিন)' : 'Add allergy (e.g., Dust, Penicillin)',
                          isDense: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    OutlinedButton(
                      onPressed: () {
                        final item = _allergyController.text.trim();
                        if (item.isNotEmpty && !_allergies.contains(item)) {
                          setState(() {
                            _allergies.add(item);
                            _allergyController.clear();
                          });
                        }
                      },
                      child: Text(isBn ? 'যোগ' : 'Add'),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  isBn ? 'দীর্ঘমেয়াদি রোগ:' : 'Chronic Conditions:',
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 6),
                if (_chronicConditions.isEmpty)
                  Text(isBn ? 'নেই' : 'None', style: const TextStyle(fontSize: 12, color: AppColors.lightTextMuted))
                else
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: _chronicConditions
                        .map((c) => Chip(
                              label: Text(c, style: const TextStyle(fontSize: 11)),
                              backgroundColor: Colors.amber.withValues(alpha: 0.15),
                              labelStyle: const TextStyle(color: Color(0xFF92400E)),
                              deleteIconColor: const Color(0xFF92400E),
                              onDeleted: () => setState(() => _chronicConditions.remove(c)),
                              padding: EdgeInsets.zero,
                            ))
                        .toList(),
                  ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _chronicController,
                        decoration: InputDecoration(
                          hintText: isBn ? 'রোগ যোগ করুন (যেমন: অ্যাজমা, ডায়াবেটিস)' : 'Add condition (e.g., Asthma, Diabetes)',
                          isDense: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    OutlinedButton(
                      onPressed: () {
                        final item = _chronicController.text.trim();
                        if (item.isNotEmpty && !_chronicConditions.contains(item)) {
                          setState(() {
                            _chronicConditions.add(item);
                            _chronicController.clear();
                          });
                        }
                      },
                      child: Text(isBn ? 'যোগ' : 'Add'),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),

          // Editable Contact Info
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Theme.of(context).cardTheme.color,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.lightBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  isBn ? 'যোগাযোগের তথ্য' : 'Contact Information',
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _phoneController,
                  decoration: InputDecoration(labelText: isBn ? 'ফোন নম্বর' : 'Phone Number', prefixIcon: const Icon(Icons.phone, size: 18)),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _emailController,
                  readOnly: true,
                  decoration: InputDecoration(labelText: isBn ? 'ইমেইল ঠিকানা' : 'Email Address', prefixIcon: const Icon(Icons.email, size: 18)),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _ageController,
                  keyboardType: TextInputType.number,
                  decoration: InputDecoration(labelText: isBn ? 'বয়স (বছর)' : 'Age (Years)', prefixIcon: const Icon(Icons.cake_outlined, size: 18)),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _addressController,
                  decoration: InputDecoration(labelText: isBn ? 'ঠিকানা' : 'Address', prefixIcon: const Icon(Icons.location_on, size: 18)),
                ),
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: _saveProfile,
                    child: Text(AppTranslations.get('save', lang)),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),

          // App Settings & Preferences
          MedicationReminderSettingsCard(state: widget.state),
          const SizedBox(height: 16),

          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Theme.of(context).cardTheme.color,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.lightBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(AppTranslations.get('settings', lang), style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                const SizedBox(height: 8),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.language_rounded, color: AppColors.primary),
                  title: Text(AppTranslations.get('language', lang)),
                  trailing: SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(value: 'en', label: Text('ENG')),
                      ButtonSegment(value: 'bn', label: Text('বাং')),
                    ],
                    selected: {widget.state.language},
                    onSelectionChanged: (set) => widget.state.setLanguage(set.first),
                  ),
                ),
                const Divider(),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.brightness_6_rounded, color: AppColors.primary),
                  title: Text(AppTranslations.get('theme', lang)),
                  trailing: Switch(
                    value: widget.state.themeMode == ThemeMode.dark,
                    onChanged: (_) => widget.state.toggleTheme(),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),

          // Medicine Dose Reminder Times
          MedicineReminderCard(state: widget.state),
          const SizedBox(height: 16),

          // Demo Role Switcher
          // Logout Button (Real Supabase SignOut)
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              icon: const Icon(Icons.logout, color: Colors.red),
              label: Text(AppTranslations.get('logout', lang), style: const TextStyle(color: Colors.red)),
              style: OutlinedButton.styleFrom(side: const BorderSide(color: Colors.red)),
              onPressed: () async {
                final nav = Navigator.of(context);
                await widget.state.signOut();
                if (!mounted) return;
                nav.pushAndRemoveUntil(
                  MaterialPageRoute(builder: (_) => const LoginScreen()),
                  (r) => false,
                );
              },
            ),
          ),
          const SizedBox(height: 40),
        ],
      ),
    );
  }

  Widget _buildInfoColumn(String label, String value) {
    return Column(
      children: [
        Text(value, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: AppColors.primary)),
        const SizedBox(height: 2),
        Text(label, style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted)),
      ],
    );
  }
}
