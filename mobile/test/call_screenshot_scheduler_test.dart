import 'dart:async';
import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/core/rtc/call_screenshot_scheduler.dart';

void main() {
  group('CallScreenshotScheduler', () {
    test('picks first delay in 10..20s and irregular subsequent delays in 45..120s', () {
      final scheduler = CallScreenshotScheduler(
        onCapture: () async => true,
        random: Random(42),
      );

      final first = scheduler.pickNextIntervalSeconds(isFirst: true);
      expect(first, inInclusiveRange(10, 20));

      final intervals = <int>[];
      for (var i = 0; i < 20; i++) {
        intervals.add(scheduler.pickNextIntervalSeconds(isFirst: false));
      }

      for (final secs in intervals) {
        expect(secs, inInclusiveRange(45, 120));
      }
      // Verify intervals are truly irregular (multiple distinct values).
      expect(intervals.toSet().length, greaterThanOrEqualTo(10));
      for (var i = 1; i < intervals.length; i++) {
        expect((intervals[i] - intervals[i - 1]).abs(), greaterThanOrEqualTo(10));
      }
    });

    test('keeps firing after failures and recovers from stalled captures', () async {
      var calls = 0;
      final done = Completer<void>();
      final scheduler = CallScreenshotScheduler(
        firstDelayMinSeconds: 0,
        firstDelayMaxSeconds: 0,
        intervalMinSeconds: 0,
        intervalMaxSeconds: 0,
        retryDelaySeconds: 0,
        inFlightTimeout: const Duration(milliseconds: 80),
        onCapture: () async {
          calls++;
          if (calls == 1) return false; // transient failure
          if (calls == 2) throw Exception('boom'); // thrown error
          if (calls == 3) {
            await Future<void>.delayed(const Duration(milliseconds: 250)); // stall
            return true;
          }
          if (!done.isCompleted) done.complete();
          return true;
        },
      );

      scheduler.start(initialDelay: Duration.zero);
      await done.future.timeout(const Duration(seconds: 3));
      scheduler.dispose();

      expect(calls, greaterThanOrEqualTo(4));
      expect(scheduler.isRunning, isFalse);
    });
  });
}
