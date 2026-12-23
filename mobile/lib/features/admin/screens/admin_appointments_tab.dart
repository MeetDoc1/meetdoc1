import 'package:flutter/material.dart';

import '../../../core/constants/specialties.dart';
import '../../../core/localization/app_translations.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/widgets/consultation_room_view.dart';
import '../../../shared/widgets/status_badge.dart';
import '../../../utils/appointment_filters.dart';
import '../../../utils/display_id.dart';

class AdminAppointmentsTab extends StatefulWidget {
  final AppState state;

  const AdminAppointmentsTab({super.key, required this.state});

  @override
  State<AdminAppointmentsTab> createState() => _AdminAppointmentsTabState();
}

class _AdminAppointmentsTabState extends State<AdminAppointmentsTab> {
  String _selectedStatus = 'ALL';
  String _selectedSpecialty = 'all';
  final _searchController = TextEditingController();
  String _query = '';

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final specOptions = resolveSpecialtyOptions(widget.state.specialties);

    final clinicNow = widget.state.clinicNow;
    final apts = filterAdminAppointments(
      widget.state.appointments,
      statusFilter: _selectedStatus,
      specialtyFilter: _selectedSpecialty,
      query: _query,
      clinicNowUtc: clinicNow,
    );

    return Column(
      children: [
        // Filter Header
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          color: Theme.of(context).cardTheme.color,
          child: Column(
            children: [
              TextField(
                controller: _searchController,
                onChanged: (val) => setState(() => _query = val),
                decoration: InputDecoration(
                  hintText: lang == 'bn'
                      ? 'অ্যাপয়েন্টমেন্ট আইডি, রোগী, ডাক্তার বা বিভাগ খুঁজুন...'
                      : 'Search by Apt ID, patient, doctor, or specialty...',
                  prefixIcon: const Icon(Icons.search, size: 20),
                  contentPadding: const EdgeInsets.symmetric(vertical: 8),
                ),
              ),
              const SizedBox(height: 8),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    lang == 'bn'
                        ? '${apts.length}টি রেকর্ড দেখানো হচ্ছে'
                        : 'Showing ${apts.length} records',
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.lightTextMuted,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: DropdownButton<String>(
                      value: _selectedSpecialty,
                      isExpanded: true,
                      underline: const SizedBox(),
                      items: [
                        DropdownMenuItem(
                          value: 'all',
                          child: Text(
                            lang == 'bn' ? 'সব বিভাগ' : 'All Specialties',
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 12.5),
                          ),
                        ),
                        ...specOptions.map((s) {
                          final name = s['name']?.toString() ?? '';
                          final nameBn = s['name_bn']?.toString() ?? name;
                          return DropdownMenuItem(
                            value: name,
                            child: Text(
                              lang == 'bn' ? nameBn : name,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 12.5),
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
                  const SizedBox(width: 8),
                  DropdownButton<String>(
                    value: _selectedStatus,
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
                      if (val != null) setState(() => _selectedStatus = val);
                    },
                  ),
                ],
              ),
            ],
          ),
        ),

        // List
        Expanded(
          child: ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: apts.length,
            separatorBuilder: (_, _) => const SizedBox(height: 10),
            itemBuilder: (context, idx) {
              final apt = apts[idx];

              return Container(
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
                          formatDisplayId(apt.customId, rawId: apt.id),
                          style: const TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 13,
                            color: AppColors.primary,
                          ),
                        ),
                        StatusBadge(
                          status: effectiveAppointmentStatus(apt, clinicNow),
                          language: lang,
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Patient: ${apt.patientName}',
                                style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 13,
                                ),
                              ),
                              Text(
                                'Doctor: ${apt.doctorName}',
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: AppColors.lightTextBody,
                                ),
                              ),
                              Text(
                                '${apt.date} • ${apt.time}',
                                style: const TextStyle(
                                  fontSize: 11,
                                  color: AppColors.lightTextMuted,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              '৳${apt.consultationFee}',
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 15,
                                color: AppColors.primary,
                              ),
                            ),
                            Text(
                              'Platform: ৳${apt.platformFee}',
                              style: const TextStyle(
                                fontSize: 10,
                                color: AppColors.lightTextMuted,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                    if ((effectiveAppointmentStatus(apt, clinicNow) == 'IN_PROGRESS' ||
                            effectiveAppointmentStatus(apt, clinicNow) == 'UPCOMING' ||
                            effectiveAppointmentStatus(apt, clinicNow) == 'RESCHEDULED') &&
                        !apt.callClosed) ...[
                      const SizedBox(height: 10),
                      SizedBox(
                        width: double.infinity,
                        child: FilledButton.tonalIcon(
                          icon: const Icon(Icons.video_call_rounded, size: 18),
                          label: Text(
                            effectiveAppointmentStatus(apt, clinicNow) == 'IN_PROGRESS'
                                ? 'Enter Ongoing Call (Audit)'
                                : 'Inspect Video Room',
                            style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 12,
                            ),
                          ),
                          onPressed: () {
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => ConsultationRoomView(
                                  appointment: apt,
                                  role: 'admin',
                                  state: widget.state,
                                  localDisplayName: 'Platform Administrator',
                                  localEmail: widget.state.authEmail,
                                ),
                              ),
                            );
                          },
                        ),
                      ),
                    ],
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
