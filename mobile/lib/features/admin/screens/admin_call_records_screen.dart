import 'package:flutter/material.dart';
import '../../../core/theme/app_theme.dart';
import '../../../models/models.dart';
import '../../../state/app_state.dart';
import '../../../utils/display_id.dart';

class AdminCallRecordsScreen extends StatefulWidget {
  final AppState state;

  const AdminCallRecordsScreen({super.key, required this.state});

  @override
  State<AdminCallRecordsScreen> createState() => _AdminCallRecordsScreenState();
}

class _AdminCallRecordsScreenState extends State<AdminCallRecordsScreen> {
  final TextEditingController _searchController = TextEditingController();
  String _searchQuery = '';
  String _selectedDate = '';
  bool _purging = false;
  String? _statusMessage;
  final Map<String, String> _signedUrls = {};
  final Set<String> _loadingUrls = {};

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _runAutoPurgeAndRefresh();
    });
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _runAutoPurgeAndRefresh() async {
    if (_purging) return;
    setState(() => _purging = true);
    try {
      final deleted = await widget.state.purgeExpiredCallScreenshots();
      await widget.state.refreshAllData();
      if (mounted) {
        setState(() {
          if (deleted > 0) {
            _statusMessage =
                'Auto-deleted $deleted expired screenshot(s) older than 7 days.';
          }
        });
      }
    } finally {
      if (mounted) {
        setState(() => _purging = false);
      }
    }
  }

  Future<void> _ensureSignedUrl(String storagePath) async {
    if (storagePath.isEmpty ||
        _signedUrls.containsKey(storagePath) ||
        _loadingUrls.contains(storagePath)) {
      return;
    }
    _loadingUrls.add(storagePath);
    final url = await widget.state.createCallScreenshotSignedUrl(storagePath);
    _loadingUrls.remove(storagePath);
    if (url != null && mounted) {
      setState(() => _signedUrls[storagePath] = url);
    }
  }

  String _formatClinicDateTime(DateTime utcInstant) {
    final bst = utcInstant.toUtc().add(const Duration(hours: 6));
    final y = bst.year.toString().padLeft(4, '0');
    final mo = bst.month.toString().padLeft(2, '0');
    final d = bst.day.toString().padLeft(2, '0');
    final h = bst.hour.toString().padLeft(2, '0');
    final mi = bst.minute.toString().padLeft(2, '0');
    final s = bst.second.toString().padLeft(2, '0');
    return '$y-$mo-$d $h:$mi:$s BST';
  }

  int _daysLeft(DateTime expiresAt) {
    final diff = expiresAt.toUtc().difference(DateTime.now().toUtc());
    final days = (diff.inHours / 24).ceil();
    return days < 0 ? 0 : days;
  }

  Future<void> _pickDate(BuildContext context) async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _selectedDate.isNotEmpty
          ? (DateTime.tryParse(_selectedDate) ?? now)
          : now,
      firstDate: now.subtract(const Duration(days: 30)),
      lastDate: now.add(const Duration(days: 1)),
    );
    if (picked != null && mounted) {
      final iso =
          '${picked.year.toString().padLeft(4, '0')}-'
          '${picked.month.toString().padLeft(2, '0')}-'
          '${picked.day.toString().padLeft(2, '0')}';
      setState(() => _selectedDate = iso);
    }
  }

  void _openPreviewModal(BuildContext context, CallScreenshotRecord shot) {
    final url = _signedUrls[shot.storagePath];
    final elapsed = formatElapsedSeconds(shot.elapsedSeconds);
    showDialog<void>(
      context: context,
      builder: (_) => Dialog(
        insetPadding: const EdgeInsets.all(16),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      'Snapshot • $elapsed Elapsed',
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 15,
                      ),
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close),
                    onPressed: () => Navigator.pop(context),
                  ),
                ],
              ),
              ClipRRect(
                borderRadius: BorderRadius.circular(10),
                child: url != null
                    ? InteractiveViewer(
                        child: Image.network(
                          url,
                          fit: BoxFit.contain,
                          errorBuilder: (_, _, _) => const SizedBox(
                            height: 180,
                            child: Center(child: Text('Unable to load JPG')),
                          ),
                        ),
                      )
                    : const SizedBox(
                        height: 180,
                        child: Center(child: CircularProgressIndicator()),
                      ),
              ),
              const SizedBox(height: 10),
              Text(
                'Meeting ID: ${shot.meetingRoomId}',
                style: const TextStyle(
                  fontWeight: FontWeight.w600,
                  fontSize: 12,
                ),
              ),
              Text(
                'Present: ${shot.presentParticipants}',
                style: const TextStyle(fontSize: 12),
              ),
              Text(
                'Captured: ${_formatClinicDateTime(shot.capturedAt)} (${shot.capturedByRole.toUpperCase()})',
                style: const TextStyle(
                  fontSize: 11,
                  color: AppColors.lightTextMuted,
                ),
              ),
              Text(
                'Auto-deletes in ${_daysLeft(shot.expiresAt)} day(s) (7-day retention)',
                style: const TextStyle(
                  fontSize: 11,
                  color: AppColors.primary,
                  fontWeight: FontWeight.w600,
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
    final allShots = widget.state.callScreenshots;
    final dates = allShots
        .map((s) => s.capturedDate)
        .where((d) => d.isNotEmpty)
        .toSet()
        .toList()
      ..sort((a, b) => b.compareTo(a));

    final query = _searchQuery.trim().toLowerCase();
    final filtered = allShots.where((s) {
      if (_selectedDate.isNotEmpty && s.capturedDate != _selectedDate) {
        return false;
      }
      if (query.isEmpty) return true;
      return s.meetingRoomId.toLowerCase().contains(query) ||
          s.appointmentId.toLowerCase().contains(query) ||
          (s.appointmentCustomId ?? '').toLowerCase().contains(query) ||
          s.doctorName.toLowerCase().contains(query) ||
          s.patientName.toLowerCase().contains(query);
    }).toList();

    for (final shot in filtered.take(30)) {
      _ensureSignedUrl(shot.storagePath);
    }

    final grouped = <String, List<CallScreenshotRecord>>{};
    for (final shot in filtered) {
      grouped.putIfAbsent(shot.meetingRoomId, () => []).add(shot);
    }
    for (final list in grouped.values) {
      list.sort((a, b) => a.elapsedSeconds.compareTo(b.elapsedSeconds));
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Call Records & Screenshots'),
        actions: [
          IconButton(
            tooltip: 'Refresh & Purge >7d',
            onPressed: _purging ? null : _runAutoPurgeAndRefresh,
            icon: _purging
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _runAutoPurgeAndRefresh,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: AppColors.primary.withValues(alpha: 0.25),
                ),
              ),
              child: Row(
                children: const [
                  Icon(Icons.auto_delete_rounded, color: AppColors.primary),
                  SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      '7-Day Retention: Random JPG proof snapshots are grouped by Meeting ID in Supabase and automatically deleted after 7 days.',
                      style: TextStyle(fontSize: 12, height: 1.35),
                    ),
                  ),
                ],
              ),
            ),
            if (_statusMessage != null) ...[
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: Colors.green.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  _statusMessage!,
                  style: const TextStyle(
                    fontSize: 12,
                    color: Colors.green,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _searchController,
                    decoration: const InputDecoration(
                      prefixIcon: Icon(Icons.search),
                      hintText: 'Search Meeting ID, APT ID, doctor, or patient',
                      isDense: true,
                      border: OutlineInputBorder(),
                    ),
                    onChanged: (val) => setState(() => _searchQuery = val),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton.filledTonal(
                  tooltip: 'Filter by date',
                  icon: const Icon(Icons.calendar_today_rounded),
                  onPressed: () => _pickDate(context),
                ),
              ],
            ),
            if (dates.isNotEmpty || _selectedDate.isNotEmpty) ...[
              const SizedBox(height: 10),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: ChoiceChip(
                        label: Text('All (${allShots.length})'),
                        selected: _selectedDate.isEmpty,
                        onSelected: (_) => setState(() => _selectedDate = ''),
                      ),
                    ),
                    ...dates.map(
                      (d) => Padding(
                        padding: const EdgeInsets.only(right: 6),
                        child: ChoiceChip(
                          label: Text(d),
                          selected: _selectedDate == d,
                          onSelected: (_) => setState(() => _selectedDate = d),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 14),
            if (grouped.isEmpty)
              Container(
                padding: const EdgeInsets.all(28),
                decoration: BoxDecoration(
                  color: Theme.of(context).cardTheme.color,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: AppColors.lightBorder),
                ),
                child: Column(
                  children: const [
                    Icon(
                      Icons.videocam_off_rounded,
                      size: 36,
                      color: AppColors.lightTextMuted,
                    ),
                    SizedBox(height: 8),
                    Text(
                      'No Call Screenshots Found',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 15,
                      ),
                    ),
                    SizedBox(height: 4),
                    Text(
                      'Random JPG snapshots recorded during live calls appear here by Meeting ID and date.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 12,
                        color: AppColors.lightTextMuted,
                      ),
                    ),
                  ],
                ),
              )
            else
              ...grouped.entries.map((entry) {
                final shots = entry.value;
                final first = shots.first;
                return Container(
                  margin: const EdgeInsets.only(bottom: 14),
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
                          Expanded(
                            child: Text(
                              'Meeting: ${entry.key}',
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 14,
                                color: AppColors.primary,
                              ),
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.green.withValues(alpha: 0.14),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Text(
                              '${shots.length} JPG${shots.length == 1 ? '' : 's'}',
                              style: const TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.bold,
                                color: Colors.green,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${formatDisplayId(first.appointmentCustomId, rawId: first.appointmentId)} • ${first.doctorName} & ${first.patientName}',
                        style: const TextStyle(
                          fontWeight: FontWeight.w600,
                          fontSize: 13,
                        ),
                      ),
                      Text(
                        'Date: ${first.capturedDate}',
                        style: const TextStyle(
                          fontSize: 11,
                          color: AppColors.lightTextMuted,
                        ),
                      ),
                      const SizedBox(height: 10),
                      SizedBox(
                        height: 196,
                        child: ListView.separated(
                          scrollDirection: Axis.horizontal,
                          itemCount: shots.length,
                          separatorBuilder: (_, _) => const SizedBox(width: 10),
                          itemBuilder: (_, idx) {
                            final shot = shots[idx];
                            final url = _signedUrls[shot.storagePath];
                            final elapsed = formatElapsedSeconds(
                              shot.elapsedSeconds,
                            );
                            return InkWell(
                              onTap: () => _openPreviewModal(context, shot),
                              borderRadius: BorderRadius.circular(10),
                              child: Container(
                                width: 210,
                                decoration: BoxDecoration(
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(
                                    color: AppColors.lightBorder,
                                  ),
                                ),
                                clipBehavior: Clip.antiAlias,
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Expanded(
                                      child: Stack(
                                        fit: StackFit.expand,
                                        children: [
                                          Container(
                                            color: const Color(0xFF0F172A),
                                            child: url != null
                                                ? Image.network(
                                                    url,
                                                    fit: BoxFit.cover,
                                                    errorBuilder: (_, _, _) =>
                                                        const Center(
                                                      child: Icon(
                                                        Icons.broken_image,
                                                        color: Colors.white54,
                                                      ),
                                                    ),
                                                  )
                                                : const Center(
                                                    child: SizedBox(
                                                      width: 18,
                                                      height: 18,
                                                      child:
                                                          CircularProgressIndicator(
                                                        strokeWidth: 2,
                                                      ),
                                                    ),
                                                  ),
                                          ),
                                          Positioned(
                                            top: 6,
                                            left: 6,
                                            child: Container(
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                horizontal: 6,
                                                vertical: 2,
                                              ),
                                              decoration: BoxDecoration(
                                                color: Colors.red
                                                    .withValues(alpha: 0.9),
                                                borderRadius:
                                                    BorderRadius.circular(5),
                                              ),
                                              child: Text(
                                                '● $elapsed',
                                                style: const TextStyle(
                                                  color: Colors.white,
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.bold,
                                                ),
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    Padding(
                                      padding: const EdgeInsets.all(8),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            shot.presentParticipants,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.bold,
                                            ),
                                          ),
                                          Text(
                                            '${_formatClinicDateTime(shot.capturedAt)} • ${_daysLeft(shot.expiresAt)}d left',
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              fontSize: 10,
                                              color: AppColors.lightTextMuted,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          },
                        ),
                      ),
                    ],
                  ),
                );
              }),
          ],
        ),
      ),
    );
  }
}
