import 'package:flutter/material.dart';

import '../../../models/models.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/widgets/doctor_consultation_launcher.dart';
import '../../../shared/widgets/status_badge.dart';

class DoctorCalendarTab extends StatefulWidget {
  final AppState state;

  const DoctorCalendarTab({super.key, required this.state});

  @override
  State<DoctorCalendarTab> createState() => _DoctorCalendarTabState();
}

class _DoctorCalendarTabState extends State<DoctorCalendarTab> {
  int _viewMode = 0; // 0: Day, 1: Week, 2: Agenda
  late DateTime _selectedDate;

  @override
  void initState() {
    super.initState();
    _selectedDate = DateTime.now().add(const Duration(days: 1));
  }

  String _formatDate(DateTime d) {
    return '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final doctorId = widget.state.currentDoctor.id;
    final selectedDateStr = _formatDate(_selectedDate);

    final allDocAppointments = widget.state.appointments
        .where((a) => a.doctorId == doctorId)
        .toList();

    final dayAppointments = allDocAppointments
        .where((a) => a.date == selectedDateStr)
        .toList();

    return Column(
      children: [
        // View Mode Segmented Bar & Prev/Next Controls
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          color: Theme.of(context).cardTheme.color,
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  SegmentedButton<int>(
                    segments: const [
                      ButtonSegment(value: 0, label: Text('Day')),
                      ButtonSegment(value: 1, label: Text('Week')),
                      ButtonSegment(value: 2, label: Text('Agenda')),
                    ],
                    selected: {_viewMode},
                    onSelectionChanged: (set) =>
                        setState(() => _viewMode = set.first),
                  ),
                  IconButton(
                    icon: const Icon(
                      Icons.today_rounded,
                      color: AppColors.primary,
                    ),
                    tooltip: 'Jump to Tomorrow',
                    onPressed: () {
                      setState(() {
                        _selectedDate = DateTime.now().add(
                          const Duration(days: 1),
                        );
                      });
                    },
                  ),
                ],
              ),
              const SizedBox(height: 10),

              // Date navigation row
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  IconButton(
                    icon: const Icon(Icons.chevron_left_rounded),
                    onPressed: () {
                      setState(() {
                        _selectedDate = _selectedDate.subtract(
                          Duration(days: _viewMode == 1 ? 7 : 1),
                        );
                      });
                    },
                  ),
                  Text(
                    _viewMode == 1
                        ? 'Week of $selectedDateStr'
                        : selectedDateStr,
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 15,
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.chevron_right_rounded),
                    onPressed: () {
                      setState(() {
                        _selectedDate = _selectedDate.add(
                          Duration(days: _viewMode == 1 ? 7 : 1),
                        );
                      });
                    },
                  ),
                ],
              ),
            ],
          ),
        ),

        // Body Content based on View Mode
        Expanded(
          child: _viewMode == 2
              ? _buildAgendaView(allDocAppointments, lang)
              : _buildDayView(dayAppointments, selectedDateStr, lang),
        ),
      ],
    );
  }

  Widget _buildDayView(
    List<Appointment> appointments,
    String dateStr,
    String lang,
  ) {
    if (appointments.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(
              Icons.event_available,
              size: 48,
              color: AppColors.lightTextMuted,
            ),
            const SizedBox(height: 8),
            Text(
              lang == 'bn'
                  ? '$dateStr এ কোনো অ্যাপয়েন্টমেন্ট নেই'
                  : 'No appointments on $dateStr',
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
            ),
          ],
        ),
      );
    }

    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: appointments.length,
      separatorBuilder: (_, _) => const SizedBox(height: 10),
      itemBuilder: (context, idx) {
        final apt = appointments[idx];
        return _buildAppointmentItem(apt, lang);
      },
    );
  }

  Widget _buildAgendaView(List<Appointment> allAppointments, String lang) {
    if (allAppointments.isEmpty) {
      return const Center(child: Text('No agenda records found.'));
    }

    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: allAppointments.length,
      separatorBuilder: (_, _) => const SizedBox(height: 10),
      itemBuilder: (context, idx) {
        final apt = allAppointments[idx];
        return _buildAppointmentItem(apt, lang);
      },
    );
  }

  Widget _buildAppointmentItem(Appointment apt, String lang) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Theme.of(context).cardTheme.color,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.lightBorder),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              color: AppColors.primary.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Column(
              children: [
                Text(
                  apt.time,
                  style: const TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: 14,
                    color: AppColors.primary,
                  ),
                ),
                Text(
                  '${apt.durationMinutes}m',
                  style: const TextStyle(
                    fontSize: 10,
                    color: AppColors.lightTextMuted,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      lang == 'bn' ? apt.patientNameBn : apt.patientName,
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 14,
                      ),
                    ),
                    StatusBadge(status: apt.status, language: lang),
                  ],
                ),
                const SizedBox(height: 2),
                Text(
                  apt.reasonForVisit,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 12,
                    color: AppColors.lightTextMuted,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  'Date: ${apt.date}',
                  style: const TextStyle(
                    fontSize: 11,
                    color: AppColors.primary,
                  ),
                ),
              ],
            ),
          ),
          if (apt.status == 'COMPLETED')
            IconButton(
              tooltip: 'View Consultation Summary',
              icon: const Icon(
                Icons.description_outlined,
                size: 18,
                color: AppColors.primary,
              ),
              onPressed: () =>
                  showHistoricalConsultationDialog(context, apt, lang),
            )
          else
            Builder(
              builder: (context) {
                final canStart = widget.state.canDoctorJoinCall(apt);
                return Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    TextButton(
                      style: TextButton.styleFrom(
                        padding: const EdgeInsets.symmetric(horizontal: 6),
                        minimumSize: const Size(0, 30),
                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      ),
                      onPressed: () => launchDoctorConsultation(
                        context,
                        widget.state,
                        apt,
                        forceImmediate: true,
                      ),
                      child: Text(
                        lang == 'bn' ? 'এখনই কনসাল্ট' : 'Consult Now',
                        style: const TextStyle(fontSize: 11),
                      ),
                    ),
                    IconButton(
                      tooltip: canStart
                          ? 'Open Consultation Room'
                          : 'Available 10m before scheduled slot',
                      icon: Icon(
                        Icons.arrow_forward_ios_rounded,
                        size: 14,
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
  }
}
