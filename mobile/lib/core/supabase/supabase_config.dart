import 'package:flutter/foundation.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

/// Central Supabase configuration for MeetDoc Mobile.
///
/// Supply live credentials at build/run time via `--dart-define`:
/// ```sh
/// flutter run \
///   --dart-define=SUPABASE_URL=https://<project-ref>.supabase.co \
///   --dart-define=SUPABASE_ANON_KEY=<anon-key>
/// ```
class SupabaseConfig {
  static const String url = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: 'https://mubtuzslqoujoelzpxbg.supabase.co',
  );

  static const String anonKey = String.fromEnvironment(
    'SUPABASE_ANON_KEY',
    defaultValue: 'sb_publishable_V_UcXtfwW59AfVWvjT_6-A_xMVMvWko',
  );

  static const String paymentGatewayUrl = String.fromEnvironment(
    'PAYMENT_GATEWAY_URL',
    defaultValue: 'https://meetdoc.websy.bd/api/bkash',
  );

  static const String jitsiServerUrl = String.fromEnvironment(
    'JITSI_SERVER_URL',
    defaultValue: 'https://meet.ffmuc.net',
  );

  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://meetdoc.websy.bd/api',
  );

  static const String oauthRedirectUri =
      'com.meetdoc.meetdocmobile://login-callback';

  static const String paymentCallbackUri =
      'com.meetdoc.meetdocmobile://payment-callback';

  static bool get isConfigured {
    return url.isNotEmpty &&
        anonKey.isNotEmpty &&
        !url.contains('placeholder') &&
        !url.contains('your-project') &&
        !anonKey.contains('placeholder') &&
        !anonKey.contains('your-anon');
  }

  static bool get isPaymentGatewayConfigured {
    return paymentGatewayUrl.isNotEmpty &&
        !paymentGatewayUrl.contains('placeholder');
  }

  /// Consistent Asia/Dhaka (UTC+6) wall-clock represented as a UTC-tagged DateTime.
  static DateTime toClinicWallClock(DateTime instant) {
    return instant.toUtc().add(const Duration(hours: 6));
  }

  /// Current Asia/Dhaka (UTC+6) wall-clock represented as a UTC-tagged DateTime.
  static DateTime clinicNow() {
    return toClinicWallClock(DateTime.now());
  }

  static String clinicDateIso([int offsetDays = 0]) {
    final dt = clinicNow().add(Duration(days: offsetDays));
    return '${dt.year.toString().padLeft(4, '0')}-'
        '${dt.month.toString().padLeft(2, '0')}-'
        '${dt.day.toString().padLeft(2, '0')}';
  }

  static bool _initialized = false;
  static bool get isInitialized => _initialized;

  static Future<void> initialize() async {
    if (_initialized || !isConfigured) return;
    try {
      await Supabase.initialize(
        url: url,
        publishableKey: anonKey,
        authOptions: const FlutterAuthClientOptions(
          authFlowType: AuthFlowType.pkce,
        ),
        realtimeClientOptions: const RealtimeClientOptions(eventsPerSecond: 10),
      );
      _initialized = true;
      debugPrint('[Supabase Mobile] Initialized. Configured: $isConfigured');
    } catch (e) {
      debugPrint('[Supabase Mobile] Initialization notice: $e');
    }
  }

  static SupabaseClient get client => Supabase.instance.client;
}
