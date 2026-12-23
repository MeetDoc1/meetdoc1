import 'package:flutter/material.dart';

import '../../../models/models.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/localization/app_translations.dart';
import '../../../shared/widgets/doctor_consultation_launcher.dart';
import '../../../shared/widgets/patient_records_sheet.dart';
import '../../../shared/widgets/status_badge.dart';
import '../../../utils/appointment_filters.dart';
import '../../../utils/display_id.dart';

class DoctorAppointmentsTab extends StatefulWidget {
  final AppState state;

  const DoctorAppointmentsTab({super.key, required this.state});

  @override
  State<DoctorAppointmentsTab> createState() => _DoctorAppointmentsTabState();
}

class _DoctorAppointmentsTabState extends State<DoctorAppointmentsTab>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final Set<String> _selectedAppointmentIds = {};
  String _selectedStatusFilter = 'ALL';

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 5, vsync: this);
    _tabController.addListener(() {
      if (!_tabController.indexIsChanging && mounted) {
        setState(() {});
      }
    });
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  void _showDelayPushModal() {
    if (_selectedAppointmentIds.isEmpty) return;

    final lang = widget.state.language;
    int delayMins = 30;
    final reasonController = TextEditingController(
      text: 'Clinical emergency at hospital',
    );

    final selectedApts = widget.state.appointments
        .where((a) => _selectedAppointmentIds.contains(a.id))
        .toList();

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) {
          // Check safety buffer for each affected appointment
          bool hasBufferNotice = false;
          bool hasCriticalConflict = false;

          for (final a in selectedApts) {
            final parts = a.time.split(':');
            int h = int.parse(parts[0]);
            int m = int.parse(parts[1]) + delayMins;
            while (m >= 60) {
              h += 1;
              m -= 60;
            }
            if (h >= 22 && h < 23) hasBufferNotice = true;
            if (h >= 23) hasCriticalConflict = true;
          }

          return Container(
            padding: EdgeInsets.only(
              left: 20,
              right: 20,
              top: 20,
              bottom: MediaQuery.of(context).viewInsets.bottom + 20,
            ),
            decoration: BoxDecoration(
              color: Theme.of(context).cardTheme.color,
              borderRadius: const BorderRadius.vertical(
                top: Radius.circular(20),
              ),
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        AppTranslations.get('schedulePush', lang),
                        style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 16,
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: AppColors.primary.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          lang == 'bn'
                              ? '${selectedApts.length}টি নির্বাচিত'
                              : '${selectedApts.length} selected',
                          style: const TextStyle(
                            fontWeight: FontWeight.bold,
                            color: AppColors.primary,
                            fontSize: 12,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    AppTranslations.get('pushNotice', lang),
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.lightTextMuted,
                    ),
                  ),
                  const SizedBox(height: 14),

                  // Delay duration selector
                  Text(
                    lang == 'bn'
                        ? 'বিলম্বের সময় নির্বাচন করুন:'
                        : 'Select Delay Increment:',
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [15, 30, 60].map((mins) {
                      final isSelected = delayMins == mins;
                      return Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 4),
                          child: ChoiceChip(
                            label: Text(lang == 'bn' ? '+$mins মি.' : '+$mins min'),
                            selected: isSelected,
                            onSelected: (_) =>
                                setModalState(() => delayMins = mins),
                          ),
                        ),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 14),

                  // Safety Buffer Notice (Per-Doctor Assigned Grace Window)
                  Builder(
                    builder: (_) {
                      final gStart = widget.state.currentDoctor.graceStartTime;
                      final gEnd = widget.state.currentDoctor.graceEndTime;
                      if (hasCriticalConflict) {
                        return Container(
                          padding: const EdgeInsets.all(10),
                          margin: const EdgeInsets.only(bottom: 12),
                          decoration: BoxDecoration(
                            color: Colors.red.withValues(alpha: 0.1),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Row(
                            children: [
                              const Icon(Icons.dangerous, color: Colors.red, size: 20),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  lang == 'bn'
                                      ? 'সতর্কতা: স্থানান্তরিত স্লট আপনার $gEnd সীমা অতিক্রম করেছে! পরবর্তী খোলা দিনে স্থানান্তরিত হবে এবং রোগী বিনামূল্যে রিস্কেডিউল বা ১০০% রিফান্ড পাবেন।'
                                      : 'Warning: Shifted slot exceeds your $gEnd cutoff! Cascades to next open day and offers Free Reschedule or 100% Refund.',
                                  style: const TextStyle(
                                    color: Colors.red,
                                    fontSize: 11,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        );
                      }
                      if (hasBufferNotice) {
                        return Container(
                          padding: const EdgeInsets.all(10),
                          margin: const EdgeInsets.only(bottom: 12),
                          decoration: BoxDecoration(
                            color: Colors.amber.withValues(alpha: 0.1),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Row(
                            children: [
                              const Icon(
                                Icons.shield_outlined,
                                color: Colors.amber,
                                size: 20,
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  lang == 'bn'
                                      ? 'আপনার নির্ধারিত গ্রেস পিরিয়ডের মধ্যে ($gStart – $gEnd)। পরবর্তী স্লটগুলো স্বয়ংক্রিয়ভাবে স্থানান্তরিত হবে।'
                                      : 'Within your assigned grace period ($gStart – $gEnd). Subsequent slots cascade automatically.',
                                  style: const TextStyle(
                                    color: Colors.amber,
                                    fontSize: 11,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        );
                      }
                      return const SizedBox.shrink();
                    },
                  ),

                  // Before / After Preview List
                  Text(
                    lang == 'bn'
                        ? 'প্রস্তাবিত সময় পরিবর্তনের প্রিভিউ:'
                        : 'Proposed Shift Preview:',
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                  ),
                  const SizedBox(height: 8),
                  ...selectedApts.map((a) {
                    final parts = a.time.split(':');
                    int h = int.parse(parts[0]);
                    int m = int.parse(parts[1]) + delayMins;
                    while (m >= 60) {
                      h += 1;
                      m -= 60;
                    }
                    final proposed =
                        '${h.toString().padLeft(2, '0')}:${m.toString().padLeft(2, '0')}';

                    return Container(
                      margin: const EdgeInsets.only(bottom: 6),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 8,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.lightCardAlt,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            lang == 'bn' ? a.patientNameBn : a.patientName,
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          Text(
                            '${a.time} ➔ $proposed',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.bold,
                              color: AppColors.primary,
                            ),
                          ),
                        ],
                      ),
                    );
                  }),
                  const SizedBox(height: 12),

                  TextField(
                    controller: reasonController,
                    decoration: InputDecoration(
                      labelText: lang == 'bn'
                          ? 'বিলম্বের ক্লিনিক্যাল কারণ'
                          : 'Clinical Delay Reason',
                    ),
                  ),
                  const SizedBox(height: 18),

                  SizedBox(
                    width: double.infinity,
                    height: 48,
                    child: FilledButton(
                      onPressed: () {
                        widget.state.doctorDelayAppointments(
                          appointmentIds: _selectedAppointmentIds.toList(),
                          delayMinutes: delayMins,
                          reason: reasonController.text.trim(),
                        );
                        Navigator.pop(ctx);
                        setState(() => _selectedAppointmentIds.clear());

                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text(
                              lang == 'bn'
                                  ? '${selectedApts.length}টি অ্যাপয়েন্টমেন্ট +$delayMins মিনিট পিছানো হয়েছে। রোগীদের জানানো হয়েছে।'
                                  : 'Delayed ${selectedApts.length} appointment(s) by +$delayMins mins. Patients notified.',
                            ),
                            backgroundColor: AppColors.success,
                          ),
                        );
                      },
                      child: Text(
                        lang == 'bn'
                            ? 'সময় পরিবর্তন নিশ্চিত ও রোগীদের জানান'
                            : 'Confirm Schedule Push & Notify Patients',
                      ),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final doctorId = widget.state.currentDoctor.id;

    final clinicNow = widget.state.clinicNow;
    final allDocAppointments = filterDoctorAppointments(
      widget.state.appointments,
      doctorId,
      statusFilter: 'ALL',
      clinicNowUtc: clinicNow,
    );

    final upcomingList = allDocAppointments
        .where(
          (a) => isActiveAppointmentStatus(
            effectiveAppointmentStatus(a, clinicNow),
          ),
        )
        .toList();
    final completedList = allDocAppointments
        .where((a) => effectiveAppointmentStatus(a, clinicNow) == 'COMPLETED')
        .toList();
    final cancelledList = allDocAppointments
        .where((a) => effectiveAppointmentStatus(a, clinicNow) == 'CANCELLED')
        .toList();
    final noShowList = allDocAppointments
        .where((a) => effectiveAppointmentStatus(a, clinicNow) == 'NO_SHOW')
        .toList();

    List<Appointment> baseTabList;
    switch (_tabController.index) {
      case 0:
        baseTabList = upcomingList;
        break;
      case 1:
        baseTabList = completedList;
        break;
      case 2:
        baseTabList = cancelledList;
        break;
      case 3:
        baseTabList = noShowList;
        break;
      default:
        baseTabList = allDocAppointments;
    }

    final docAppointments = _selectedStatusFilter == 'ALL'
        ? baseTabList
        : allDocAppointments
            .where(
              (a) =>
                  effectiveAppointmentStatus(a, clinicNow) ==
                  _selectedStatusFilter,
            )
            .toList();

    return Column(
      children: [
        // Category Tabs: Upcoming, Completed, Cancelled, No-Show, All
        Container(
          color: Theme.of(context).cardTheme.color,
          child: TabBar(
            controller: _tabController,
            labelColor: AppColors.primary,
            unselectedLabelColor: AppColors.lightTextMuted,
            indicatorColor: AppColors.primary,
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            onTap: (_) {
              if (_selectedStatusFilter != 'ALL') {
                setState(() => _selectedStatusFilter = 'ALL');
              }
            },
            tabs: [
              Tab(
                text:
                    '${AppTranslations.get('status_UPCOMING', lang)} (${upcomingList.length})',
              ),
              Tab(
                text:
                    '${AppTranslations.get('status_COMPLETED', lang)} (${completedList.length})',
              ),
              Tab(
                text:
                    '${AppTranslations.get('status_CANCELLED', lang)} (${cancelledList.length})',
              ),
              Tab(
                text:
                    '${AppTranslations.get('status_NO_SHOW', lang)} (${noShowList.length})',
              ),
              Tab(
                text:
                    '${AppTranslations.get('all', lang)} (${allDocAppointments.length})',
              ),
            ],
          ),
        ),
        // Top Filter Bar & Bulk Actions Bar
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          color: Theme.of(context).cardTheme.color,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              DropdownButton<String>(
                value: _selectedStatusFilter,
                underline: const SizedBox(),
                items: [
                  DropdownMenuItem(
                    value: 'ALL',
                    child: Text(lang == 'bn' ? 'সব অবস্থা' : 'All Statuses'),
                  ),
                  DropdownMenuItem(
                    value: 'UPCOMING',
                    child: Text(AppTranslations.get('status_UPCOMING', lang)),
                  ),
                  DropdownMenuItem(
                    value: 'RESCHEDULED',
                    child: Text(AppTranslations.get('status_RESCHEDULED', lang)),
                  ),
                  DropdownMenuItem(
                    value: 'IN_PROGRESS',
                    child: Text(AppTranslations.get('status_IN_PROGRESS', lang)),
                  ),
                  DropdownMenuItem(
                    value: 'COMPLETED',
                    child: Text(AppTranslations.get('status_COMPLETED', lang)),
                  ),
                  DropdownMenuItem(
                    value: 'CANCELLED',
                    child: Text(AppTranslations.get('status_CANCELLED', lang)),
                  ),
                  DropdownMenuItem(
                    value: 'NO_SHOW',
                    child: Text(AppTranslations.get('status_NO_SHOW', lang)),
                  ),
                ],
                onChanged: (val) {
                  if (val == null) return;
                  setState(() {
                    _selectedStatusFilter = val;
                    if (val == 'UPCOMING' ||
                        val == 'RESCHEDULED' ||
                        val == 'IN_PROGRESS') {
                      _tabController.animateTo(0);
                    } else if (val == 'COMPLETED') {
                      _tabController.animateTo(1);
                    } else if (val == 'CANCELLED') {
                      _tabController.animateTo(2);
                    } else if (val == 'NO_SHOW') {
                      _tabController.animateTo(3);
                    }
                  });
                },
              ),
              if (_selectedAppointmentIds.isNotEmpty)
                FilledButton.tonalIcon(
                  icon: const Icon(Icons.schedule_send, size: 16),
                  label: Text(
                    lang == 'bn'
                        ? 'বিলম্ব পুশ (${_selectedAppointmentIds.length})'
                        : 'Delay Push (${_selectedAppointmentIds.length})',
                  ),
                  onPressed: _showDelayPushModal,
                ),
            ],
          ),
        ),

        // List of Appointments
        Expanded(
          child: docAppointments.isEmpty
              ? Center(
                  child: Text(
                    lang == 'bn'
                        ? 'ফিল্টারের সাথে কোনো অ্যাপয়েন্টমেন্ট মেলেনি।'
                        : 'No appointments match filter.',
                  ),
                )
              : ListView.separated(
                  padding: const EdgeInsets.all(16),
                  itemCount: docAppointments.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 10),
                  itemBuilder: (context, idx) {
                    final apt = docAppointments[idx];
                    final displayStatus = effectiveAppointmentStatus(
                      apt,
                      clinicNow,
                    );
                    final isSelected = _selectedAppointmentIds.contains(apt.id);
                    final isDelayEligible = isDelayEligibleStatus(displayStatus);

                    return Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Theme.of(context).cardTheme.color,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: isSelected
                              ? AppColors.primary
                              : AppColors.lightBorder,
                          width: isSelected ? 2 : 1,
                        ),
                      ),
                      child: Row(
                        children: [
                          if (isDelayEligible)
                            Checkbox(
                              value: isSelected,
                              onChanged: (val) {
                                setState(() {
                                  if (val == true) {
                                    _selectedAppointmentIds.add(apt.id);
                                  } else {
                                    _selectedAppointmentIds.remove(apt.id);
                                  }
                                });
                              },
                            ),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  mainAxisAlignment:
                                      MainAxisAlignment.spaceBetween,
                                  children: [
                                    Text(
                                      formatDisplayId(apt.customId, rawId: apt.id),
                                      style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 13,
                                        color: AppColors.primary,
                                      ),
                                    ),
                                    StatusBadge(
                                      status: displayStatus,
                                      language: lang,
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  lang == 'bn'
                                      ? apt.patientNameBn
                                      : apt.patientName,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 15,
                                  ),
                                ),
                                Text(
                                  '${apt.date} • ${apt.time} (${apt.durationMinutes}m)',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: AppColors.lightTextMuted,
                                  ),
                                ),
                                if (apt.isDelayed)
                                  Text(
                                    'Pushed +${apt.delayMinutes} mins (${apt.delayReason ?? "Delay"})',
                                    style: const TextStyle(
                                      fontSize: 11,
                                      color: Colors.amber,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                              ],
                            ),
                          ),
                          if (displayStatus == 'COMPLETED')
                            IconButton(
                              tooltip: 'View Consultation Summary',
                              icon: const Icon(
                                Icons.description_outlined,
                                color: AppColors.primary,
                              ),
                              onPressed: () => showHistoricalConsultationDialog(
                                context,
                                apt,
                                lang,
                              ),
                            )
                          else if (displayStatus == 'CANCELLED' ||
                              displayStatus == 'NO_SHOW')
                            IconButton(
                              tooltip: 'View Past Medical Records',
                              icon: const Icon(
                                Icons.folder_shared_outlined,
                                color: AppColors.primary,
                                size: 20,
                              ),
                              onPressed: () => showPatientRecordsSheet(
                                context,
                                widget.state,
                                patientId: apt.patientId,
                                patientName: lang == 'bn'
                                    ? apt.patientNameBn
                                    : apt.patientName,
                              ),
                            )
                          else
                            Builder(
                              builder: (context) {
                                final canStart = widget.state.canDoctorJoinCall(
                                  apt,
                                );
                                return Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    IconButton(
                                      tooltip: 'View Past Medical Records',
                                      icon: const Icon(
                                        Icons.folder_shared_outlined,
                                        color: AppColors.primary,
                                        size: 20,
                                      ),
                                      onPressed: () => showPatientRecordsSheet(
                                        context,
                                        widget.state,
                                        patientId: apt.patientId,
                                        patientName: lang == 'bn'
                                            ? apt.patientNameBn
                                            : apt.patientName,
                                      ),
                                    ),
                                    OutlinedButton(
                                      style: OutlinedButton.styleFrom(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 8,
                                          vertical: 4,
                                        ),
                                        minimumSize: const Size(0, 32),
                                        tapTargetSize:
                                            MaterialTapTargetSize.shrinkWrap,
                                      ),
                                      onPressed: canStart
                                          ? () => launchDoctorConsultation(
                                              context,
                                              widget.state,
                                              apt,
                                            )
                                          : null,
                                      child: Text(
                                        apt.callClosed
                                            ? (lang == 'bn'
                                                  ? 'কল শেষ'
                                                  : 'Call Ended')
                                            : canStart
                                            ? (lang == 'bn'
                                                  ? 'এখনই কনসাল্ট'
                                                  : 'Consult Now')
                                            : (lang == 'bn'
                                                  ? 'অনুপলব্ধ'
                                                  : 'Unavailable'),
                                        style: const TextStyle(fontSize: 11),
                                      ),
                                    ),
                                    IconButton(
                                      tooltip: canStart
                                          ? 'Consult Now / Join Consultation'
                                          : apt.callClosed
                                          ? 'Call ended after both exited'
                                          : 'Consultation unavailable',
                                      icon: Icon(
                                        Icons.video_call_rounded,
                                        color: canStart
                                            ? AppColors.primary
                                            : AppColors.lightTextMuted,
                                      ),
                                      onPressed: canStart
                                          ? () => launchDoctorConsultation(
                                              context,
                                              widget.state,
                                              apt,
                                            )
                                          : null,
                                    ),
                                  ],
                                );
                              },
                            ),
                        ],
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }
}
