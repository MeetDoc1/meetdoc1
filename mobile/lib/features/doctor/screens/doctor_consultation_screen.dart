import 'dart:async';

import 'package:flutter/material.dart';
import '../../../models/models.dart';
import '../../../core/supabase/supabase_config.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/localization/app_translations.dart';
import '../../../shared/widgets/patient_records_sheet.dart';
import '../../../utils/display_id.dart';
import '../../../shared/widgets/consultation_room_view.dart';
import '../../patient/services/ai_service.dart';

class DoctorConsultationScreen extends StatefulWidget {
  final Appointment appointment;
  final AppState state;

  const DoctorConsultationScreen({
    super.key,
    required this.appointment,
    required this.state,
  });

  @override
  State<DoctorConsultationScreen> createState() => _DoctorConsultationScreenState();
}

class _DoctorConsultationScreenState extends State<DoctorConsultationScreen> with SingleTickerProviderStateMixin {
  late TabController _tabController;

  final _diagnosisController = TextEditingController();
  final _adviceController = TextEditingController();
  final _soapNotesController = TextEditingController();
  final List<PrescriptionItem> _prescribedMeds = [];

  // New medicine controllers
  final _medNameController = TextEditingController();
  final _medDosageController = TextEditingController();
  final _medFreqController = TextEditingController();
  final _medDurationController = TextEditingController();
  final _medInstrController = TextEditingController();
  bool _isDraftingSoap = false;

  Future<void> _draftSoapWithAi(List<MedicalRecordItem> records) async {
    if (_isDraftingSoap) return;
    setState(() => _isDraftingSoap = true);
    try {
      final result = await AiService().draftSoapNotes(
        patientName: widget.appointment.patientName,
        chiefComplaint: widget.appointment.reasonForVisit,
        currentNotes: _soapNotesController.text.trim(),
        sharedRecords: records.map((r) => '${r.title} (${r.type})').toList(),
        language: widget.state.language,
      );
      if (!mounted) return;
      setState(() {
        if (result.soapNotes.isNotEmpty) {
          _soapNotesController.text = result.soapNotes;
        }
        if (result.suggestedDiagnosis.isNotEmpty) {
          _diagnosisController.text = result.suggestedDiagnosis;
        }
        final advice = widget.state.language == 'bn' && result.patientAdviceBn.isNotEmpty
            ? result.patientAdviceBn
            : result.patientAdvice;
        if (advice.isNotEmpty) {
          _adviceController.text = advice;
        }
      });
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Unable to draft SOAP notes right now. You can continue editing manually.'),
        ),
      );
    } finally {
      if (mounted) setState(() => _isDraftingSoap = false);
    }
  }

  @override
  void initState() {
    super.initState();
    unawaited(widget.state.syncPatientsFromSupabase());
    _tabController = TabController(length: 3, vsync: this);

    _diagnosisController.text = widget.appointment.reasonForVisit;
    _adviceController.text = 'Drink plenty of fluids. Rest in a well-ventilated room. Follow up if symptoms persist.';
    _soapNotesController.text =
        'S: Patient reports ${widget.appointment.reasonForVisit}.\nO: Virtual exam - vitals stable, throat erythematous.\nA: Acute upper respiratory tract irritation.\nP: Prescribed oral hydration and symptomatic relief.';

    _prescribedMeds.add(
      PrescriptionItem(
        name: 'Tab. Paracetamol 500mg',
        dosage: '1 tablet',
        frequency: '1-0-1 (After meals)',
        duration: '5 days',
        instructions: 'Take when fever exceeds 100°F',
        instructionsBn: 'জ্বর ১০০ ডিগ্রির বেশি হলে ভরা পেটে খাবেন',
      ),
    );
  }

  @override
  void dispose() {
    _tabController.dispose();
    _diagnosisController.dispose();
    _adviceController.dispose();
    _soapNotesController.dispose();
    _medNameController.dispose();
    _medDosageController.dispose();
    _medFreqController.dispose();
    _medDurationController.dispose();
    _medInstrController.dispose();
    super.dispose();
  }

  void _addMedicine() {
    final name = _medNameController.text.trim();
    if (name.isEmpty) return;

    setState(() {
      _prescribedMeds.add(
        PrescriptionItem(
          name: name,
          dosage: _medDosageController.text.trim().isNotEmpty ? _medDosageController.text.trim() : '1 tablet',
          frequency: _medFreqController.text.trim().isNotEmpty ? _medFreqController.text.trim() : '1-0-1',
          duration: _medDurationController.text.trim().isNotEmpty ? _medDurationController.text.trim() : '7 days',
          instructions: _medInstrController.text.trim().isNotEmpty ? _medInstrController.text.trim() : 'After meal',
        ),
      );

      _medNameController.clear();
      _medDosageController.clear();
      _medFreqController.clear();
      _medDurationController.clear();
      _medInstrController.clear();
    });
  }

  Future<void> _finishConsultation() async {
    final prescription = DigitalPrescription(
      diagnosis: _diagnosisController.text.trim().isNotEmpty
          ? _diagnosisController.text.trim()
          : 'Consultation Evaluation',
      medicines: List.from(_prescribedMeds),
      advice: _adviceController.text.trim(),
      followUpDate: SupabaseConfig.clinicDateIso(7),
    );

    final res = await widget.state.completeConsultation(
      appointmentId: widget.appointment.id,
      notes: _soapNotesController.text.trim(),
      prescription: prescription,
    );

    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          res.success
              ? 'Consultation completed and e-prescription saved in Supabase!'
              : (res.error ?? 'Failed to complete consultation.'),
        ),
        backgroundColor: res.success ? AppColors.success : AppColors.danger,
      ),
    );

    if (res.success) {
      Navigator.pop(context);
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final apt = widget.appointment;
    final patientRecords = widget.state.medicalRecords.where((r) => r.patientId == apt.patientId).toList();

    return Scaffold(
      appBar: AppBar(
        title: Text(
          '${AppTranslations.get('consultationRoom', lang)} • ${formatDisplayId(apt.customId, rawId: apt.id)}',
          style: const TextStyle(fontSize: 15),
        ),
        bottom: TabBar(
          controller: _tabController,
          labelColor: AppColors.primary,
          indicatorColor: AppColors.primary,
          tabs: [
            Tab(icon: const Icon(Icons.videocam_rounded), text: lang == 'bn' ? 'লাইভ ভিডিও' : 'Live Feed'),
            Tab(icon: const Icon(Icons.note_alt_rounded), text: lang == 'bn' ? 'SOAP নোট' : 'SOAP Notes'),
            Tab(icon: const Icon(Icons.medication_rounded), text: lang == 'bn' ? 'প্রেসক্রিপশন' : 'Prescription'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          // Tab 1: Video Call View
          _buildVideoFeedTab(apt),

          // Tab 2: Clinical SOAP Notes & Patient Lab Reports
          _buildSoapNotesTab(patientRecords),

          // Tab 3: Digital Prescription Builder
          _buildPrescriptionBuilderTab(),
        ],
      ),
      bottomNavigationBar: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: Theme.of(context).cardTheme.color,
          border: const Border(top: BorderSide(color: AppColors.lightBorder)),
        ),
        child: FilledButton.icon(
          icon: const Icon(Icons.check_circle_rounded),
          label: Text(
            AppTranslations.get('completeVisit', lang),
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
          ),
          style: FilledButton.styleFrom(backgroundColor: AppColors.success),
          onPressed: _finishConsultation,
        ),
      ),
    );
  }

  Widget _buildVideoFeedTab(Appointment apt) {
    if (apt.callClosed || !widget.state.canDoctorJoinCall(apt)) {
      return ColoredBox(
        color: const Color(0xFF0F172A),
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                CircleAvatar(
                  radius: 44,
                  backgroundColor: AppColors.accent,
                  child: Text(
                    apt.patientName.isNotEmpty ? apt.patientName[0] : 'P',
                    style: const TextStyle(
                      fontSize: 36,
                      color: Colors.white,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Text(
                  apt.patientName,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  apt.callClosed
                      ? 'This video consultation has ended and cannot be re-entered.'
                      : 'Video room is currently unavailable for this appointment.',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Colors.white70, fontSize: 12),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return ConsultationRoomView(
      appointment: apt,
      role: 'doctor',
      state: widget.state,
      localDisplayName: widget.state.currentDoctor.name,
      localEmail: widget.state.currentDoctor.email,
      embedded: true,
    );
  }

  Widget _buildSoapNotesTab(List<MedicalRecordItem> patientRecords) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final muted = isDark ? AppColors.darkTextMuted : AppColors.lightTextMuted;
    final border = isDark ? AppColors.darkBorder : AppColors.lightBorder;
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Expanded(
                child: Text(
                  'SOAP Clinical Notes',
                  style: TextStyle(fontWeight: FontWeight.w600, fontSize: 16),
                ),
              ),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(0, 36),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                ),
                onPressed: _isDraftingSoap ? null : () => _draftSoapWithAi(patientRecords),
                icon: _isDraftingSoap
                    ? const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.edit_note_rounded, size: 16),
                label: Text(
                  _isDraftingSoap ? 'Drafting' : 'Draft with AI',
                  style: const TextStyle(fontSize: 12.5),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            'Subjective, Objective, Assessment, and Plan',
            style: TextStyle(fontSize: 12.5, color: muted),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _soapNotesController,
            maxLines: 8,
            decoration: const InputDecoration(
              hintText: 'Observations, vitals, findings, and plan',
            ),
          ),
          const SizedBox(height: 16),

          // Patient Allergies & Chronic Conditions Banner
          Builder(
            builder: (context) {
              PatientProfile? patProfile;
              for (final p in widget.state.patients) {
                if (p.id == widget.appointment.patientId) {
                  patProfile = p;
                  break;
                }
              }
              if (patProfile == null) return const SizedBox.shrink();
              return Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                margin: const EdgeInsets.only(bottom: 14),
                decoration: BoxDecoration(
                  color: Theme.of(context).cardTheme.color,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Allergies: ${patProfile.allergies.isNotEmpty ? patProfile.allergies.join(', ') : 'None'}',
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w500,
                        color: patProfile.allergies.isNotEmpty ? AppColors.danger : muted,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Chronic conditions: ${patProfile.chronicConditions.isNotEmpty ? patProfile.chronicConditions.join(', ') : 'None'}',
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w500,
                        color: patProfile.chronicConditions.isNotEmpty ? AppColors.warning : muted,
                      ),
                    ),
                  ],
                ),
              );
            },
          ),

          // Patient Shared Lab Reports
          Text(
            'Patient Shared Reports (${patientRecords.length})',
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
          ),
          const SizedBox(height: 8),
          ...patientRecords.map((r) => Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Theme.of(context).cardTheme.color,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: AppColors.lightBorder),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.description_rounded, color: AppColors.primary, size: 20),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(r.title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                          Text('${r.date} • ${r.fileSize}', style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted)),
                        ],
                      ),
                    ),
                    OutlinedButton(
                      style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 10)),
                      child: const Text('View', style: TextStyle(fontSize: 11)),
                      onPressed: () => showMedicalRecordDetailDialog(
                        context,
                        widget.state,
                        r,
                      ),
                    ),
                  ],
                ),
              )),
        ],
      ),
    );
  }

  Widget _buildPrescriptionBuilderTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Digital E-Prescription Builder', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          const SizedBox(height: 12),
          TextField(
            controller: _diagnosisController,
            decoration: const InputDecoration(labelText: 'Primary Clinical Diagnosis'),
          ),
          const SizedBox(height: 16),

          // Prescribed Medicines List
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Medications (${_prescribedMeds.length})', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
              TextButton.icon(
                icon: const Icon(Icons.add, size: 16),
                label: const Text('Add Drug'),
                onPressed: () => _showAddMedicineModal(),
              ),
            ],
          ),
          const SizedBox(height: 8),
          ..._prescribedMeds.map((m) => Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Theme.of(context).cardTheme.color,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: AppColors.lightBorder),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.medication, color: AppColors.primary, size: 22),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(m.name, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                          Text('${m.dosage} • ${m.frequency} • ${m.duration}', style: const TextStyle(fontSize: 11, color: AppColors.lightTextBody)),
                          Text('Instructions: ${m.instructions}', style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted)),
                        ],
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.delete_outline, size: 18, color: Colors.red),
                      onPressed: () => setState(() => _prescribedMeds.remove(m)),
                    ),
                  ],
                ),
              )),
          const SizedBox(height: 16),

          TextField(
            controller: _adviceController,
            maxLines: 3,
            decoration: const InputDecoration(labelText: 'General Advice & Dietary Directives'),
          ),
          const SizedBox(height: 40),
        ],
      ),
    );
  }

  void _showAddMedicineModal() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => Container(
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
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Add Prescribed Drug', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
            const SizedBox(height: 12),
            TextField(
              controller: _medNameController,
              decoration: const InputDecoration(labelText: 'Medicine Name & Strength (e.g. Tab. Cefixime 200mg)'),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              children: ['1+0+1', '1+1+1', '1+0+0', '0+0+1'].map((preset) {
                return ActionChip(
                  label: Text(preset, style: const TextStyle(fontSize: 11)),
                  onPressed: () => _medFreqController.text = preset,
                  visualDensity: VisualDensity.compact,
                );
              }).toList(),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _medDosageController,
                    decoration: const InputDecoration(labelText: 'Dosage (e.g. 1 tab)'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _medFreqController,
                    decoration: const InputDecoration(labelText: 'Frequency (e.g. 1-0-1)'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              children: ['1+0+1', '1+1+1', '1+0+0', '0+0+1'].map((preset) {
                return ActionChip(
                  label: Text(preset, style: const TextStyle(fontSize: 11)),
                  onPressed: () => _medFreqController.text = preset,
                  visualDensity: VisualDensity.compact,
                );
              }).toList(),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _medDurationController,
                    decoration: const InputDecoration(labelText: 'Duration (e.g. 7 days)'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _medInstrController,
                    decoration: const InputDecoration(labelText: 'Instructions (e.g. After meal)'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              height: 46,
              child: FilledButton(
                onPressed: () {
                  _addMedicine();
                  Navigator.pop(context);
                },
                child: const Text('Add to Prescription'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
