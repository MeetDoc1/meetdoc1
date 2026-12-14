import 'package:flutter/material.dart';
import '../../../models/models.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/localization/app_translations.dart';
import '../../../utils/schedule_utils.dart';

class DoctorScheduleScreen extends StatefulWidget {
  final AppState state;
  final int initialTab;

  const DoctorScheduleScreen({
    super.key,
    required this.state,
    this.initialTab = 0,
  });

  @override
  State<DoctorScheduleScreen> createState() => _DoctorScheduleScreenState();
}

class _DoctorScheduleScreenState extends State<DoctorScheduleScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  late List<DoctorScheduleDay> _schedule;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(
      length: 2,
      vsync: this,
      initialIndex: widget.initialTab.clamp(0, 1),
    );
    final docId = widget.state.currentDoctor.id;
    _schedule = widget.state
        .getScheduleForDoctor(docId)
        .map((s) => s.copyWith())
        .toList();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  void _saveSchedule() {
    widget.state.updateDoctorSchedule(widget.state.currentDoctor.id, _schedule);
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Weekly availability updated successfully!'),
        backgroundColor: AppColors.success,
      ),
    );
  }

  Future<String?> _pickTime(BuildContext context, String initialTime) async {
    final parts = initialTime.split(':');
    final initial = parts.length >= 2
        ? TimeOfDay(
            hour: int.tryParse(parts[0]) ?? 9,
            minute: int.tryParse(parts[1]) ?? 0,
          )
        : const TimeOfDay(hour: 9, minute: 0);

    final picked = await showTimePicker(
      context: context,
      initialTime: initial,
    );

    if (picked != null) {
      return '${picked.hour.toString().padLeft(2, '0')}:${picked.minute.toString().padLeft(2, '0')}';
    }
    return null;
  }

  void _showEditIntervalsModal(DoctorScheduleDay daySched) {
    bool isAvail = daySched.isAvailable;
    final tempIntervals = daySched.intervals.map((i) => i.copyWith()).toList();
    String? validationError;

    final lang = widget.state.language;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) {
          final validation = validateDayIntervals(tempIntervals);
          validationError = validation.isValid ? null : validation.error;
          final previewSlots = isAvail ? generateSlotsForIntervals(tempIntervals) : <String>[];

          return Container(
            constraints: BoxConstraints(
              maxHeight: MediaQuery.of(context).size.height * 0.88,
            ),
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
                const SizedBox(height: 12),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          lang == 'bn'
                              ? '${daySched.day}-এর কর্মঘণ্টা নির্ধারণ'
                              : 'Manage Availability — ${daySched.day}',
                          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                        ),
                        Text(
                          lang == 'bn'
                              ? 'প্রতিটি অ্যাপয়েন্টমেন্ট নির্দিষ্ট ৩০ মিনিট।'
                              : 'Each appointment is strictly 30 minutes.',
                          style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted),
                        ),
                      ],
                    ),
                    IconButton(
                      icon: const Icon(Icons.close_rounded),
                      onPressed: () => Navigator.pop(ctx),
                    ),
                  ],
                ),
                const Divider(height: 20),

                // Toggle availability switch
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    lang == 'bn'
                        ? '${daySched.day}-এ পরামর্শের জন্য উপলব্ধ'
                        : 'Available on ${daySched.day}',
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                  ),
                  subtitle: Text(
                    isAvail
                        ? (lang == 'bn' ? 'রোগীরা নির্দিষ্ট ৩০ মিনিটের স্লটে বুক করতে পারবেন' : 'Patients can book 30-min consultation slots')
                        : (lang == 'bn' ? 'এই বারে কোনো রোগী বুকিং করতে পারবেন না' : 'Unavailable for bookings on this day'),
                    style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted),
                  ),
                  value: isAvail,
                  onChanged: (val) {
                    setModalState(() {
                      isAvail = val;
                      if (isAvail && tempIntervals.isEmpty) {
                        tempIntervals.add(TimeInterval(startTime: '09:00', endTime: '13:00'));
                      }
                    });
                  },
                ),

                const SizedBox(height: 10),

                if (isAvail) ...[
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        lang == 'bn'
                            ? 'সময়ানুক্রমিক বিরতি (${tempIntervals.length}):'
                            : 'Availability Intervals (${tempIntervals.length}):',
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                      ),
                      TextButton.icon(
                        icon: const Icon(Icons.add_rounded, size: 16),
                        label: Text(lang == 'bn' ? 'স্লট যোগ করুন' : 'Add Time Slot'),
                        onPressed: () {
                          setModalState(() {
                            String defStart = '09:00';
                            String defEnd = '12:00';
                            if (tempIntervals.isNotEmpty) {
                              final last = tempIntervals.last;
                              final endMins = timeToMinutes(last.endTime);
                              final nextStartMins = (endMins + 60).clamp(0, 22 * 60);
                              final nextEndMins = (nextStartMins + 120).clamp(0, 23 * 60);
                              defStart = minutesToTime(nextStartMins);
                              defEnd = minutesToTime(nextEndMins);
                            }
                            tempIntervals.add(TimeInterval(startTime: defStart, endTime: defEnd));
                          });
                        },
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),

                  if (tempIntervals.isEmpty)
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: Colors.grey.withValues(alpha: 0.08),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Center(
                        child: Text(
                          lang == 'bn'
                              ? 'কোনো সময় বিরতি যোগ করা হয়নি। উপরে "স্লট যোগ করুন"-এ চাপুন।'
                              : 'No intervals configured. Tap "Add Time Slot" above.',
                          style: const TextStyle(fontSize: 12, color: AppColors.lightTextMuted),
                        ),
                      ),
                    )
                  else
                    Flexible(
                      child: ListView.separated(
                        shrinkWrap: true,
                        itemCount: tempIntervals.length,
                        separatorBuilder: (_, _) => const SizedBox(height: 8),
                        itemBuilder: (context, idx) {
                          final intv = tempIntervals[idx];
                          final count = generateSlotsForIntervals([intv]).length;

                          return Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                            decoration: BoxDecoration(
                              color: AppColors.lightCardAlt,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(color: AppColors.lightBorder),
                            ),
                            child: Row(
                              children: [
                                Text(
                                  '#${idx + 1}',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 12,
                                    color: AppColors.lightTextMuted,
                                  ),
                                ),
                                const SizedBox(width: 8),
                                InkWell(
                                  onTap: () async {
                                    final picked = await _pickTime(context, intv.startTime);
                                    if (picked != null) {
                                      setModalState(() => intv.startTime = picked);
                                    }
                                  },
                                  borderRadius: BorderRadius.circular(6),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                    decoration: BoxDecoration(
                                      color: Theme.of(context).cardTheme.color,
                                      borderRadius: BorderRadius.circular(6),
                                      border: Border.all(color: AppColors.lightBorder),
                                    ),
                                    child: Text(
                                      formatTime12Hour(intv.startTime),
                                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                                    ),
                                  ),
                                ),
                                const Padding(
                                  padding: EdgeInsets.symmetric(horizontal: 6),
                                  child: Text('–', style: TextStyle(fontWeight: FontWeight.bold)),
                                ),
                                InkWell(
                                  onTap: () async {
                                    final picked = await _pickTime(context, intv.endTime);
                                    if (picked != null) {
                                      setModalState(() => intv.endTime = picked);
                                    }
                                  },
                                  borderRadius: BorderRadius.circular(6),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                    decoration: BoxDecoration(
                                      color: Theme.of(context).cardTheme.color,
                                      borderRadius: BorderRadius.circular(6),
                                      border: Border.all(color: AppColors.lightBorder),
                                    ),
                                    child: Text(
                                      formatTime12Hour(intv.endTime),
                                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                                    ),
                                  ),
                                ),
                                const Spacer(),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                  decoration: BoxDecoration(
                                    color: count > 0 ? const Color(0xFFDCFCE7) : const Color(0xFFFEE2E2),
                                    borderRadius: BorderRadius.circular(4),
                                  ),
                                  child: Text(
                                    '$count slots',
                                    style: TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.bold,
                                      color: count > 0 ? const Color(0xFF166534) : const Color(0xFF991B1B),
                                    ),
                                  ),
                                ),
                                IconButton(
                                  icon: const Icon(Icons.delete_outline_rounded, color: Colors.red, size: 18),
                                  onPressed: () {
                                    setModalState(() => tempIntervals.removeAt(idx));
                                  },
                                ),
                              ],
                            ),
                          );
                        },
                      ),
                    ),

                  if (validationError != null) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEE2E2),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: const Color(0xFFFCA5A5)),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.error_outline_rounded, color: Colors.red, size: 16),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              validationError!,
                              style: const TextStyle(fontSize: 11, color: Color(0xFF991B1B), fontWeight: FontWeight.bold),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],

                  if (previewSlots.isNotEmpty && validationError == null) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppColors.primary.withValues(alpha: 0.06),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: AppColors.primary.withValues(alpha: 0.2)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(
                                lang == 'bn'
                                    ? 'উৎপাদিত ৩০ মিনিটের স্লটসমূহ (${previewSlots.length}):'
                                    : 'Generated 30-min Slots (${previewSlots.length}):',
                                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: AppColors.primary),
                              ),
                              const Text('30m fixed', style: TextStyle(fontSize: 10, color: AppColors.lightTextMuted)),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Wrap(
                            spacing: 4,
                            runSpacing: 4,
                            children: previewSlots
                                .map((s) => Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                      decoration: BoxDecoration(
                                        color: Colors.white,
                                        borderRadius: BorderRadius.circular(4),
                                        border: Border.all(color: AppColors.lightBorder),
                                      ),
                                      child: Text(
                                        formatTime12Hour(s),
                                        style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600),
                                      ),
                                    ))
                                .toList(),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],

                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  height: 46,
                  child: FilledButton(
                    onPressed: isAvail && (tempIntervals.isEmpty || validationError != null)
                        ? null
                        : () {
                            setState(() {
                              daySched.isAvailable = isAvail && tempIntervals.isNotEmpty;
                              daySched.intervals = isAvail ? tempIntervals : [];
                              if (tempIntervals.isNotEmpty) {
                                daySched.startTime = tempIntervals.first.startTime;
                                daySched.endTime = tempIntervals.last.endTime;
                              }
                            });
                            Navigator.pop(ctx);
                          },
                    child: Text(lang == 'bn' ? 'পরিবর্তন প্রয়োগ করুন' : 'Apply Changes'),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  void _showAddBlackoutModal() {
    final reasonController = TextEditingController();
    DateTime pickedDate = DateTime.now().add(const Duration(days: 4));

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
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Add Blackout / Leave Date', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
              const SizedBox(height: 6),
              const Text('Block patient slot bookings for emergency leaves or conferences.', style: TextStyle(fontSize: 12, color: AppColors.lightTextMuted)),
              const SizedBox(height: 14),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'Selected Date: ${pickedDate.year}-${pickedDate.month.toString().padLeft(2, '0')}-${pickedDate.day.toString().padLeft(2, '0')}',
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                  ),
                  TextButton.icon(
                    icon: const Icon(Icons.edit_calendar, size: 16),
                    label: const Text('Change'),
                    onPressed: () async {
                      final d = await showDatePicker(
                        context: context,
                        initialDate: pickedDate,
                        firstDate: DateTime.now().add(const Duration(days: 1)),
                        lastDate: DateTime.now().add(const Duration(days: 30)),
                      );
                      if (d != null) {
                        setModalState(() => pickedDate = d);
                      }
                    },
                  ),
                ],
              ),
              const SizedBox(height: 10),
              TextField(
                controller: reasonController,
                decoration: const InputDecoration(labelText: 'Reason for Leave (e.g. CME Seminar)'),
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                height: 48,
                child: FilledButton(
                  onPressed: () {
                    final dateStr =
                        '${pickedDate.year}-${pickedDate.month.toString().padLeft(2, '0')}-${pickedDate.day.toString().padLeft(2, '0')}';
                    final reason = reasonController.text.trim().isNotEmpty
                        ? reasonController.text.trim()
                        : 'Doctor Personal Leave';

                    widget.state.addBlackoutDate(
                      widget.state.currentDoctor.id,
                      dateStr,
                      reason,
                      reason,
                    );
                    Navigator.pop(ctx);
                    setState(() {});
                  },
                  child: const Text('Block Date & Save'),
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
    final doctorId = widget.state.currentDoctor.id;
    final blackoutList = widget.state.blackoutDates.where((b) => b.doctorId == doctorId).toList();

    return Scaffold(
      appBar: AppBar(
        title: Text(AppTranslations.get('availabilityEditor', lang)),
        bottom: TabBar(
          controller: _tabController,
          labelColor: AppColors.primary,
          indicatorColor: AppColors.primary,
          tabs: [
            Tab(text: lang == 'bn' ? 'সাপ্তাহিক রুটিন' : 'Weekly Routine'),
            Tab(text: '${AppTranslations.get('blackoutDates', lang)} (${blackoutList.length})'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          // Tab 1: Weekly availability editor
          SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                ..._schedule.map((daySched) {
                  final intervals = daySched.intervals;
                  final isAvailable = daySched.isAvailable && intervals.isNotEmpty;
                  final slotCount = isAvailable ? generateSlotsForIntervals(intervals).length : 0;

                  return Container(
                    margin: const EdgeInsets.only(bottom: 12),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Theme.of(context).cardTheme.color,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: AppColors.lightBorder),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Switch(
                              value: isAvailable,
                              onChanged: (val) {
                                setState(() {
                                  daySched.isAvailable = val;
                                  if (val && daySched.intervals.isEmpty) {
                                    daySched.intervals = [
                                      TimeInterval(startTime: '09:00', endTime: '13:00')
                                    ];
                                  }
                                });
                              },
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    daySched.day,
                                    style: TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: 14,
                                      color: isAvailable ? AppColors.lightTextTitle : AppColors.lightTextMuted,
                                    ),
                                  ),
                                  Text(
                                    isAvailable
                                        ? '$slotCount bookable slots (30m each)'
                                        : (lang == 'bn' ? 'বন্ধ / ছুটি' : 'Closed / Off'),
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: isAvailable ? AppColors.primary : AppColors.lightTextMuted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            FilledButton.tonalIcon(
                              style: FilledButton.styleFrom(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                              ),
                              icon: const Icon(Icons.edit_calendar_rounded, size: 16),
                              label: Text(lang == 'bn' ? 'স্লটসমূহ' : 'Intervals'),
                              onPressed: () => _showEditIntervalsModal(daySched),
                            ),
                          ],
                        ),
                        if (isAvailable && intervals.isNotEmpty) ...[
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 6,
                            runSpacing: 4,
                            children: intervals
                                .map((intv) => Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                      decoration: BoxDecoration(
                                        color: AppColors.lightCardAlt,
                                        borderRadius: BorderRadius.circular(6),
                                        border: Border.all(color: AppColors.lightBorder),
                                      ),
                                      child: Text(
                                        formatInterval(intv),
                                        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
                                      ),
                                    ))
                                .toList(),
                          ),
                        ],
                      ],
                    ),
                  );
                }),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: FilledButton.icon(
                    icon: const Icon(Icons.save_rounded, size: 18),
                    label: Text(AppTranslations.get('save', lang)),
                    onPressed: _saveSchedule,
                  ),
                ),
              ],
            ),
          ),

          // Tab 2: Blackout Dates
          SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      AppTranslations.get('blackoutDates', lang),
                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                    ),
                    FilledButton.tonalIcon(
                      icon: const Icon(Icons.add, size: 16),
                      label: Text(AppTranslations.get('addLeave', lang)),
                      onPressed: _showAddBlackoutModal,
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                if (blackoutList.isEmpty)
                  const Center(
                    child: Padding(
                      padding: EdgeInsets.all(32),
                      child: Text('No blackout dates configured.', style: TextStyle(color: AppColors.lightTextMuted)),
                    ),
                  )
                else
                  ...blackoutList.map((b) => Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Colors.amber.withValues(alpha: 0.08),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: Colors.amber.withValues(alpha: 0.3)),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.event_busy_rounded, color: Colors.amber, size: 22),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(b.date, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                                  Text(
                                    lang == 'bn' ? (b.reasonBn ?? b.reason) : b.reason,
                                    style: const TextStyle(fontSize: 12, color: AppColors.lightTextBody),
                                  ),
                                ],
                              ),
                            ),
                            IconButton(
                              icon: const Icon(Icons.delete_outline_rounded, color: Colors.red),
                              onPressed: () {
                                widget.state.removeBlackoutDate(b.id);
                                setState(() {});
                              },
                            ),
                          ],
                        ),
                      )),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
