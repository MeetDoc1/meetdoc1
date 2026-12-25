import 'dart:async';

import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../core/supabase/supabase_config.dart';
import '../../core/theme/app_theme.dart';
import '../../core/voice/voice_navigation_bus.dart';
import '../../models/appointment.dart';
import '../../state/app_state.dart';

const Duration kAppointmentChatWindow = Duration(hours: 24);

class AppointmentChatMessageItem {
  final String id;
  final String appointmentId;
  final String senderUserId;
  final String senderRole;
  final String senderName;
  final String message;
  final DateTime createdAt;

  const AppointmentChatMessageItem({
    required this.id,
    required this.appointmentId,
    required this.senderUserId,
    required this.senderRole,
    required this.senderName,
    required this.message,
    required this.createdAt,
  });

  factory AppointmentChatMessageItem.fromRow(Map<String, dynamic> row) {
    return AppointmentChatMessageItem(
      id: row['id']?.toString() ?? '',
      appointmentId: row['appointment_id']?.toString() ?? '',
      senderUserId: row['sender_user_id']?.toString() ?? '',
      senderRole: row['sender_role']?.toString() == 'doctor' ? 'doctor' : 'patient',
      senderName: row['sender_name']?.toString() ?? '',
      message: row['message']?.toString() ?? '',
      createdAt:
          DateTime.tryParse(row['created_at']?.toString() ?? '')?.toLocal() ??
          DateTime.now(),
    );
  }
}

bool isAppointmentChatWritable(
  DateTime paidAtUtc,
  String status, {
  DateTime? nowUtc,
}) {
  if (status == 'CANCELLED') return false;
  final now = (nowUtc ?? DateTime.now().toUtc());
  final expiresAt = paidAtUtc.add(kAppointmentChatWindow);
  return now.isBefore(expiresAt) || now.isAtSameMomentAs(expiresAt);
}

String formatRemainingChatDuration(Duration remaining, bool isBn) {
  if (remaining <= Duration.zero) {
    return isBn ? '২৪ ঘণ্টা শেষ · শুধু পড়ার জন্য' : '24h ended · Read-only';
  }
  final totalMinutes = (remaining.inSeconds / 60).ceil().clamp(1, 1440);
  final hours = totalMinutes ~/ 60;
  final minutes = totalMinutes % 60;
  if (isBn) {
    return hours > 0 ? '$hours ঘণ্টা $minutes মি. বাকি' : '$minutes মিনিট বাকি';
  }
  return hours > 0 ? '${hours}h ${minutes}m left' : '${minutes}m left';
}

/// Standalone floating 24-hour post-booking chat launcher mounted in `MaterialApp.builder`.
/// Visible only for authenticated Patients and Doctors who have at least one PAID appointment.
class GlobalAppointmentChatOverlay extends StatelessWidget {
  final AppState state;
  final GlobalKey<NavigatorState> navigatorKey;

  const GlobalAppointmentChatOverlay({
    super.key,
    required this.state,
    required this.navigatorKey,
  });

  void _openChatSheet() {
    final navContext = navigatorKey.currentContext;
    if (navContext == null) return;
    showModalBottomSheet<void>(
      context: navContext,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (_) => _AppointmentChatSheet(state: state),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (!state.isAuthenticated) return const SizedBox.shrink();
    final role = state.currentRole;
    if (role != 'patient' && role != 'doctor') return const SizedBox.shrink();

    final paidAppointments = state.appointments
        .where((a) => a.paymentStatus == 'PAID')
        .toList();
    if (paidAppointments.isEmpty) return const SizedBox.shrink();

    final keyboardOpen = MediaQuery.viewInsetsOf(context).bottom > 0;
    return ListenableBuilder(
      listenable: VoiceNavigationBus.instance,
      builder: (context, _) {
        if (keyboardOpen ||
            VoiceNavigationBus.instance.floatingMicSuppressed ||
            VoiceNavigationBus.instance.isInLiveCall) {
          return const SizedBox.shrink();
        }

        final nowUtc = DateTime.now().toUtc();
        final activeCount = paidAppointments.where((apt) {
          final paidAt = DateTime.tryParse(apt.createdAt)?.toUtc() ?? nowUtc;
          return isAppointmentChatWritable(paidAt, apt.status, nowUtc: nowUtc);
        }).length;

        final bottomOffset =
            VoiceNavigationBus.instance.floatingMicBottomOffset + 56;
        final isDark = Theme.of(context).brightness == Brightness.dark;

        return Positioned(
          right: 16,
          bottom: bottomOffset,
          child: SafeArea(
            child: Stack(
              clipBehavior: Clip.none,
              children: [
                Material(
                  elevation: 2,
                  shadowColor: Colors.black.withValues(alpha: 0.16),
                  shape: CircleBorder(
                    side: BorderSide(
                      color: isDark
                          ? AppColors.darkBorder
                          : AppColors.lightBorder,
                    ),
                  ),
                  color: activeCount > 0
                      ? AppColors.primary
                      : Colors.blueGrey.shade600,
                  child: InkWell(
                    key: const Key('global_appointment_chat_fab'),
                    customBorder: const CircleBorder(),
                    onTap: _openChatSheet,
                    child: const Padding(
                      padding: EdgeInsets.all(11),
                      child: Icon(
                        Icons.chat_bubble_rounded,
                        color: Colors.white,
                        size: 21,
                      ),
                    ),
                  ),
                ),
                if (activeCount > 0)
                  Positioned(
                    top: -2,
                    right: -2,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 5,
                        vertical: 1,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.green.shade500,
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: Colors.white, width: 1.5),
                      ),
                      child: Text(
                        '$activeCount',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 10,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _AppointmentChatSheet extends StatefulWidget {
  final AppState state;

  const _AppointmentChatSheet({required this.state});

  @override
  State<_AppointmentChatSheet> createState() => _AppointmentChatSheetState();
}

class _AppointmentChatSheetState extends State<_AppointmentChatSheet> {
  final TextEditingController _inputController = TextEditingController();
  final ScrollController _scrollController = ScrollController();

  Map<String, DateTime> _paidAtByAppointment = {};
  String? _selectedAppointmentId;
  List<AppointmentChatMessageItem> _messages = [];
  bool _loading = true;
  bool _sending = false;
  String? _errorText;
  RealtimeChannel? _channel;
  Timer? _clockTimer;
  DateTime _nowUtc = DateTime.now().toUtc();

  List<Appointment> get _paidAppointments {
    final list = widget.state.appointments
        .where((a) => a.paymentStatus == 'PAID')
        .toList();
    list.sort((a, b) {
      final pa = _paidAtFor(a);
      final pb = _paidAtFor(b);
      final wa = isAppointmentChatWritable(pa, a.status, nowUtc: _nowUtc);
      final wb = isAppointmentChatWritable(pb, b.status, nowUtc: _nowUtc);
      if (wa != wb) return wa ? -1 : 1;
      return pb.compareTo(pa);
    });
    return list;
  }

  DateTime _paidAtFor(Appointment apt) {
    return _paidAtByAppointment[apt.id] ??
        DateTime.tryParse(apt.createdAt)?.toUtc() ??
        _nowUtc;
  }

  Appointment? get _activeAppointment {
    final list = _paidAppointments;
    if (list.isEmpty) return null;
    if (_selectedAppointmentId != null) {
      for (final apt in list) {
        if (apt.id == _selectedAppointmentId) return apt;
      }
    }
    return list.first;
  }

  @override
  void initState() {
    super.initState();
    _clockTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) {
        setState(() => _nowUtc = DateTime.now().toUtc());
      }
    });
    unawaited(_bootstrap());
  }

  @override
  void dispose() {
    _clockTimer?.cancel();
    _unsubscribe();
    _inputController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  void _unsubscribe() {
    final ch = _channel;
    _channel = null;
    if (ch != null && SupabaseConfig.isInitialized) {
      unawaited(SupabaseConfig.client.removeChannel(ch));
    }
  }

  Future<void> _bootstrap() async {
    final paid = _paidAppointments;
    if (paid.isEmpty) {
      if (mounted) setState(() => _loading = false);
      return;
    }

    if (SupabaseConfig.isConfigured && SupabaseConfig.isInitialized) {
      try {
        final ids = paid.map((a) => a.id).toList();
        final rows = await SupabaseConfig.client
            .from('payments_and_refunds')
            .select('appointment_id, created_at')
            .inFilter('appointment_id', ids)
            .eq('event_type', 'INITIAL_BOOKING')
            .order('created_at', ascending: true);

        final map = <String, DateTime>{};
        for (final raw in rows as List<dynamic>) {
          if (raw is Map<String, dynamic>) {
            final aptId = raw['appointment_id']?.toString();
            final ts = DateTime.tryParse(raw['created_at']?.toString() ?? '')
                ?.toUtc();
            if (aptId != null && ts != null && !map.containsKey(aptId)) {
              map[aptId] = ts;
            }
          }
        }
        if (mounted) {
          setState(() => _paidAtByAppointment = map);
        }
      } catch (_) {
        // Fallback cleanly to appointment.createdAt
      }
    }

    final initial = _activeAppointment;
    if (initial != null) {
      _selectedAppointmentId = initial.id;
      await _loadThread(initial.id);
    }
  }

  Future<void> _loadThread(String appointmentId) async {
    _unsubscribe();
    if (mounted) {
      setState(() {
        _loading = true;
        _errorText = null;
      });
    }

    if (!SupabaseConfig.isConfigured || !SupabaseConfig.isInitialized) {
      if (mounted) {
        setState(() {
          _messages = [];
          _loading = false;
        });
      }
      return;
    }

    try {
      final rows = await SupabaseConfig.client
          .from('appointment_chat_messages')
          .select(
            'id, appointment_id, sender_user_id, sender_role, sender_name, message, created_at',
          )
          .eq('appointment_id', appointmentId)
          .order('created_at', ascending: true)
          .limit(200);

      final parsed = (rows as List<dynamic>)
          .whereType<Map<String, dynamic>>()
          .map(AppointmentChatMessageItem.fromRow)
          .toList();

      if (mounted) {
        setState(() {
          _messages = parsed;
          _loading = false;
        });
        _scrollToBottom();
      }

      _channel = SupabaseConfig.client
          .channel('mobile-apt-chat-$appointmentId')
          .onPostgresChanges(
            event: PostgresChangeEvent.insert,
            schema: 'public',
            table: 'appointment_chat_messages',
            filter: PostgresChangeFilter(
              type: PostgresChangeFilterType.eq,
              column: 'appointment_id',
              value: appointmentId,
            ),
            callback: (payload) {
              final incoming = AppointmentChatMessageItem.fromRow(
                payload.newRecord,
              );
              if (!mounted) return;
              if (_messages.any((m) => m.id == incoming.id)) return;
              setState(() => _messages = [..._messages, incoming]);
              _scrollToBottom();
            },
          )
          .subscribe();
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _errorText = 'Unable to load chat messages right now.';
        });
      }
    }
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          _scrollController.position.maxScrollExtent,
          duration: const Duration(milliseconds: 200),
          curve: Curves.easeOut,
        );
      }
    });
  }

  Future<void> _sendMessage(Appointment apt) async {
    final text = _inputController.text.trim();
    final userId = widget.state.authUserId;
    if (text.isEmpty || userId == null || _sending) return;

    final paidAt = _paidAtFor(apt);
    if (!isAppointmentChatWritable(paidAt, apt.status, nowUtc: _nowUtc)) return;

    setState(() {
      _sending = true;
      _errorText = null;
    });

    try {
      final role = widget.state.currentRole == 'doctor' ? 'doctor' : 'patient';
      final senderName =
          (widget.state.authFullName?.trim().isNotEmpty ?? false)
          ? widget.state.authFullName!.trim()
          : (role == 'doctor' ? 'Doctor' : 'Patient');

      final inserted = await SupabaseConfig.client
          .from('appointment_chat_messages')
          .insert({
            'appointment_id': apt.id,
            'sender_user_id': userId,
            'sender_role': role,
            'sender_name': senderName,
            'message': text,
          })
          .select(
            'id, appointment_id, sender_user_id, sender_role, sender_name, message, created_at',
          )
          .single();

      final msg = AppointmentChatMessageItem.fromRow(inserted);
      _inputController.clear();
      if (mounted) {
        setState(() {
          if (!_messages.any((m) => m.id == msg.id)) {
            _messages = [..._messages, msg];
          }
          _sending = false;
        });
        _scrollToBottom();
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _sending = false;
          _errorText = e.toString().contains('row-level security')
              ? 'The 24-hour chat window has ended. This chat is now read-only.'
              : 'Unable to send message right now.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final isBn = widget.state.language == 'bn';
    final role = widget.state.currentRole;
    final paidList = _paidAppointments;
    final apt = _activeAppointment;

    if (apt == null) {
      return const SizedBox(height: 160);
    }

    final paidAt = _paidAtFor(apt);
    final expiresAt = paidAt.add(kAppointmentChatWindow);
    final remaining = expiresAt.difference(_nowUtc);
    final writable = isAppointmentChatWritable(
      paidAt,
      apt.status,
      nowUtc: _nowUtc,
    );
    final counterpartName = role == 'patient'
        ? (isBn ? apt.doctorNameBn : apt.doctorName)
        : (isBn ? apt.patientNameBn : apt.patientName);

    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;

    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.72,
        child: Column(
          children: [
            // Header
            Container(
              padding: const EdgeInsets.fromLTRB(16, 14, 10, 14),
              decoration: BoxDecoration(
                color: AppColors.primary,
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(22),
                ),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          counterpartName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Wrap(
                          spacing: 8,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            Text(
                              '${apt.customId ?? apt.date} · ${apt.time}',
                              style: TextStyle(
                                color: Colors.white.withValues(alpha: 0.9),
                                fontSize: 12,
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: writable
                                    ? Colors.white.withValues(alpha: 0.22)
                                    : Colors.amber.withValues(alpha: 0.35),
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Text(
                                formatRemainingChatDuration(
                                  writable ? remaining : Duration.zero,
                                  isBn,
                                ),
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close_rounded, color: Colors.white),
                  ),
                ],
              ),
            ),

            // Thread switcher
            if (paidList.length > 1)
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
                child: DropdownButtonFormField<String>(
                  initialValue: apt.id,
                  isExpanded: true,
                  decoration: const InputDecoration(
                    isDense: true,
                    contentPadding: EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 8,
                    ),
                    border: OutlineInputBorder(),
                  ),
                  items: paidList.map((item) {
                    final itemPaidAt = _paidAtFor(item);
                    final itemRem = itemPaidAt
                        .add(kAppointmentChatWindow)
                        .difference(_nowUtc);
                    final itemWritable = isAppointmentChatWritable(
                      itemPaidAt,
                      item.status,
                      nowUtc: _nowUtc,
                    );
                    final name = role == 'patient'
                        ? (isBn ? item.doctorNameBn : item.doctorName)
                        : (isBn ? item.patientNameBn : item.patientName);
                    return DropdownMenuItem<String>(
                      value: item.id,
                      child: Text(
                        '$name (${item.customId ?? item.date}) — ${formatRemainingChatDuration(itemWritable ? itemRem : Duration.zero, isBn)}',
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 13),
                      ),
                    );
                  }).toList(),
                  onChanged: (nextId) {
                    if (nextId != null && nextId != _selectedAppointmentId) {
                      setState(() => _selectedAppointmentId = nextId);
                      unawaited(_loadThread(nextId));
                    }
                  },
                ),
              ),

            // Messages list
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _messages.isEmpty
                  ? Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Text(
                          writable
                              ? (isBn
                                    ? 'পেমেন্ট সম্পন্ন হয়েছে! পরবর্তী ২৪ ঘণ্টা এখানে সরাসরি চ্যাট করতে পারবেন।'
                                    : 'Payment confirmed! You can chat directly here for the next 24 hours.')
                              : (isBn
                                    ? 'এই অ্যাপয়েন্টমেন্টে কোনো চ্যাট বার্তা নেই।'
                                    : 'No messages were sent during this 24-hour chat window.'),
                          textAlign: TextAlign.center,
                          style: Theme.of(context).textTheme.bodyMedium,
                        ),
                      ),
                    )
                  : ListView.builder(
                      controller: _scrollController,
                      padding: const EdgeInsets.all(12),
                      itemCount: _messages.length,
                      itemBuilder: (context, idx) {
                        final msg = _messages[idx];
                        final isMine =
                            msg.senderUserId == widget.state.authUserId;
                        return Align(
                          alignment: isMine
                              ? Alignment.centerRight
                              : Alignment.centerLeft,
                          child: Container(
                            margin: const EdgeInsets.symmetric(vertical: 4),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 8,
                            ),
                            constraints: BoxConstraints(
                              maxWidth: MediaQuery.sizeOf(context).width * 0.76,
                            ),
                            decoration: BoxDecoration(
                              color: isMine
                                  ? AppColors.primary
                                  : Theme.of(context).cardColor,
                              borderRadius: BorderRadius.circular(14),
                              border: isMine
                                  ? null
                                  : Border.all(
                                      color: Colors.grey.withValues(alpha: 0.25),
                                    ),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                if (!isMine)
                                  Text(
                                    msg.senderName,
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w700,
                                      color: Theme.of(
                                        context,
                                      ).textTheme.bodySmall?.color,
                                    ),
                                  ),
                                Text(
                                  msg.message,
                                  style: TextStyle(
                                    color: isMine ? Colors.white : null,
                                    fontSize: 14,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
            ),

            if (_errorText != null)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 6,
                ),
                color: Colors.red.withValues(alpha: 0.1),
                child: Text(
                  _errorText!,
                  style: TextStyle(color: Colors.red.shade700, fontSize: 12),
                ),
              ),

            // Footer: active composer or read-only banner
            if (writable)
              SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
                  child: Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _inputController,
                          maxLength: 2000,
                          buildCounter:
                              (
                                _, {
                                required currentLength,
                                required isFocused,
                                maxLength,
                              }) => null,
                          decoration: InputDecoration(
                            hintText: isBn
                                ? 'আপনার বার্তা লিখুন...'
                                : 'Type your message...',
                            isDense: true,
                            border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          onSubmitted: (_) => unawaited(_sendMessage(apt)),
                        ),
                      ),
                      const SizedBox(width: 8),
                      IconButton.filled(
                        onPressed: _sending
                            ? null
                            : () => unawaited(_sendMessage(apt)),
                        style: IconButton.styleFrom(
                          backgroundColor: AppColors.primary,
                          foregroundColor: Colors.white,
                        ),
                        icon: const Icon(Icons.send_rounded, size: 18),
                      ),
                    ],
                  ),
                ),
              )
            else
              SafeArea(
                top: false,
                child: Container(
                  width: double.infinity,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 12,
                  ),
                  color: Colors.amber.withValues(alpha: 0.14),
                  child: Text(
                    isBn
                        ? '২৪ ঘণ্টার চ্যাট সময় শেষ হয়েছে — এটি এখন শুধু পড়ার জন্য (Read-only)।'
                        : '24-hour chat window ended — Read-only history.',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: Colors.amber.shade900,
                      fontWeight: FontWeight.w600,
                      fontSize: 12.5,
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
