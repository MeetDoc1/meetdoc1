import 'dart:async';

import 'package:flutter/material.dart';
import '../../../models/models.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/localization/app_translations.dart';
import '../services/ai_service.dart';

class MedicalRecordsTab extends StatefulWidget {
  final AppState state;

  const MedicalRecordsTab({super.key, required this.state});

  @override
  State<MedicalRecordsTab> createState() => _MedicalRecordsTabState();
}

class _MedicalRecordsTabState extends State<MedicalRecordsTab> {
  MedicalRecordItem? _selectedRecord;
  String _interpretationLang = 'en';
  bool _isAnalyzing = false;
  final Map<String, InterpretRecordResult> _aiInterpretations = {};

  Future<void> _analyzeRecordWithAi(MedicalRecordItem record) async {
    if (_isAnalyzing) return;
    setState(() => _isAnalyzing = true);
    try {
      final result = await AiService().interpretRecord(
        title: record.title,
        recordType: record.type,
        fileName: record.fileName,
        textExcerpt: record.interpretation?.summary,
      );
      if (!mounted) return;
      setState(() => _aiInterpretations[record.id] = result);
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            widget.state.language == 'bn'
                ? 'এই মুহূর্তে রিপোর্ট বিশ্লেষণ করা যায়নি।'
                : 'Could not analyze record right now.',
          ),
        ),
      );
    } finally {
      if (mounted) setState(() => _isAnalyzing = false);
    }
  }

  @override
  void initState() {
    super.initState();
    unawaited(widget.state.syncPatientsFromSupabase());
  }

  void _showUploadDialog() {
    final titleController = TextEditingController();
    String selectedType = 'Lab Report';
    final lang = widget.state.language;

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
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: Colors.grey.withValues(alpha: 0.3),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 14),
              Text(
                lang == 'bn' ? 'মেডিক্যাল ফাইল আপলোড' : 'Upload Medical Document',
                style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 4),
              Text(
                lang == 'bn'
                    ? 'ডাক্তারের পর্যালোচনার জন্য ডায়াগনস্টিক ল্যাব রিপোর্ট বা প্রেসক্রিপশন আপলোড করুন।'
                    : 'Upload diagnostic lab reports or prescriptions for doctor review (Demo simulation).',
                style: const TextStyle(fontSize: 12, color: AppColors.lightTextMuted),
              ),
              const SizedBox(height: 16),
              DropdownButtonFormField<String>(
                initialValue: selectedType,
                decoration: InputDecoration(
                  labelText: lang == 'bn' ? 'নথির ধরন' : 'Document Type',
                ),
                items: [
                  DropdownMenuItem(
                    value: 'Lab Report',
                    child: Text(
                      lang == 'bn'
                          ? 'ল্যাব রিপোর্ট (রক্ত / মূত্র / প্যাথলজি)'
                          : 'Lab Report (Blood / Urine / Pathology)',
                    ),
                  ),
                  DropdownMenuItem(
                    value: 'Prescription',
                    child: Text(
                      lang == 'bn' ? 'বাইরের প্রেসক্রিপশন' : 'Outside Prescription',
                    ),
                  ),
                  DropdownMenuItem(
                    value: 'Imaging',
                    child: Text(
                      lang == 'bn'
                          ? 'ইমেজিং (এক্স-রে, এমআরআই, সিটি)'
                          : 'Imaging (X-Ray, MRI, CT)',
                    ),
                  ),
                ],
                onChanged: (val) {
                  if (val != null) setModalState(() => selectedType = val);
                },
              ),
              const SizedBox(height: 12),
              TextField(
                controller: titleController,
                decoration: InputDecoration(
                  labelText: lang == 'bn' ? 'নথির শিরোনাম' : 'Document Title',
                  hintText: lang == 'bn'
                      ? 'যেমন: সিবিসি রক্ত পরীক্ষা'
                      : 'e.g. CBC Blood Test Popular Diagnostic',
                ),
              ),
              const SizedBox(height: 18),
              SizedBox(
                width: double.infinity,
                height: 48,
                child: FilledButton.icon(
                  icon: const Icon(Icons.cloud_upload_rounded),
                  label: Text(lang == 'bn' ? 'সুপাবেজে সংরক্ষণ করুন' : 'Save Record to Supabase'),
                  onPressed: () async {
                    final title = titleController.text.trim();
                    if (title.isEmpty) return;

                    final messenger = ScaffoldMessenger.of(this.context);
                    final fileName = '${title.toLowerCase().replaceAll(' ', '_')}.pdf';
                    Navigator.pop(ctx);

                    final res = await widget.state.uploadMedicalRecord(
                      title: title,
                      type: selectedType,
                      fileName: fileName,
                    );

                    if (!mounted) return;
                    if (res.success && widget.state.medicalRecords.isNotEmpty) {
                      setState(() => _selectedRecord = widget.state.medicalRecords.first);
                    }

                    messenger.showSnackBar(
                      SnackBar(
                        content: Text(
                          res.success
                              ? (lang == 'bn' ? 'নথি সুপাবেজে সংরক্ষিত হয়েছে' : 'Medical record saved to Supabase!')
                              : (res.error ??
                                  (lang == 'bn'
                                      ? 'মেডিক্যাল নথি সংরক্ষণ করা যায়নি।'
                                      : 'Failed to save medical record.')),
                        ),
                        backgroundColor: res.success ? AppColors.success : AppColors.danger,
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    return ListenableBuilder(
      listenable: widget.state,
      builder: (context, _) {
        final patient = widget.state.currentPatient;
        final records = widget.state.medicalRecords;
        final activeRecord =
            _selectedRecord ?? (records.isNotEmpty ? records.first : null);

        return Scaffold(
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.add_rounded),
        label: Text(lang == 'bn' ? 'আপলোড করুন' : 'Upload'),
        backgroundColor: AppColors.primary,
        foregroundColor: Colors.white,
        onPressed: _showUploadDialog,
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Top Section Header
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  '${AppTranslations.get('records', lang)} (${records.length})',
                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                ),
                TextButton.icon(
                  icon: const Icon(Icons.upload_file_rounded, size: 16),
                  label: Text(lang == 'bn' ? 'নতুন ফাইল' : 'New File'),
                  onPressed: _showUploadDialog,
                ),
              ],
            ),
            const SizedBox(height: 10),

            // Allergies & Chronic Conditions Summary Card
            Container(
              width: double.infinity,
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
                    lang == 'bn' ? 'অ্যালার্জি (Known Allergies)' : 'Known Allergies',
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      color: AppColors.lightTextMuted,
                    ),
                  ),
                  const SizedBox(height: 6),
                  if (patient.allergies.isEmpty)
                    Text(
                      lang == 'bn' ? 'কোনো অ্যালার্জি নেই' : 'None recorded',
                      style: const TextStyle(fontSize: 12.5, color: AppColors.lightTextMuted),
                    )
                  else
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: patient.allergies
                          .map((a) => Chip(
                                label: Text(a, style: const TextStyle(fontSize: 11.5)),
                                backgroundColor: Colors.red.withValues(alpha: 0.1),
                                labelStyle: const TextStyle(color: Colors.red, fontWeight: FontWeight.w600),
                                padding: EdgeInsets.zero,
                                materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                              ))
                          .toList(),
                    ),
                  const Divider(height: 18),
                  Text(
                    lang == 'bn' ? 'দীর্ঘমেয়াদী রোগ (Chronic Conditions)' : 'Chronic Conditions',
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      color: AppColors.lightTextMuted,
                    ),
                  ),
                  const SizedBox(height: 6),
                  if (patient.chronicConditions.isEmpty)
                    Text(
                      lang == 'bn' ? 'কোনো দীর্ঘমেয়াদী রোগ নেই' : 'None recorded',
                      style: const TextStyle(fontSize: 12.5, color: AppColors.lightTextMuted),
                    )
                  else
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: patient.chronicConditions
                          .map((c) => Chip(
                                label: Text(c, style: const TextStyle(fontSize: 11.5)),
                                backgroundColor: Colors.amber.withValues(alpha: 0.16),
                                labelStyle: const TextStyle(color: Color(0xFF92400E), fontWeight: FontWeight.w600),
                                padding: EdgeInsets.zero,
                                materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                              ))
                          .toList(),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 12),

            // Horizontal Document Cards Carousel
            SizedBox(
              height: 120,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: records.length,
                separatorBuilder: (_, _) => const SizedBox(width: 10),
                itemBuilder: (context, idx) {
                  final rec = records[idx];
                  final isSelected = activeRecord?.id == rec.id;

                  return GestureDetector(
                    onTap: () => setState(() => _selectedRecord = rec),
                    child: Container(
                      width: 220,
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: isSelected ? AppColors.primary.withValues(alpha: 0.1) : Theme.of(context).cardTheme.color,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: isSelected ? AppColors.primary : AppColors.lightBorder,
                          width: isSelected ? 2 : 1,
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Row(
                            children: [
                              Icon(
                                rec.type == 'Prescription' ? Icons.medication_rounded : Icons.description_rounded,
                                color: AppColors.primary,
                                size: 20,
                              ),
                              const SizedBox(width: 6),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                decoration: BoxDecoration(
                                  color: AppColors.primary.withValues(alpha: 0.12),
                                  borderRadius: BorderRadius.circular(4),
                                ),
                                child: Text(rec.type, style: const TextStyle(fontSize: 9, fontWeight: FontWeight.bold, color: AppColors.primary)),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Text(
                            lang == 'bn' ? rec.titleBn : rec.title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            '${rec.date} • ${rec.fileSize}',
                            style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
            const SizedBox(height: 20),

            // Document Inspection & Interpretation Panel
            if (activeRecord != null) ...[
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Theme.of(context).cardTheme.color,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: AppColors.lightBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Document Header
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                lang == 'bn' ? activeRecord.titleBn : activeRecord.title,
                                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                              ),
                              Text(
                                '${activeRecord.doctorName} • ${activeRecord.date}',
                                style: const TextStyle(fontSize: 12, color: AppColors.lightTextMuted),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          icon: const Icon(Icons.download_rounded, color: AppColors.primary),
                          onPressed: () {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(
                                content: Text('Downloaded: ${activeRecord.fileName}'),
                                backgroundColor: AppColors.primary,
                              ),
                            );
                          },
                        ),
                      ],
                    ),
                    const Divider(height: 24),

                    // Interpretation Header with AI Action & Bilingual Switcher
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            lang == 'bn' ? 'রিপোর্ট বিশ্লেষণ' : 'Clinical Interpretation',
                            style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                          ),
                        ),
                        TextButton(
                          style: TextButton.styleFrom(
                            minimumSize: const Size(0, 32),
                            padding: const EdgeInsets.symmetric(horizontal: 10),
                          ),
                          onPressed: _isAnalyzing ? null : () => _analyzeRecordWithAi(activeRecord),
                          child: Text(
                            _isAnalyzing
                                ? (lang == 'bn' ? 'বিশ্লেষণ চলছে' : 'Analyzing')
                                : (lang == 'bn' ? 'AI দিয়ে দেখুন' : 'Analyze with AI'),
                            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                          ),
                        ),
                        const SizedBox(width: 6),
                        // Language switcher
                        Row(
                          children: [
                            GestureDetector(
                              onTap: () => setState(() => _interpretationLang = 'en'),
                              child: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                decoration: BoxDecoration(
                                  color: _interpretationLang == 'en' ? AppColors.primary : Colors.transparent,
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Text(
                                  'ENG',
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.bold,
                                    color: _interpretationLang == 'en' ? Colors.white : AppColors.lightTextMuted,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 4),
                            GestureDetector(
                              onTap: () => setState(() => _interpretationLang = 'bn'),
                              child: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                decoration: BoxDecoration(
                                  color: _interpretationLang == 'bn' ? AppColors.primary : Colors.transparent,
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Text(
                                  'বাং',
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.bold,
                                    color: _interpretationLang == 'bn' ? Colors.white : AppColors.lightTextMuted,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),

                    if (_aiInterpretations[activeRecord.id] != null) ...[
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppColors.primary.withValues(alpha: 0.08),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          _interpretationLang == 'bn' &&
                                  _aiInterpretations[activeRecord.id]!.summaryBn.isNotEmpty
                              ? _aiInterpretations[activeRecord.id]!.summaryBn
                              : _aiInterpretations[activeRecord.id]!.summary,
                          style: const TextStyle(fontSize: 12.5, height: 1.5, fontWeight: FontWeight.w500),
                        ),
                      ),
                      const SizedBox(height: 10),
                      ...(_interpretationLang == 'bn' &&
                                  _aiInterpretations[activeRecord.id]!.findingsBn.isNotEmpty
                              ? _aiInterpretations[activeRecord.id]!.findingsBn
                              : _aiInterpretations[activeRecord.id]!.findings)
                          .map((f) => Padding(
                                padding: const EdgeInsets.only(bottom: 6),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Text('• ', style: TextStyle(color: AppColors.primary, fontWeight: FontWeight.w600)),
                                    Expanded(child: Text(f, style: const TextStyle(fontSize: 12))),
                                  ],
                                ),
                              )),
                    ] else if (activeRecord.interpretation != null) ...[
                      // Summary text
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppColors.primary.withValues(alpha: 0.08),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          _interpretationLang == 'bn'
                              ? activeRecord.interpretation!.summaryBn
                              : activeRecord.interpretation!.summary,
                          style: const TextStyle(fontSize: 12, height: 1.5, fontWeight: FontWeight.w600),
                        ),
                      ),
                      const SizedBox(height: 12),

                      // Key findings
                      Text(
                        _interpretationLang == 'bn' ? 'মূল বিষয়সমূহ:' : 'Key Findings & Directives:',
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                      ),
                      const SizedBox(height: 6),
                      ...(_interpretationLang == 'bn'
                              ? activeRecord.interpretation!.findingsBn
                              : activeRecord.interpretation!.findings)
                          .map((f) => Padding(
                                padding: const EdgeInsets.only(bottom: 6),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Text('• ', style: TextStyle(color: AppColors.primary, fontWeight: FontWeight.bold)),
                                    Expanded(child: Text(f, style: const TextStyle(fontSize: 12))),
                                  ],
                                ),
                              )),

                      // Medicines table if prescription
                      if (activeRecord.interpretation!.medicines.isNotEmpty) ...[
                        const SizedBox(height: 10),
                        Text(
                          _interpretationLang == 'bn' ? 'নির্দেশিত ওষুধ তালিকা:' : 'Prescribed Medications:',
                          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                        ),
                        const SizedBox(height: 6),
                        ...activeRecord.interpretation!.medicines.map((m) => Container(
                              margin: const EdgeInsets.only(bottom: 6),
                              padding: const EdgeInsets.all(8),
                              decoration: BoxDecoration(
                                color: AppColors.lightCardAlt,
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(m['name'] ?? '', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
                                  Text('${m['dosage']} • ${m['frequency']}', style: const TextStyle(fontSize: 11, color: AppColors.primary)),
                                ],
                              ),
                            )),
                      ],
                    ],
                  ],
                ),
              ),
            ],
            const SizedBox(height: 80),
          ],
        ),
      ),
        );
      },
    );
  }
}
