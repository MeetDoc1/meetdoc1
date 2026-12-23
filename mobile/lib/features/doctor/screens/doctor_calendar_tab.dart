import 'package:flutter/material.dart';

import '../../../core/theme/app_theme.dart';
import '../../../models/models.dart';
import '../../../shared/widgets/doctor_consultation_launcher.dart';
import '../../../shared/widgets/status_badge.dart';
import '../../../state/app_state.dart';
import '../../../utils/appointment_filters.dart';
import '../../../utils/schedule_utils.dart';
import 'doctor_schedule_screen.dart';

class DoctorCalendarTab extends StatefulWidget {
  final AppState state;

  const DoctorCalendarTab({super.key, required this.state});

  @override
  State<DoctorCalendarTab> createState() => _DoctorCalendarTabState();
}

class _DoctorCalendarTabState extends State<DoctorCalendarTab> {
  int _viewMode = 0; // 0: Day, 1: Week, 2: Agenda
  bool _showCalendarLayout = false;
  late DateTime _selectedDate;

  @override
  void initState() {
    super.initState();
    _selectedDate = DateTime.now();
  }

  String _formatDate(DateTime d) {
    return '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  }

  String _weekdayName(DateTime d, [String lang = 'en']) {
    const namesEn = [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ];
    const namesBn = [
      'সোমবার',
      'মঙ্গলবার',
      'বুধবার',
      'বৃহস্পতিবার',
      'শুক্রবার',
      'শনিবার',
      'রবিবার',
    ];
    return (lang == 'bn' ? namesBn : namesEn)[d.weekday - 1];
  }

  Future<void> _openScheduleManager(int initialTab) async {
    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => DoctorScheduleScreen(
          state: widget.state,
          initialTab: initialTab,
        ),
      ),
    );
    if (mounted) setState(() {});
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
        // Visible Action Buttons + View Mode Controls
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          color: Theme.of(context).cardTheme.color,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Primary labeled actions requested for mobile calendar management
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  FilledButton.tonalIcon(
                    icon: const Icon(Icons.schedule_rounded, size: 17),
                    label: Text(
                      lang == 'bn'
                          ? 'সাপ্তাহিক শিডিউল সেট'
                          : 'Set Weekly Schedule',
                    ),
                    onPressed: () => _openScheduleManager(0),
                  ),
                  FilledButton.icon(
                    icon: const Icon(
                      Icons.calendar_view_month_rounded,
                      size: 17,
                    ),
                    label: Text(
                      lang == 'bn' ? 'ক্যালেন্ডার লেআউট' : 'Calendar Layout',
                    ),
                    style: FilledButton.styleFrom(
                      backgroundColor: _showCalendarLayout
                          ? AppColors.primary
                          : AppColors.primary.withValues(alpha: 0.14),
                      foregroundColor: _showCalendarLayout
                          ? Colors.white
                          : AppColors.primary,
                    ),
                    onPressed: () {
                      setState(() {
                        _showCalendarLayout = !_showCalendarLayout;
                      });
                    },
                  ),
                  FilledButton.tonalIcon(
                    icon: const Icon(Icons.event_busy_rounded, size: 17),
                    label: Text(
                      lang == 'bn' ? 'ব্লকড তারিখ' : 'Blocked Dates',
                    ),
                    onPressed: () => _openScheduleManager(1),
                  ),
                ],
              ),
              const SizedBox(height: 10),

              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  SegmentedButton<int>(
                    segments: [
                      ButtonSegment(value: 0, label: Text(lang == 'bn' ? 'দিন' : 'Day')),
                      ButtonSegment(value: 1, label: Text(lang == 'bn' ? 'সপ্তাহ' : 'Week')),
                      ButtonSegment(value: 2, label: Text(lang == 'bn' ? 'এজেন্ডা' : 'Agenda')),
                    ],
                    selected: {_viewMode},
                    onSelectionChanged: (set) => setState(() {
                      _viewMode = set.first;
                      _showCalendarLayout = false;
                    }),
                  ),
                  TextButton.icon(
                    icon: const Icon(
                      Icons.today_rounded,
                      size: 17,
                      color: AppColors.primary,
                    ),
                    label: Text(lang == 'bn' ? 'আজ' : 'Today', style: const TextStyle(fontSize: 12)),
                    onPressed: () {
                      setState(() {
                        _selectedDate = DateTime.now();
                      });
                    },
                  ),
                ],
              ),
              const SizedBox(height: 6),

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
                    _viewMode == 1 && !_showCalendarLayout
                        ? (lang == 'bn' ? '$selectedDateStr এর সপ্তাহ' : 'Week of $selectedDateStr')
                        : '$selectedDateStr (${_weekdayName(_selectedDate, lang)})',
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 14,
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

        // Body Content: Calendar Layout (slots grid) OR Day/Week/Agenda view
        Expanded(
          child: _showCalendarLayout
              ? _buildCalendarSlotsLayout(
                  doctorId,
                  selectedDateStr,
                  dayAppointments,
                  lang,
                )
              : _viewMode == 2
              ? _buildAgendaView(allDocAppointments, lang)
              : _buildDayView(dayAppointments, selectedDateStr, lang),
        ),
      ],
    );
  }

  Widget _buildCalendarSlotsLayout(
    String doctorId,
    String dateStr,
    List<Appointment> dayAppointments,
    String lang,
  ) {
    final dayName = _weekdayName(_selectedDate);
    final weekly = widget.state.getScheduleForDoctor(doctorId);
    final daySchedule = weekly.where((s) => s.day == dayName).toList();
    final intervals =
        daySchedule.isNotEmpty && daySchedule.first.isAvailable
        ? daySchedule.first.intervals
        : <TimeInterval>[];
    final slots = generateSlotsForIntervals(intervals);
    final isBlocked = widget.state.blackoutDates.any(
      (b) => b.doctorId == doctorId && b.date == dateStr,
    );

    final bookedByTime = <String, Appointment>{};
    for (final a in dayAppointments) {
      if (a.status != 'CANCELLED') {
        bookedByTime[a.time] = a;
      }
    }

    // 7-day strip starting from selectedDate - 1
    final stripStart = _selectedDate.subtract(const Duration(days: 1));
    final weekDays = List.generate(
      7,
      (i) => stripStart.add(Duration(days: i)),
    );

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        // 7-day visual date strip
        SizedBox(
          height: 68,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: weekDays.length,
            separatorBuilder: (_, _) => const SizedBox(width: 8),
            itemBuilder: (context, idx) {
              final d = weekDays[idx];
              final iso = _formatDate(d);
              final isSelected = iso == dateStr;
              final dayBlocked = widget.state.blackoutDates.any(
                (b) => b.doctorId == doctorId && b.date == iso,
              );
              return InkWell(
                onTap: () => setState(() => _selectedDate = d),
                borderRadius: BorderRadius.circular(12),
                child: Container(
                  width: 60,
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  decoration: BoxDecoration(
                    color: isSelected
                        ? AppColors.primary
                        : dayBlocked
                        ? Colors.red.withValues(alpha: 0.08)
                        : Theme.of(context).cardTheme.color,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: isSelected
                          ? AppColors.primary
                          : dayBlocked
                          ? Colors.red.withValues(alpha: 0.35)
                          : AppColors.lightBorder,
                    ),
                  ),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        _weekdayName(d).substring(0, 3),
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: isSelected
                              ? Colors.white70
                              : AppColors.lightTextMuted,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '${d.day}',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                          color: isSelected ? Colors.white : null,
                        ),
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
        const SizedBox(height: 14),

        if (isBlocked)
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.red.withValues(alpha: 0.08),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.red.withValues(alpha: 0.3)),
            ),
            child: Row(
              children: [
                const Icon(Icons.event_busy_rounded, color: Colors.red),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    lang == 'bn'
                        ? '$dateStr তারিখটি ব্লক করা আছে।'
                        : '$dateStr is marked as a Blocked Date.',
                    style: const TextStyle(
                      fontWeight: FontWeight.w600,
                      color: Colors.red,
                    ),
                  ),
                ),
                TextButton(
                  onPressed: () => _openScheduleManager(1),
                  child: const Text('Manage'),
                ),
              ],
            ),
          )
        else if (slots.isEmpty)
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: Theme.of(context).cardTheme.color,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppColors.lightBorder),
            ),
            child: Column(
              children: [
                const Icon(
                  Icons.event_available,
                  size: 36,
                  color: AppColors.lightTextMuted,
                ),
                const SizedBox(height: 8),
                Text(
                  'No weekly slots configured for $dayName.',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 8),
                FilledButton.tonal(
                  onPressed: () => _openScheduleManager(0),
                  child: const Text('Set Weekly Schedule'),
                ),
              ],
            ),
          )
        else ...[
          Text(
            'Slots for $dayName ($dateStr) • ${slots.length} total',
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
          ),
          const SizedBox(height: 10),
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 3,
              childAspectRatio: 2.1,
              crossAxisSpacing: 8,
              mainAxisSpacing: 8,
            ),
            itemCount: slots.length,
            itemBuilder: (context, idx) {
              final slot = slots[idx];
              final booked = bookedByTime[slot];
              return Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                decoration: BoxDecoration(
                  color: booked != null
                      ? AppColors.primary.withValues(alpha: 0.14)
                      : Colors.green.withValues(alpha: 0.08),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(
                    color: booked != null
                        ? AppColors.primary
                        : Colors.green.withValues(alpha: 0.35),
                  ),
                ),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      formatTime12Hour(slot),
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.bold,
                        color: booked != null
                            ? AppColors.primary
                            : Colors.green[800],
                      ),
                    ),
                    Text(
                      booked != null ? booked.patientName : 'Open',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 10,
                        color: AppColors.lightTextMuted,
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
        ],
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
    final displayStatus = effectiveAppointmentStatus(
      apt,
      widget.state.clinicNow,
    );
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
                    Flexible(
                      child: Text(
                        lang == 'bn' ? apt.patientNameBn : apt.patientName,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 14,
                        ),
                      ),
                    ),
                    StatusBadge(status: displayStatus, language: lang),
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
          if (displayStatus == 'COMPLETED')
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
          else if (displayStatus == 'CANCELLED' || displayStatus == 'NO_SHOW')
            const SizedBox.shrink()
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
                      onPressed: canStart
                          ? () => launchDoctorConsultation(
                              context,
                              widget.state,
                              apt,
                            )
                          : null,
                      child: Text(
                        apt.callClosed
                            ? (lang == 'bn' ? 'কল শেষ' : 'Call Ended')
                            : canStart
                            ? (lang == 'bn' ? 'এখনই কনসাল্ট' : 'Consult Now')
                            : (lang == 'bn' ? 'অনুপলব্ধ' : 'Unavailable'),
                        style: const TextStyle(fontSize: 11),
                      ),
                    ),
                    IconButton(
                      tooltip: canStart
                          ? 'Consult Now / Open Room'
                          : apt.callClosed
                          ? 'Call ended after both exited'
                          : 'Consultation unavailable',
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
