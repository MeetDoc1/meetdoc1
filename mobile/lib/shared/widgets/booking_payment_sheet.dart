import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../models/models.dart';
import '../../state/app_state.dart';
import '../../core/theme/app_theme.dart';
import '../../core/localization/app_translations.dart';

class BookingPaymentSheet extends StatefulWidget {
  final Doctor doctor;
  final String date;
  final String time;
  final AppState state;
  final VoidCallback onSuccess;

  const BookingPaymentSheet({
    super.key,
    required this.doctor,
    required this.date,
    required this.time,
    required this.state,
    required this.onSuccess,
  });

  @override
  State<BookingPaymentSheet> createState() => _BookingPaymentSheetState();
}

class _BookingPaymentSheetState extends State<BookingPaymentSheet> {
  static const String _sandboxWallet = '01619777282';
  static const String _sandboxOtp = '123456';
  static const String _sandboxPin = '12121';

  String _selectedMethod = 'bKash';
  final _reasonController = TextEditingController();
  bool _isProcessing = false;
  bool _copiedSandbox = false;

  Future<void> _copySandboxNumber() async {
    await Clipboard.setData(const ClipboardData(text: _sandboxWallet));
    if (!mounted) return;
    setState(() => _copiedSandbox = true);
    Future.delayed(const Duration(milliseconds: 1800), () {
      if (mounted) setState(() => _copiedSandbox = false);
    });
  }

  @override
  void dispose() {
    _reasonController.dispose();
    super.dispose();
  }

  Future<void> _handleConfirm() async {
    setState(() => _isProcessing = true);

    final res = await widget.state.bookAppointment(
      doctor: widget.doctor,
      date: widget.date,
      time: widget.time,
      paymentMethod: _selectedMethod,
      reasonForVisit: _reasonController.text.trim(),
    );

    if (!mounted) return;
    setState(() => _isProcessing = false);

    if (res.success) {
      Navigator.pop(context);
      widget.onSuccess();
      if (res.message != null) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(res.message!)));
      }
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(res.error ?? 'Booking failed.'),
          backgroundColor: AppColors.danger,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final fee = widget.doctor.consultationFee;
    final doctorShare = (fee * 0.75).round();
    final platformFee = fee - doctorShare;

    return Container(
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
      child: SingleChildScrollView(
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
            const SizedBox(height: 16),
            Text(
              AppTranslations.get('paymentSummary', lang),
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 12),

            // Doctor details card
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  CircleAvatar(
                    radius: 24,
                    backgroundColor: AppColors.primary,
                    child: Text(
                      widget.doctor.name.replaceFirst('Dr. ', '').isNotEmpty
                          ? widget.doctor.name
                                .replaceFirst('Dr. ', '')
                                .substring(0, 1)
                                .toUpperCase()
                          : 'D',
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          lang == 'bn'
                              ? widget.doctor.nameBn
                              : widget.doctor.name,
                          style: const TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 15,
                          ),
                        ),
                        Text(
                          lang == 'bn'
                              ? widget.doctor.specialtyBn
                              : widget.doctor.specialty,
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.lightTextMuted,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Row(
                          children: [
                            const Icon(
                              Icons.event,
                              size: 14,
                              color: AppColors.primary,
                            ),
                            const SizedBox(width: 4),
                            Text(
                              '${widget.date} • ${widget.time}',
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),

            // Reason for visit input
            TextField(
              controller: _reasonController,
              decoration: InputDecoration(
                labelText: lang == 'bn'
                    ? 'পরামর্শের কারণ / লক্ষণ'
                    : 'Reason for Visit / Symptoms',
                hintText: lang == 'bn'
                    ? 'যেমন: জ্বর ও কাশি ৩ দিন ধরে'
                    : 'e.g. Mild fever and sore throat',
              ),
            ),
            const SizedBox(height: 16),

            // Fee breakdown
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                border: Border.all(color: AppColors.lightBorder),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        AppTranslations.get('doctorShare', lang),
                        style: const TextStyle(fontSize: 13),
                      ),
                      Text(
                        '৳$doctorShare',
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        AppTranslations.get('platformFee', lang),
                        style: const TextStyle(fontSize: 13),
                      ),
                      Text(
                        '৳$platformFee',
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                  const Divider(height: 16),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        AppTranslations.get('totalAmount', lang),
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      Text(
                        '৳$fee',
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                          color: AppColors.primary,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),

            // Payment method selector
            Text(
              AppTranslations.get('payWith', lang),
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                _buildMethodCard(
                  label: lang == 'bn' ? 'বিকাশ' : 'bKash',
                  subtitle: lang == 'bn' ? 'সরাসরি পেমেন্ট' : 'Instant',
                  value: 'bKash',
                  brandColor: const Color(0xFFE2136E),
                  isBkash: true,
                ),
                const SizedBox(width: 8),
                _buildMethodCard(
                  label: lang == 'bn' ? 'নগদ' : 'Nagad',
                  subtitle: lang == 'bn' ? 'রিজার্ভ' : 'Reserve',
                  value: 'Nagad',
                  brandColor: const Color(0xFFF7941D),
                ),
                const SizedBox(width: 8),
                _buildMethodCard(
                  label: lang == 'bn' ? 'কার্ড' : 'Card',
                  subtitle: lang == 'bn' ? 'রিজার্ভ' : 'Reserve',
                  value: 'Visa/Mastercard',
                  brandColor: AppColors.accent,
                ),
              ],
            ),
            if (_selectedMethod == 'bKash') ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(
                  color: Theme.of(context).brightness == Brightness.dark
                      ? const Color(0xFF281622)
                      : const Color(0xFFFFF5F9),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: const Color(0xFFE2136E).withValues(alpha: 0.28),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          lang == 'bn' ? 'স্যান্ডবক্স টেস্ট নম্বর' : 'Sandbox test wallet',
                          style: const TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w600,
                            color: Color(0xFFE2136E),
                          ),
                        ),
                        Text(
                          'OTP $_sandboxOtp · PIN $_sandboxPin',
                          style: TextStyle(
                            fontSize: 11,
                            color: Theme.of(context).brightness == Brightness.dark
                                ? AppColors.darkTextMuted
                                : AppColors.lightTextMuted,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const SelectableText(
                          _sandboxWallet,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.4,
                          ),
                        ),
                        OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(0, 32),
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                            side: BorderSide(
                              color: const Color(0xFFE2136E).withValues(alpha: 0.4),
                            ),
                            foregroundColor: const Color(0xFFE2136E),
                          ),
                          icon: Icon(
                            _copiedSandbox ? Icons.check_rounded : Icons.copy_rounded,
                            size: 14,
                          ),
                          label: Text(
                            _copiedSandbox
                                ? (lang == 'bn' ? 'কপি হয়েছে' : 'Copied')
                                : (lang == 'bn' ? 'কপি' : 'Copy'),
                            style: const TextStyle(fontSize: 12),
                          ),
                          onPressed: _copySandboxNumber,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 16),

            // Pay button
            SizedBox(
              width: double.infinity,
              height: 48,
              child: FilledButton(
                style: _selectedMethod == 'bKash'
                    ? FilledButton.styleFrom(
                        backgroundColor: const Color(0xFFE2136E),
                        foregroundColor: Colors.white,
                      )
                    : null,
                onPressed: _isProcessing ? null : _handleConfirm,
                child: _isProcessing
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (_selectedMethod == 'bKash') ...[
                            const _BkashBirdIcon(size: 20, white: true),
                            const SizedBox(width: 8),
                          ],
                          Text(
                            _selectedMethod == 'bKash'
                                ? (lang == 'bn'
                                      ? 'বিকাশে পেমেন্ট (৳$fee)'
                                      : 'Pay with bKash (৳$fee)')
                                : '${AppTranslations.get('confirmAndPay', lang)} (৳$fee)',
                            style: const TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ],
                      ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMethodCard({
    required String label,
    required String subtitle,
    required String value,
    required Color brandColor,
    bool isBkash = false,
  }) {
    final isSelected = _selectedMethod == value;
    return Expanded(
      child: GestureDetector(
        onTap: () => setState(() => _selectedMethod = value),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 6),
          decoration: BoxDecoration(
            color: isSelected
                ? brandColor.withValues(alpha: 0.12)
                : Colors.transparent,
            border: Border.all(
              color: isSelected ? brandColor : AppColors.lightBorder,
              width: isSelected ? 2 : 1,
            ),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Column(
            children: [
              if (isBkash)
                const _BkashBirdIcon(size: 22)
              else
                Icon(Icons.payment_rounded, color: brandColor, size: 20),
              const SizedBox(height: 4),
              Text(
                label,
                style: TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 12,
                  color: isSelected ? brandColor : AppColors.lightTextBody,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
                style: TextStyle(
                  fontSize: 10,
                  fontWeight: FontWeight.w600,
                  color: isSelected
                      ? brandColor.withValues(alpha: 0.85)
                      : AppColors.lightTextMuted,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _BkashBirdIcon extends StatelessWidget {
  final double size;
  final bool white;

  const _BkashBirdIcon({this.size = 22, this.white = false});

  @override
  Widget build(BuildContext context) {
    final radius = (size * 0.24).clamp(4.0, 10.0);
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(
          color: white
              ? Colors.white.withValues(alpha: 0.55)
              : const Color(0xFFE2136E).withValues(alpha: 0.2),
          width: white ? 1.3 : 1,
        ),
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(radius - 1),
        child: Image.asset(
          'assets/images/bkash-logo.png',
          width: size,
          height: size,
          fit: BoxFit.cover,
        ),
      ),
    );
  }
}
