import 'dart:async';
import 'dart:math';

import 'package:flutter/foundation.dart';

/// Independent, self-healing random-interval scheduler for consultation
/// compliance screenshots.
///
/// Rules:
/// - First capture fires shortly after joining (`10s..20s`) so the Supabase
///   Storage folder is auto-created promptly once video is live.
/// - Every subsequent capture fires at an **irregular** random interval
///   strictly between `45s` (min) and `120s` (max = 2 min). Consecutive
///   intervals are jittered away from each other so captures never feel fixed
///   or periodic (e.g. `53s`, `1m27s`, `48s`, `1m49s`, `1m11s`, `1m56s`).
/// - Completely decoupled from UI rebuilds, WebRTC state listeners, and
///   transient capture failures: a failed/slow attempt never kills or stalls
///   the schedule.
class CallScreenshotScheduler {
  final int firstDelayMinSeconds;
  final int firstDelayMaxSeconds;
  final int intervalMinSeconds;
  final int intervalMaxSeconds;
  final int retryDelaySeconds;
  final int maxConsecutiveRetries;
  final Duration inFlightTimeout;
  final Future<bool> Function() onCapture;
  final Random _random;
  final void Function(int capturedCount, Duration? nextDelay)? onStatusChanged;

  Timer? _timer;
  bool _running = false;
  bool _disposed = false;
  bool _inFlight = false;
  DateTime? _inFlightStartedAt;
  int _lastIntervalSeconds = -1;
  int _consecutiveRetries = 0;
  int _capturedCount = 0;
  DateTime? _nextDueAt;

  CallScreenshotScheduler({
    required this.onCapture,
    this.firstDelayMinSeconds = 10,
    this.firstDelayMaxSeconds = 20,
    this.intervalMinSeconds = 45,
    this.intervalMaxSeconds = 120,
    this.retryDelaySeconds = 8,
    this.maxConsecutiveRetries = 4,
    this.inFlightTimeout = const Duration(seconds: 22),
    this.onStatusChanged,
    Random? random,
  }) : _random = random ?? Random();

  bool get isRunning => _running && !_disposed;
  int get capturedCount => _capturedCount;
  DateTime? get nextDueAt => _nextDueAt;

  /// Picks an irregular random interval strictly within [min, max], avoiding
  /// landing within 10s of the previous interval when possible.
  int pickNextIntervalSeconds({bool isFirst = false}) {
    if (isFirst) {
      final span = (firstDelayMaxSeconds - firstDelayMinSeconds).clamp(0, 600);
      return firstDelayMinSeconds + (span == 0 ? 0 : _random.nextInt(span + 1));
    }

    final span = (intervalMaxSeconds - intervalMinSeconds).clamp(0, 600);
    if (span == 0) return intervalMinSeconds;

    int candidate = intervalMinSeconds + _random.nextInt(span + 1);
    if (_lastIntervalSeconds > 0 && span >= 20) {
      for (int attempt = 0; attempt < 5; attempt++) {
        if ((candidate - _lastIntervalSeconds).abs() >= 10) break;
        candidate = intervalMinSeconds + _random.nextInt(span + 1);
      }
    }
    _lastIntervalSeconds = candidate;
    return candidate;
  }

  /// Starts the independent random capture loop. Calling [start] while already
  /// running is a safe no-op unless [resetDelay] is provided.
  void start({Duration? initialDelay}) {
    if (_disposed) return;
    if (_running) {
      if (initialDelay != null && _capturedCount == 0 && !_inFlight) {
        _scheduleAfter(initialDelay);
      }
      return;
    }
    _running = true;
    _consecutiveRetries = 0;
    final delay = initialDelay ??
        Duration(seconds: pickNextIntervalSeconds(isFirst: true));
    _scheduleAfter(delay);
  }

  /// Pulls the first capture forward (e.g. right when WebRTC connects) if no
  /// screenshot has uploaded yet.
  void triggerSoonIfNoCaptureYet({Duration delay = const Duration(seconds: 3)}) {
    if (!_running || _disposed || _capturedCount > 0 || _inFlight) return;
    final due = _nextDueAt;
    if (due == null || due.difference(DateTime.now()) > delay) {
      _scheduleAfter(delay);
    }
  }

  void stop() {
    _running = false;
    _timer?.cancel();
    _timer = null;
    _nextDueAt = null;
    onStatusChanged?.call(_capturedCount, null);
  }

  void dispose() {
    _disposed = true;
    stop();
  }

  void _scheduleAfter(Duration delay) {
    _timer?.cancel();
    if (!_running || _disposed) return;
    _nextDueAt = DateTime.now().add(delay);
    onStatusChanged?.call(_capturedCount, delay);
    debugPrint(
      '[CallSnapshotScheduler] Next capture in ${delay.inSeconds}s '
      '(captured=$_capturedCount)',
    );
    _timer = Timer(delay, _executeTick);
  }

  Future<void> _executeTick() async {
    if (!_running || _disposed) return;

    // Auto-clear a stale in-flight lock so a hung native/network call can
    // never freeze the scheduler permanently.
    if (_inFlight && _inFlightStartedAt != null) {
      if (DateTime.now().difference(_inFlightStartedAt!) >= inFlightTimeout) {
        debugPrint('[CallSnapshotScheduler] Clearing stale in-flight lock.');
        _inFlight = false;
        _inFlightStartedAt = null;
      } else {
        _scheduleAfter(Duration(seconds: retryDelaySeconds));
        return;
      }
    }

    _inFlight = true;
    _inFlightStartedAt = DateTime.now();

    // Always arm a safety timer so even if onCapture hangs indefinitely
    // beyond inFlightTimeout, the scheduler resumes on its own.
    final watchdog = Timer(inFlightTimeout, () {
      if (!_running || _disposed || !_inFlight) return;
      debugPrint('[CallSnapshotScheduler] Attempt watchdog fired; rescheduling.');
      _inFlight = false;
      _inFlightStartedAt = null;
      _scheduleNext(success: false);
    });

    bool success = false;
    try {
      success = await onCapture();
    } catch (e) {
      debugPrint('[CallSnapshotScheduler] Capture callback error: $e');
      success = false;
    } finally {
      watchdog.cancel();
      if (_inFlight) {
        _inFlight = false;
        _inFlightStartedAt = null;
        if (_running && !_disposed) {
          _scheduleNext(success: success);
        }
      }
    }
  }

  void _scheduleNext({required bool success}) {
    if (success) {
      _capturedCount++;
      _consecutiveRetries = 0;
      final secs = pickNextIntervalSeconds(isFirst: false);
      _scheduleAfter(Duration(seconds: secs));
      return;
    }

    if (_consecutiveRetries < maxConsecutiveRetries) {
      _consecutiveRetries++;
      _scheduleAfter(Duration(seconds: retryDelaySeconds));
    } else {
      _consecutiveRetries = 0;
      final secs = pickNextIntervalSeconds(isFirst: false);
      _scheduleAfter(Duration(seconds: secs));
    }
  }
}
