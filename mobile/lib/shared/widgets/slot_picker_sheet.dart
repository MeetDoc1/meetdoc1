import 'package:flutter/material.dart';
import '../../models/models.dart';
import '../../state/app_state.dart';
import '../../core/theme/app_theme.dart';
import '../../core/localization/app_translations.dart';
import 'booking_payment_sheet.dart';

class SlotPickerSheet extends StatefulWidget {
  final Doctor doctor;
  final AppState state;
  final VoidCallback onBookingComplete;
  final Future<void> Function(String date, String time)? onSlotPicked;
  final bool includeToday;

  const SlotPickerSheet({
    super.key,
    required this.doctor,
    required this.state,
    required this.onBookingComplete,
    this.onSlotPicked,
    this.includeToday = false,
  });

  @override
  State<SlotPickerSheet> createState() => _SlotPickerSheetState();
}

class _SlotPickerSheetState extends State<SlotPickerSheet> {
  late List<DateTime> _dates;
  late int _selectedDateIndex;
  String? _selectedSlot;

  @override
  void initState() {
    super.initState();
    // Booking window: Tomorrow (+1) through 7 days ahead (+7) in Asia/Dhaka clinic time
    final clinicNow = DateTime.now().toUtc().add(const Duration(hours: 6));
    final offset = widget.includeToday ? 0 : 1;
    _dates = List.generate(7, (i) => clinicNow.add(Duration(days: i + offset)));
    _selectedDateIndex = 0;
    widget.state.fetchDoctorBookedSlots(widget.doctor.id);
  }

  String _formatDate(DateTime d) {
    return '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  }

  String _formatDayLabel(DateTime d, String lang) {
    const daysEn = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const daysBn = ['সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র', 'শনি', 'রবি'];
    return lang == 'bn' ? daysBn[d.weekday - 1] : daysEn[d.weekday - 1];
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final selectedDateStr = _formatDate(_dates[_selectedDateIndex]);
    final availableSlots = widget.state.getAvailableSlots(
      widget.doctor.id,
      selectedDateStr,
      includeGraceWindow: widget.includeToday,
    );
    final isBlackout = widget.state.isDateBlackedOut(widget.doctor.id, selectedDateStr);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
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
              Text(
                AppTranslations.get('selectDateSlot', lang),
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                  color: AppColors.primary.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  '৳${widget.doctor.consultationFee}',
                  style: const TextStyle(
                    color: AppColors.primary,
                    fontWeight: FontWeight.bold,
                    fontSize: 13,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),

          // 7-Day Horizontal Date Selector (Tomorrow through +7 days)
          SizedBox(
            height: 70,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: _dates.length,
              separatorBuilder: (_, _) => const SizedBox(width: 8),
              itemBuilder: (context, idx) {
                final d = _dates[idx];
                final isSelected = _selectedDateIndex == idx;
                final dStr = _formatDate(d);
                final hasSlots = widget.state
                    .getAvailableSlots(
                      widget.doctor.id,
                      dStr,
                      includeGraceWindow: widget.includeToday,
                    )
                    .isNotEmpty;

                return GestureDetector(
                  onTap: () {
                    setState(() {
                      _selectedDateIndex = idx;
                      _selectedSlot = null;
                    });
                  },
                  child: Container(
                    width: 58,
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    decoration: BoxDecoration(
                      color: isSelected
                          ? AppColors.primary
                          : (hasSlots ? Colors.transparent : Colors.grey.withValues(alpha: 0.08)),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: isSelected ? AppColors.primary : AppColors.lightBorder,
                        width: isSelected ? 2 : 1,
                      ),
                    ),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(
                          _formatDayLabel(d, lang),
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                            color: isSelected ? Colors.white : AppColors.lightTextMuted,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${d.day}',
                          style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.bold,
                            color: isSelected ? Colors.white : AppColors.lightTextTitle,
                          ),
                        ),
                        if (!hasSlots)
                          Text(
                            lang == 'bn' ? 'পূর্ণ' : 'Full',
                            style: TextStyle(
                              fontSize: 9,
                              color: isSelected ? Colors.white70 : Colors.red,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
          const SizedBox(height: 18),

          // Vertical Slots Grid
          Text(
            AppTranslations.get('availableSlots', lang),
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
          ),
          const SizedBox(height: 8),

          if (isBlackout)
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.amber.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.amber.withValues(alpha: 0.3)),
              ),
              child: Row(
                children: [
                  const Icon(Icons.event_busy, color: Colors.amber, size: 20),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      lang == 'bn'
                          ? 'ডাক্তার এই তারিখে ছুটিতে রয়েছেন।'
                          : 'Doctor is on scheduled leave on this date.',
                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                    ),
                  ),
                ],
              ),
            )
          else if (availableSlots.isEmpty)
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.red.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  const Icon(Icons.block, color: Colors.red, size: 20),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      AppTranslations.get('noSlotsOnDate', lang),
                      style: const TextStyle(fontSize: 12, color: Colors.red, fontWeight: FontWeight.w600),
                    ),
                  ),
                ],
              ),
            )
          else
            SizedBox(
              height: 160,
              child: GridView.builder(
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 3,
                  crossAxisSpacing: 8,
                  mainAxisSpacing: 8,
                  childAspectRatio: 2.3,
                ),
                itemCount: availableSlots.length,
                itemBuilder: (context, idx) {
                  final slot = availableSlots[idx];
                  final isSelected = _selectedSlot == slot;

                  return GestureDetector(
                    onTap: () => setState(() => _selectedSlot = slot),
                    child: Container(
                      decoration: BoxDecoration(
                        color: isSelected
                            ? AppColors.primary
                            : AppColors.primary.withValues(alpha: 0.06),
                        border: Border.all(
                          color: isSelected ? AppColors.primary : AppColors.primary.withValues(alpha: 0.2),
                          width: isSelected ? 2 : 1,
                        ),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        slot,
                        style: TextStyle(
                          color: isSelected ? Colors.white : AppColors.primaryDark,
                          fontWeight: FontWeight.bold,
                          fontSize: 13,
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),
          const SizedBox(height: 16),

          // Proceed to Booking Payment Button
          SizedBox(
            width: double.infinity,
            height: 48,
            child: FilledButton(
              onPressed: _selectedSlot == null
                  ? null
                  : () async {
                      final pickedSlot = _selectedSlot!;
                      if (widget.onSlotPicked != null) {
                        Navigator.pop(context);
                        await widget.onSlotPicked!(selectedDateStr, pickedSlot);
                        return;
                      }
                      Navigator.pop(context); // Close slot picker
                      showModalBottomSheet(
                        context: context,
                        isScrollControlled: true,
                        backgroundColor: Colors.transparent,
                        builder: (_) => BookingPaymentSheet(
                          doctor: widget.doctor,
                          date: selectedDateStr,
                          time: pickedSlot,
                          state: widget.state,
                          onSuccess: widget.onBookingComplete,
                        ),
                      );
                    },
              child: Text(
                widget.onSlotPicked != null
                    ? (lang == 'bn' ? 'নতুন স্লট নিশ্চিত করুন' : 'Confirm New Slot')
                    : (lang == 'bn' ? 'পেমেন্ট ও বুকিং এগিয়ে নিন' : 'Continue to Payment'),
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
