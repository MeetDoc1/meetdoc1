import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:url_launcher/url_launcher.dart';

import '../supabase/supabase_config.dart';

class BkashCheckoutResult {
  final bool launched;
  final bool gatewayConfigured;
  final String? paymentId;
  final String? bkashUrl;
  final String? error;

  const BkashCheckoutResult({
    required this.launched,
    required this.gatewayConfigured,
    this.paymentId,
    this.bkashUrl,
    this.error,
  });
}

class BkashPaymentService {
  static String get _baseUrl =>
      SupabaseConfig.paymentGatewayUrl.replaceAll(RegExp(r'/+$'), '');

  static String get _callbackOrigin {
    final uri = Uri.tryParse(_baseUrl);
    if (uri != null && uri.hasScheme && uri.host.isNotEmpty) {
      return '${uri.scheme}://${uri.authority}';
    }
    return 'https://meetdoc-live.vercel.app';
  }

  static Future<BkashCheckoutResult> startCheckout({
    required String appointmentId,
    String? customId,
    required int amount,
    String? payerReference,
    String paymentPurpose = 'ALL',
  }) async {
    if (!SupabaseConfig.isPaymentGatewayConfigured) {
      return const BkashCheckoutResult(
        launched: false,
        gatewayConfigured: false,
      );
    }

    try {
      final response = await http.post(
        Uri.parse('$_baseUrl/create'),
        headers: const {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: jsonEncode({
          'appointmentId': appointmentId,
          if (customId != null && customId.isNotEmpty) 'customId': customId,
          'amount': amount,
          if (payerReference != null && payerReference.isNotEmpty)
            'payerReference': payerReference,
          'callbackOrigin': _callbackOrigin,
          'paymentPurpose': paymentPurpose,
          'source': 'mobile',
        }),
      );

      final Map<String, dynamic> body = response.body.isNotEmpty
          ? (jsonDecode(response.body) as Map<String, dynamic>)
          : <String, dynamic>{};

      if (response.statusCode == 503) {
        return BkashCheckoutResult(
          launched: false,
          gatewayConfigured: false,
          error: body['error']?.toString(),
        );
      }

      if (response.statusCode < 200 || response.statusCode >= 300) {
        return BkashCheckoutResult(
          launched: false,
          gatewayConfigured: true,
          error:
              body['error']?.toString() ??
              'bKash checkout creation failed (HTTP ${response.statusCode}).',
        );
      }

      final bkashUrl = body['bkashURL']?.toString() ?? '';
      final paymentId = body['paymentID']?.toString();
      if (bkashUrl.isEmpty) {
        return const BkashCheckoutResult(
          launched: false,
          gatewayConfigured: true,
          error: 'bKash checkout URL was missing from server response.',
        );
      }

      final launched = await launchUrl(
        Uri.parse(bkashUrl),
        mode: LaunchMode.externalApplication,
      );

      if (!launched) {
        return BkashCheckoutResult(
          launched: false,
          gatewayConfigured: true,
          paymentId: paymentId,
          bkashUrl: bkashUrl,
          error: 'Could not open bKash checkout in the browser.',
        );
      }

      return BkashCheckoutResult(
        launched: true,
        gatewayConfigured: true,
        paymentId: paymentId,
        bkashUrl: bkashUrl,
      );
    } catch (e) {
      return BkashCheckoutResult(
        launched: false,
        gatewayConfigured: true,
        error: e.toString(),
      );
    }
  }
}
