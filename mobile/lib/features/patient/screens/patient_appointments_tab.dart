import 'package:flutter/material.dart';

import '../../../models/models.dart';
import '../../../state/app_state.dart';
import '../../../core/constants/specialties.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/localization/app_translations.dart';
import '../../../shared/widgets/status_badge.dart';
import '../../../shared/widgets/consultation_room_view.dart';
import '../../../shared/widgets/slot_picker_sheet.dart';
import '../../../utils/appointment_filters.dart';
import '../../../utils/display_id.dart';

class PatientAppointmentsTab extends StatefulWidget {
  final AppState state;

  const PatientAppointmentsTab({super.key, required this.state});

  @override
  State<PatientAppointmentsTab> createState() => _PatientAppointmentsTabState();
}

class _PatientAppointmentsTabState extends State<PatientAppointmentsTab>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final _searchController = TextEditingController();
  String _searchQuery = '';
  String _selectedSpecialty = 'all';

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 4, vsync: this);
  }

  @override
  void dispose() {
    _searchController.dispose();
    _tabController.dispose();
    super.dispose();
  }

  void _showCancelDialog(Appointment apt) {
    final lang = widget.state.language;
    final aptDate = DateTime.tryParse(apt.date) ?? DateTime.now();
    final now = DateTime.now();
    final hoursDiff = aptDate.difference(now).inHours;
    final isOver24h = hoursDiff >= 24;
    final isDelayRefund = apt.isDelayed;

    final reasonController = TextEditingController();

    showDialog(
      context: context,
      builder: (_) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Text(
          isDelayRefund
              ? (lang == 'bn' ? 'বিলম্বের জন্য ১০০% রিফান্ড' : '100% Delay Refund')
              : (lang == 'bn' ? 'অ্যাপয়েন্টমেন্ট বাতিলকরণ' : 'Cancel Appointment'),
          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: (isDelayRefund || isOver24h)
                    ? Colors.green.withValues(alpha: 0.1)
                    : Colors.red.withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(
                isDelayRefund
                    ? (lang == 'bn'
                        ? 'বিলম্ব গ্যারান্টি: ডাক্তার এই ভিজিটটি +${apt.delayMinutes} মিনিট বিলম্বিত করায় আপনি কোনো জরিমানা ছাড়াই ১০০% পূর্ণ রিফান্ড (৳${apt.consultationFee}) পাবেন।'
                        : 'Delay Guarantee: Because the doctor delayed this visit (+${apt.delayMinutes}m), you get a 100% full refund (৳${apt.consultationFee}) with zero penalty.')
                    : isOver24h
                    ? (lang == 'bn'
                          ? 'নীতিমালা: ২৪ ঘণ্টার বেশি পূর্বে বাতিল করায় ৮০% রিফান্ড (৳${(apt.consultationFee * 0.8).round()}) প্রদান করা হবে।'
                          : 'Policy: Cancelling >24 hours prior offers an 80% partial refund (৳${(apt.consultationFee * 0.8).round()}).')
                    : (lang == 'bn'
                          ? 'সতর্কতা: ২৪ ঘণ্টার কম সময়ে বাতিল করায় কোনো রিফান্ড প্রযোজ্য নয়।'
                          : 'Warning: Cancelling less than 24 hours prior forfeits the consultation fee.'),
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: (isDelayRefund || isOver24h) ? Colors.green[800] : Colors.red[800],
                ),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: reasonController,
              decoration: InputDecoration(
                labelText: lang == 'bn'
                    ? 'বাতিলের কারণ'
                    : 'Reason for Cancellation',
                hintText: isDelayRefund
                    ? (lang == 'bn' ? 'ডাক্তারের শিডিউল বিলম্বিত' : 'Doctor schedule delayed')
                    : (lang == 'bn'
                          ? 'জরুরি কারণ উল্লেখ করুন'
                          : 'e.g. Schedule emergency'),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(AppTranslations.get('cancel', lang)),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () async {
              final reason = reasonController.text.trim().isNotEmpty
                  ? reasonController.text.trim()
                  : (isDelayRefund ? 'Patient opted for 100% delay refund' : 'Patient cancelled visit');
              Navigator.pop(context);
              final res = isDelayRefund
                  ? await widget.state.patientRefundDelayedAppointment(apt.id, reason: reason)
                  : await widget.state.cancelAppointment(apt.id, reason);
              if (!mounted) return;
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Text(
                    res.success
                        ? (res.message ??
                              (lang == 'bn'
                                  ? 'অ্যাপয়েন্টমেন্ট বাতিল করা হয়েছে'
                                  : 'Appointment cancelled in Supabase.'))
                        : (res.error ?? (lang == 'bn' ? 'বাতিল ব্যর্থ হয়েছে।' : 'Cancellation failed.')),
                  ),
                  backgroundColor: res.success
                      ? AppColors.success
                      : AppColors.danger,
                ),
              );
            },
            child: Text(
              isDelayRefund
                  ? (lang == 'bn' ? '১০০% রিফান্ড নিশ্চিত করুন' : 'Confirm 100% Refund')
                  : (lang == 'bn' ? 'বাতিল নিশ্চিত করুন' : 'Confirm Cancel'),
            ),
          ),
        ],
      ),
    );
  }

  void _showRescheduleDialog(Appointment apt) {
    final lang = widget.state.language;
    final aptDate = DateTime.tryParse(apt.date) ?? DateTime.now();
    final now = DateTime.now();
    final canReschedule = apt.isDelayed || aptDate.difference(now).inHours >= 24;

    if (!canReschedule) {
      showDialog(
        context: context,
        builder: (_) => AlertDialog(
          title: Text(
            lang == 'bn'
                ? 'পুনর্নির্ধারণ সম্ভব নয়'
                : 'Rescheduling Not Permitted',
          ),
          content: Text(
            lang == 'bn'
                ? 'অ্যাপয়েন্টমেন্ট শুরুর অন্তত ২৪ ঘণ্টা পূর্বে পুনর্নির্ধারণ করা আবশ্যক।'
                : 'Rescheduling is permitted only at least 1 calendar day (24h) in advance.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('OK'),
            ),
          ],
        ),
      );
      return;
    }

    // Open Doctor Slot Picker with Reschedule flag (free + today included if delayed)
    final doctor = widget.state.doctors.firstWhere(
      (d) => d.id == apt.doctorId,
      orElse: () => widget.state.doctors.first,
    );

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => SlotPickerSheet(
        doctor: doctor,
        state: widget.state,
        includeToday: apt.isDelayed,
        onBookingComplete: () {},
        onSlotPicked: (newDate, newTime) async {
          final res = apt.isDelayed
              ? await widget.state.patientRescheduleDelayedAppointment(
                  appointmentId: apt.id,
                  newDate: newDate,
                  newTime: newTime,
                )
              : await widget.state.rescheduleAppointment(
                  appointmentId: apt.id,
                  newDate: newDate,
                  newTime: newTime,
                );
          if (!mounted) return;
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                res.success
                    ? (res.message ??
                          (lang == 'bn'
                              ? 'অ্যাপয়েন্টমেন্ট পুনর্নির্ধারিত হয়েছে ($newDate, $newTime)'
                              : 'Rescheduled in Supabase to $newDate at $newTime (৳300 fee pending).'))
                    : (res.error ?? 'Reschedule failed.'),
              ),
              backgroundColor: res.success
                  ? AppColors.success
                  : AppColors.danger,
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final patientId = widget.state.currentPatient.id;
    final specOptions = resolveSpecialtyOptions(widget.state.specialties);

    final clinicNow = widget.state.clinicNow;
    final upcomingList = filterAppointmentsBySearchAndSpecialty(
      filterPatientUpcomingAppointments(
        widget.state.appointments,
        patientId,
        clinicNowUtc: clinicNow,
      ),
      specialtyFilter: _selectedSpecialty,
      query: _searchQuery,
    );

    final completedList = filterAppointmentsBySearchAndSpecialty(
      widget.state.appointments.where(
        (a) =>
            a.patientId == patientId &&
            effectiveAppointmentStatus(a, clinicNow) == 'COMPLETED',
      ),
      specialtyFilter: _selectedSpecialty,
      query: _searchQuery,
    )..sort(compareRecentAppointments);

    final cancelledList = filterAppointmentsBySearchAndSpecialty(
      widget.state.appointments.where(
        (a) =>
            a.patientId == patientId &&
            effectiveAppointmentStatus(a, clinicNow) == 'CANCELLED',
      ),
      specialtyFilter: _selectedSpecialty,
      query: _searchQuery,
    )..sort(compareRecentAppointments);

    final noShowList = filterAppointmentsBySearchAndSpecialty(
      widget.state.appointments.where(
        (a) =>
            a.patientId == patientId &&
            effectiveAppointmentStatus(a, clinicNow) == 'NO_SHOW',
      ),
      specialtyFilter: _selectedSpecialty,
      query: _searchQuery,
    )..sort(compareRecentAppointments);

    return Column(
      children: [
        // Search & Specialty Filter (sourced from Supabase)
        Container(
          padding: const EdgeInsets.fromLTRB(14, 10, 14, 8),
          color: Theme.of(context).cardTheme.color,
          child: Row(
            children: [
              Expanded(
                flex: 3,
                child: TextField(
                  controller: _searchController,
                  onChanged: (val) => setState(() => _searchQuery = val),
                  decoration: InputDecoration(
                    hintText: lang == 'bn'
                        ? 'ডাক্তার, বিভাগ বা আইডি...'
                        : 'Search doctor, specialty, ID...',
                    prefixIcon: const Icon(Icons.search_rounded, size: 18),
                    isDense: true,
                    contentPadding: const EdgeInsets.symmetric(vertical: 8),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                flex: 2,
                child: DropdownButtonFormField<String>(
                  initialValue: _selectedSpecialty,
                  isExpanded: true,
                  isDense: true,
                  decoration: const InputDecoration(
                    isDense: true,
                    contentPadding: EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 8,
                    ),
                  ),
                  items: [
                    DropdownMenuItem(
                      value: 'all',
                      child: Text(
                        AppTranslations.get('all', lang),
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 12),
                      ),
                    ),
                    ...specOptions.map((s) {
                      final name = s['name']?.toString() ?? '';
                      final label = lang == 'bn'
                          ? (s['name_bn']?.toString() ?? name)
                          : name;
                      return DropdownMenuItem(
                        value: name,
                        child: Text(
                          label,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12),
                        ),
                      );
                    }),
                  ],
                  onChanged: (val) {
                    if (val != null) {
                      setState(() => _selectedSpecialty = val);
                    }
                  },
                ),
              ),
            ],
          ),
        ),
        // Tab Bar
        Container(
          color: Theme.of(context).cardTheme.color,
          child: TabBar(
            controller: _tabController,
            labelColor: AppColors.primary,
            unselectedLabelColor: AppColors.lightTextMuted,
            indicatorColor: AppColors.primary,
            isScrollable: true,
            tabAlignment: TabAlignment.start,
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
            ],
          ),
        ),

        // Tab Content
        Expanded(
          child: TabBarView(
            controller: _tabController,
            children: [
              _buildAppointmentList(upcomingList, isUpcoming: true),
              _buildAppointmentList(completedList),
              _buildAppointmentList(cancelledList),
              _buildAppointmentList(noShowList),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildAppointmentList(
    List<Appointment> list, {
    bool isUpcoming = false,
  }) {
    final lang = widget.state.language;

    if (list.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(
              Icons.event_busy_rounded,
              size: 48,
              color: AppColors.lightTextMuted,
            ),
            const SizedBox(height: 10),
            Text(
              lang == 'bn'
                  ? 'কোনো অ্যাপয়েন্টমেন্ট পাওয়া যায়নি'
                  : 'No appointments in this category',
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
            ),
          ],
        ),
      );
    }

    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: list.length,
      separatorBuilder: (_, _) => const SizedBox(height: 12),
      itemBuilder: (context, idx) {
        final apt = list[idx];
        final displayStatus = effectiveAppointmentStatus(
          apt,
          widget.state.clinicNow,
        );
        final isPaid = apt.paymentStatus != 'PENDING';
        final canJoin = widget.state.canJoinCall(apt);
        final joinLabel = apt.callClosed
            ? (lang == 'bn' ? 'কল শেষ হয়েছে' : 'Call Ended')
            : !isPaid
            ? (lang == 'bn' ? 'পেমেন্ট বাকি' : 'Payment Due')
            : canJoin
            ? (apt.status == 'IN_PROGRESS'
                  ? (lang == 'bn' ? 'ডাক্তার লাইভ • যোগ দিন' : 'Join Live Call')
                  : AppTranslations.get('joinCall', lang))
            : (lang == 'bn' ? 'অনুপলব্ধ' : 'Unavailable');

        return Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: Theme.of(context).cardTheme.color,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppColors.lightBorder),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.02),
                blurRadius: 6,
                offset: const Offset(0, 2),
              ),
            ],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    formatDisplayId(apt.customId, rawId: apt.id),
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      color: AppColors.primary,
                      fontSize: 13,
                    ),
                  ),
                  StatusBadge(status: displayStatus, language: lang),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                lang == 'bn' ? apt.doctorNameBn : apt.doctorName,
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                ),
              ),
              Text(
                lang == 'bn' ? apt.doctorSpecialtyBn : apt.doctorSpecialty,
                style: const TextStyle(
                  fontSize: 12,
                  color: AppColors.lightTextMuted,
                ),
              ),
              const SizedBox(height: 10),

              // Time and Fee Box
              Container(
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
                    Row(
                      children: [
                        const Icon(
                          Icons.access_time_rounded,
                          size: 14,
                          color: AppColors.primary,
                        ),
                        const SizedBox(width: 4),
                        Text(
                          '${apt.date} • ${apt.time}',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                    Text(
                      '৳${apt.consultationFee}',
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        color: AppColors.primary,
                        fontSize: 13,
                      ),
                    ),
                  ],
                ),
              ),

              if (apt.isDelayed) ...[
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.amber.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.warning_amber_rounded,
                        size: 14,
                        color: Colors.amber,
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          lang == 'bn'
                              ? 'স্থানান্তরিত +${apt.delayMinutes}মি.${apt.originalTime != null ? " (পূর্বে ${apt.originalTime})" : ""}${apt.delayOverflow ? " • ওভারফ্লো" : apt.delayInGracePeriod ? " • গ্রেস পিরিয়ড" : ""} (${apt.delayReason ?? "বিলম্ব"})'
                              : 'Shifted +${apt.delayMinutes}m${apt.originalTime != null ? " (was ${apt.originalTime})" : ""}${apt.delayOverflow ? " • Overflow" : apt.delayInGracePeriod ? " • Grace Period" : ""} (${apt.delayReason ?? "Delay"})',
                          style: const TextStyle(
                            fontSize: 11,
                            color: Colors.amber,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],

              if (apt.prescription != null) ...[
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.medication_rounded,
                        size: 16,
                        color: AppColors.primary,
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          lang == 'bn'
                              ? 'প্রেসক্রিপশন: ${apt.prescription!.diagnosis}'
                              : 'Prescription: ${apt.prescription!.diagnosis}',
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],

              // Action Buttons
              if (isUpcoming) ...[
                const SizedBox(height: 14),
                Row(
                  children: [
                    // Join Call Button
                    Expanded(
                      flex: 2,
                      child: FilledButton.icon(
                        icon: const Icon(Icons.video_call, size: 16),
                        label: Text(joinLabel),
                        style: FilledButton.styleFrom(
                          backgroundColor: canJoin
                              ? AppColors.success
                              : Colors.grey,
                          padding: const EdgeInsets.symmetric(vertical: 8),
                        ),
                        onPressed: canJoin
                            ? () {
                                Navigator.push(
                                  context,
                                  MaterialPageRoute(
                                    builder: (_) => ConsultationRoomView(
                                      appointment: apt,
                                      role: 'patient',
                                      state: widget.state,
                                      localDisplayName:
                                          widget.state.currentPatient.name,
                                      localEmail:
                                          widget.state.currentPatient.email,
                                    ),
                                  ),
                                );
                              }
                            : null,
                      ),
                    ),
                    const SizedBox(width: 6),
                    // Reschedule Button
                    Expanded(
                      flex: 1,
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(vertical: 8),
                        ),
                        onPressed: () => _showRescheduleDialog(apt),
                        child: Text(
                          apt.isDelayed
                              ? (lang == 'bn' ? 'ফ্রি রিস্কেডিউল' : 'Free Resched')
                              : AppTranslations.get('reschedule', lang),
                          style: const TextStyle(fontSize: 11),
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    // Cancel / 100% Delay Refund Button
                    if (apt.isDelayed)
                      OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Colors.red,
                          side: const BorderSide(color: Colors.red),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 8,
                          ),
                        ),
                        onPressed: () => _showCancelDialog(apt),
                        child: Text(
                          lang == 'bn' ? '১০০% রিফান্ড' : '100% Refund',
                          style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.bold),
                        ),
                      )
                    else
                      IconButton(
                        icon: const Icon(
                          Icons.cancel_outlined,
                          color: Colors.red,
                          size: 20,
                        ),
                        onPressed: () => _showCancelDialog(apt),
                      ),
                  ],
                ),
              ],
            ],
          ),
        );
      },
    );
  }
}
