import 'package:flutter/material.dart';

import '../../../core/theme/app_theme.dart';
import '../../../state/app_state.dart';
import '../../patient/services/ai_service.dart';

class AdminSecurityMonitorScreen extends StatefulWidget {
  final AppState state;
  final AiService? aiService;

  const AdminSecurityMonitorScreen({
    super.key,
    required this.state,
    this.aiService,
  });

  @override
  State<AdminSecurityMonitorScreen> createState() => _AdminSecurityMonitorScreenState();
}

class _AdminSecurityMonitorScreenState extends State<AdminSecurityMonitorScreen> {
  late final AiService _service;
  Map<String, dynamic>? _overview;
  bool _loading = true;
  String? _error;
  String? _notice;
  String _filter = 'all';

  @override
  void initState() {
    super.initState();
    _service = widget.aiService ?? AiService();
    _loadOverview();
  }

  Future<void> _loadOverview() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data = await _service.fetchSecurityOverview(
        adminName: widget.state.authFullName ?? 'Mobile Admin',
      );
      if (!mounted) return;
      setState(() {
        _overview = data;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'Unable to connect to Security Monitor (${_service.baseUrl}). Ensure FastAPI is running.';
        _loading = false;
      });
    }
  }

  Future<void> _blockIp(String ip, String reason, {int? minutes = 60}) async {
    try {
      await _service.blockIpAddress(
        ip: ip,
        reason: reason,
        durationMinutes: minutes,
        adminName: widget.state.authFullName ?? 'Mobile Admin',
      );
      if (!mounted) return;
      setState(() => _notice = 'Blocked IP $ip immediately.');
      await _loadOverview();
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  Future<void> _unblockIp(String ip) async {
    try {
      await _service.unblockIpAddress(
        ip: ip,
        adminName: widget.state.authFullName ?? 'Mobile Admin',
      );
      if (!mounted) return;
      setState(() => _notice = 'Unblocked IP $ip.');
      await _loadOverview();
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  Future<void> _simulateThreat() async {
    try {
      await _service.simulateSecurityThreat(
        ip: '185.220.101.42',
        platform: 'mobile',
        adminName: widget.state.authFullName ?? 'Mobile Admin',
      );
      if (!mounted) return;
      setState(() => _notice = 'Simulated suspicious IP 185.220.101.42 — ready to block.');
      await _loadOverview();
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final summary = (_overview?['summary'] as Map<String, dynamic>?) ?? const {};
    final ips = ((_overview?['ips'] as List?) ?? const []).cast<Map<String, dynamic>>();
    final blocked = ((_overview?['blocked_ips'] as List?) ?? const []).cast<Map<String, dynamic>>();

    final filteredIps = ips.where((item) {
      if (_filter == 'suspicious') {
        return item['risk_level'] == 'SUSPICIOUS' || item['risk_level'] == 'WATCH';
      }
      if (_filter == 'web') return item['platform'] == 'web';
      if (_filter == 'mobile') return item['platform'] == 'mobile';
      if (_filter == 'blocked') return item['is_blocked'] == true;
      return true;
    }).toList();

    return Scaffold(
      appBar: AppBar(
        title: const Text('Live IP & Threat Monitor'),
        actions: [
          IconButton(
            tooltip: 'Simulate Suspicious IP',
            icon: const Icon(Icons.bolt_rounded),
            onPressed: _simulateThreat,
          ),
          IconButton(
            tooltip: 'Refresh',
            icon: const Icon(Icons.refresh_rounded),
            onPressed: _loadOverview,
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _loadOverview,
        child: ListView(
          padding: const EdgeInsets.all(14),
          children: [
            if (_error != null)
              Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFFEF2F2),
                  border: Border.all(color: const Color(0xFFFCA5A5)),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(_error!, style: const TextStyle(color: Color(0xFF991B1B), fontSize: 12)),
              ),
            if (_notice != null)
              Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFECFDF5),
                  border: Border.all(color: const Color(0xFF6EE7B7)),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(_notice!, style: const TextStyle(color: Color(0xFF065F46), fontSize: 12, fontWeight: FontWeight.w600)),
              ),

            // Top KPI Strip
            Row(
              children: [
                _kpiCard('Active IPs', '${summary['active_ips_5m'] ?? 0}', AppColors.primary),
                const SizedBox(width: 8),
                _kpiCard('Suspicious', '${summary['suspicious_count'] ?? 0}', Colors.red.shade700),
                const SizedBox(width: 8),
                _kpiCard('Blocked', '${summary['blocked_count'] ?? 0}', Colors.blueGrey.shade800),
              ],
            ),
            const SizedBox(height: 12),

            // Filter Chips
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  for (final entry in const [
                    ['all', 'All'],
                    ['suspicious', 'Suspicious'],
                    ['web', 'Web'],
                    ['mobile', 'Mobile'],
                    ['blocked', 'Blocked'],
                  ])
                    Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: ChoiceChip(
                        label: Text(entry[1]),
                        selected: _filter == entry[0],
                        onSelected: (_) => setState(() => _filter = entry[0]),
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 12),

            const Text(
              'Connected Client IPs (Highest Risk First)',
              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
            ),
            const SizedBox(height: 8),

            if (_loading && _overview == null)
              const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))
            else if (filteredIps.isEmpty)
              const Padding(
                padding: EdgeInsets.all(16),
                child: Text('No IP activity recorded for this filter yet.'),
              )
            else
              ...filteredIps.map((item) {
                final ip = item['ip']?.toString() ?? 'unknown';
                final level = item['risk_level']?.toString() ?? 'SAFE';
                final isBlocked = item['is_blocked'] == true;
                final isSelf = item['is_self'] == true;
                final flags = ((item['flags'] as List?) ?? const []).map((e) => e.toString()).toList();

                return Card(
                  margin: const EdgeInsets.only(bottom: 10),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              isSelf ? '$ip (YOU)' : ip,
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                              decoration: BoxDecoration(
                                color: level == 'SUSPICIOUS'
                                    ? const Color(0xFFFEE2E2)
                                    : level == 'BLOCKED'
                                        ? Colors.black87
                                        : const Color(0xFFDCFCE7),
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(
                                '$level (${item['risk_score'] ?? 0}%)',
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.bold,
                                  color: level == 'SUSPICIOUS'
                                      ? const Color(0xFF991B1B)
                                      : level == 'BLOCKED'
                                          ? Colors.white
                                          : const Color(0xFF166534),
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${(item['platform'] ?? 'web').toString().toUpperCase()} • ${item['user_label'] ?? 'Anonymous'} (${item['user_role'] ?? 'public'}) • ${item['requests_last_min'] ?? 0} req/m',
                          style: const TextStyle(fontSize: 12, color: AppColors.lightTextMuted),
                        ),
                        if (flags.isNotEmpty) ...[
                          const SizedBox(height: 4),
                          Text(
                            flags.join(' • '),
                            style: const TextStyle(fontSize: 11, color: Color(0xFFB91C1C), fontWeight: FontWeight.w600),
                          ),
                        ],
                        const SizedBox(height: 8),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            if (isBlocked)
                              OutlinedButton(
                                onPressed: () => _unblockIp(ip),
                                child: const Text('Unblock'),
                              )
                            else if (!isSelf) ...[
                              FilledButton(
                                style: FilledButton.styleFrom(backgroundColor: Colors.red.shade700),
                                onPressed: () => _blockIp(
                                  ip,
                                  flags.isNotEmpty ? flags.join('; ') : 'Blocked by Mobile Admin',
                                  minutes: 60,
                                ),
                                child: const Text('Block 1h'),
                              ),
                              const SizedBox(width: 8),
                              OutlinedButton(
                                style: OutlinedButton.styleFrom(foregroundColor: Colors.red.shade800),
                                onPressed: () => _blockIp(
                                  ip,
                                  flags.isNotEmpty ? flags.join('; ') : 'Permanent block by Mobile Admin',
                                  minutes: null,
                                ),
                                child: const Text('Permanent'),
                              ),
                            ],
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              }),

            if (blocked.isNotEmpty) ...[
              const SizedBox(height: 16),
              Text(
                'Active Blocked IP Denylist (${blocked.length})',
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
              ),
              const SizedBox(height: 8),
              ...blocked.map((b) {
                final ip = b['ip']?.toString() ?? '';
                return ListTile(
                  tileColor: Colors.red.withValues(alpha: 0.05),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  leading: const Icon(Icons.block_rounded, color: Colors.red),
                  title: Text(ip, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                  subtitle: Text(
                    '${b['reason'] ?? ''} • ${b['permanent'] == true ? 'Permanent' : '${b['remaining_minutes'] ?? 0}m left'}',
                    style: const TextStyle(fontSize: 11),
                  ),
                  trailing: TextButton(
                    onPressed: () => _unblockIp(ip),
                    child: const Text('Unblock'),
                  ),
                );
              }),
            ],
          ],
        ),
      ),
    );
  }

  Widget _kpiCard(String label, String value, Color color) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: Theme.of(context).cardTheme.color,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.lightBorder),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted)),
            const SizedBox(height: 4),
            Text(value, style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: color)),
          ],
        ),
      ),
    );
  }
}
