import 'package:flutter/material.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/localization/app_translations.dart';
import '../../../shared/widgets/medication_reminder_settings_card.dart';
import '../../auth/login_screen.dart';

class DoctorProfileTab extends StatefulWidget {
  final AppState state;

  const DoctorProfileTab({super.key, required this.state});

  @override
  State<DoctorProfileTab> createState() => _DoctorProfileTabState();
}

class _DoctorProfileTabState extends State<DoctorProfileTab> {
  late TextEditingController _bioController;
  late TextEditingController _phoneController;
  late String _graceStart;
  late String _graceEnd;
  bool _savingGrace = false;

  @override
  void initState() {
    super.initState();
    final d = widget.state.currentDoctor;
    _bioController = TextEditingController(text: d.about);
    _phoneController = TextEditingController(text: d.phone);
    _graceStart = d.graceStartTime;
    _graceEnd = d.graceEndTime;
  }

  Future<void> _pickGraceTime(bool isStart) async {
    final current = isStart ? _graceStart : _graceEnd;
    final parts = current.split(':');
    final initial = TimeOfDay(
      hour: int.tryParse(parts[0]) ?? (isStart ? 22 : 23),
      minute: int.tryParse(parts.length > 1 ? parts[1] : '0') ?? 0,
    );
    final picked = await showTimePicker(context: context, initialTime: initial);
    if (picked == null || !mounted) return;
    final formatted =
        '${picked.hour.toString().padLeft(2, '0')}:${picked.minute.toString().padLeft(2, '0')}';
    setState(() {
      if (isStart) {
        _graceStart = formatted;
      } else {
        _graceEnd = formatted;
      }
    });
  }

  Future<void> _saveGraceWindow() async {
    setState(() => _savingGrace = true);
    final res = await widget.state.updateDoctorGracePeriod(
      doctorId: widget.state.currentDoctor.id,
      graceStart: _graceStart,
      graceEnd: _graceEnd,
    );
    if (!mounted) return;
    setState(() => _savingGrace = false);
    final isBn = widget.state.language == 'bn';
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          res.success
              ? (isBn ? 'গ্রেস পিরিয়ড সংরক্ষিত হয়েছে!' : (res.message ?? 'Grace period saved!'))
              : (res.error ?? (isBn ? 'গ্রেস পিরিয়ড সংরক্ষণ ব্যর্থ হয়েছে।' : 'Failed to save grace period.')),
        ),
        backgroundColor: res.success ? AppColors.success : AppColors.danger,
      ),
    );
  }

  @override
  void dispose() {
    _bioController.dispose();
    _phoneController.dispose();
    super.dispose();
  }

  Future<void> _saveDoctorBio() async {
    final isBn = widget.state.language == 'bn';
    final updated = widget.state.currentDoctor.copyWith(
      about: _bioController.text.trim(),
      phone: _phoneController.text.trim(),
    );
    final res = await widget.state.updateDoctor(updated);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          res.success
              ? (isBn ? 'ডাক্তার প্রোফাইল সংরক্ষিত হয়েছে!' : 'Doctor profile updated in Supabase!')
              : (res.error ?? (isBn ? 'আপডেট ব্যর্থ হয়েছে।' : 'Update failed.')),
        ),
        backgroundColor: res.success ? AppColors.success : AppColors.danger,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final isBn = lang == 'bn';
    final doctor = widget.state.currentDoctor;

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Doctor Header Avatar
          Center(
            child: Column(
              children: [
                CircleAvatar(
                  radius: 38,
                  backgroundColor: AppColors.accent,
                  child: Text(
                    doctor.name.substring(4, 5),
                    style: const TextStyle(fontSize: 32, color: Colors.white, fontWeight: FontWeight.bold),
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      isBn ? doctor.nameBn : doctor.name,
                      style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(width: 4),
                    const Icon(Icons.verified, color: AppColors.primary, size: 18),
                  ],
                ),
                Text(
                  isBn ? doctor.specialtyBn : doctor.specialty,
                  style: const TextStyle(fontSize: 13, color: AppColors.primary, fontWeight: FontWeight.w600),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),

          // Admin Locked Credentials Card
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Theme.of(context).cardTheme.color,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppColors.lightBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      isBn ? 'অফিশিয়াল যোগ্যতা ও সনদ' : 'Official Credentials',
                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(
                        color: Colors.grey.withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.lock, size: 10, color: AppColors.lightTextMuted),
                          const SizedBox(width: 2),
                          Text(isBn ? 'অ্যাডমিন লকড' : 'Admin Locked', style: const TextStyle(fontSize: 9, color: AppColors.lightTextMuted)),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                _buildLockedRow(isBn ? 'বিএমডিসি নম্বর' : 'BMDC Reg Number', doctor.bmdcRegNumber),
                _buildLockedRow(isBn ? 'ডিগ্রি' : 'Degrees', doctor.degrees),
                _buildLockedRow(isBn ? 'হাসপাতাল / প্রতিষ্ঠান' : 'Hospital Affiliation', isBn ? doctor.affiliationBn : doctor.affiliation),
                _buildLockedRow(isBn ? 'পরামর্শ ফি' : 'Consultation Fee', '৳${doctor.consultationFee}'),
                if ((doctor.age ?? widget.state.authAge ?? 0) > 0)
                  _buildLockedRow(isBn ? 'বয়স' : 'Age', isBn ? '${doctor.age ?? widget.state.authAge} বছর' : '${doctor.age ?? widget.state.authAge} yrs'),
              ],
            ),
          ),
          const SizedBox(height: 16),

          // Editable Tele-Consultation Bio
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Theme.of(context).cardTheme.color,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppColors.lightBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  isBn ? 'টেলি-কনসালটেশন পরিচিতি ও যোগাযোগ' : 'Tele-Consultation Bio & Contact',
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _phoneController,
                  decoration: InputDecoration(labelText: isBn ? 'সরাসরি ফোন / এসএমএস' : 'Direct Phone / SMS'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _bioController,
                  maxLines: 4,
                  decoration: InputDecoration(labelText: isBn ? 'পাবলিক চিকিৎসক পরিচিতি' : 'Public Telehealth Introduction'),
                ),
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: _saveDoctorBio,
                    child: Text(AppTranslations.get('save', lang)),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),

          // Assigned Emergency Grace Period Card
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Theme.of(context).cardTheme.color,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppColors.lightBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  isBn ? 'নির্ধারিত গ্রেস পিরিয়ড (বিলম্ব ওভারফ্লো)' : 'Assigned Grace Period (Delay Overflow)',
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
                const SizedBox(height: 4),
                Text(
                  isBn
                      ? 'ডিফল্ট রাত ১০:০০ – ১১:০০। ২০ মিনিটের বেশি বিলম্বিত অ্যাপয়েন্টমেন্ট স্বয়ংক্রিয়ভাবে পরবর্তী খালি স্লট ও এই সময়ে স্থানান্তরিত হয়।'
                      : 'Default 10:00 PM – 11:00 PM. Delayed appointments >20m auto-shift into your next open slots & this window.',
                  style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        icon: const Icon(Icons.access_time, size: 16),
                        label: Text(isBn ? 'শুরু: $_graceStart' : 'Start: $_graceStart'),
                        onPressed: () => _pickGraceTime(true),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton.icon(
                        icon: const Icon(Icons.access_time_filled, size: 16),
                        label: Text(isBn ? 'শেষ: $_graceEnd' : 'End: $_graceEnd'),
                        onPressed: () => _pickGraceTime(false),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton.tonal(
                    onPressed: _savingGrace ? null : _saveGraceWindow,
                    child: Text(
                      _savingGrace
                          ? (isBn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...')
                          : (isBn ? 'গ্রেস পিরিয়ড সংরক্ষণ করুন' : 'Save Grace Period'),
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),

          // Settings (Language, Theme, Pill Reminders)
          MedicationReminderSettingsCard(state: widget.state),
          const SizedBox(height: 16),

          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Theme.of(context).cardTheme.color,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppColors.lightBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(AppTranslations.get('settings', lang), style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                const SizedBox(height: 6),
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

  Widget _buildLockedRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(fontSize: 12, color: AppColors.lightTextMuted)),
          Flexible(
            child: Text(
              value,
              textAlign: TextAlign.right,
              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
            ),
          ),
        ],
      ),
    );
  }
}
