import 'dart:convert';
import 'dart:io';

import '../../../core/supabase/supabase_config.dart';
import '../../../core/voice/voice_command_models.dart';

class CuraAiResponse {
  final String sessionId;
  final String status;
  final String reply;
  final String? followupQuestion;
  final int followupCount;
  final int maxFollowups;
  final String? disease;
  final String recommendedSpecialty;
  final String? recommendedSpecialist;
  final String? confidence;
  final String? citation;
  final bool isEmergency;
  final String? specialistReason;
  final String? knowledgeSource;
  final List<String> presentSymptoms;
  final List<String> ruledOutSymptoms;

  CuraAiResponse({
    required this.sessionId,
    required this.status,
    required this.reply,
    this.followupQuestion,
    this.followupCount = 0,
    this.maxFollowups = 4,
    this.disease,
    required this.recommendedSpecialty,
    this.recommendedSpecialist,
    this.confidence,
    this.citation,
    this.isEmergency = false,
    this.specialistReason,
    this.knowledgeSource,
    this.presentSymptoms = const [],
    this.ruledOutSymptoms = const [],
  });

  static List<String> _parseStringList(dynamic raw) {
    if (raw is! List) return const [];
    final seen = <String>{};
    final result = <String>[];
    for (final item in raw) {
      final text = item?.toString().trim() ?? '';
      if (text.isNotEmpty && seen.add(text.toLowerCase())) {
        result.add(text);
      }
    }
    return result;
  }

  factory CuraAiResponse.fromJson(Map<String, dynamic> json) {
    return CuraAiResponse(
      sessionId: json['session_id'] as String? ?? '',
      status: json['status'] as String? ?? 'UNKNOWN',
      reply: json['reply'] as String? ?? '',
      followupQuestion: json['followup_question'] as String?,
      followupCount: json['followup_count'] as int? ?? 0,
      maxFollowups: json['max_followups'] as int? ?? 4,
      disease: json['disease'] as String?,
      recommendedSpecialty:
          json['recommended_specialty'] as String? ?? 'General Medicine',
      recommendedSpecialist: json['recommended_specialist'] as String?,
      confidence: json['confidence'] as String?,
      citation: json['citation'] as String?,
      isEmergency: json['is_emergency'] as bool? ?? false,
      specialistReason: json['specialist_reason'] as String?,
      knowledgeSource: json['knowledge_source'] as String?,
      presentSymptoms: _parseStringList(json['present_symptoms']),
      ruledOutSymptoms: _parseStringList(json['ruled_out_symptoms']),
    );
  }
}

class DraftSoapResult {
  final String soapNotes;
  final String suggestedDiagnosis;
  final String patientAdvice;
  final String patientAdviceBn;

  const DraftSoapResult({
    required this.soapNotes,
    required this.suggestedDiagnosis,
    required this.patientAdvice,
    required this.patientAdviceBn,
  });

  factory DraftSoapResult.fromJson(Map<String, dynamic> json) {
    return DraftSoapResult(
      soapNotes: json['soap_notes']?.toString() ?? '',
      suggestedDiagnosis: json['suggested_diagnosis']?.toString() ?? '',
      patientAdvice: json['patient_advice']?.toString() ?? '',
      patientAdviceBn: json['patient_advice_bn']?.toString() ?? '',
    );
  }
}

class InterpretRecordResult {
  final String summary;
  final String summaryBn;
  final List<String> findings;
  final List<String> findingsBn;

  const InterpretRecordResult({
    required this.summary,
    required this.summaryBn,
    required this.findings,
    required this.findingsBn,
  });

  factory InterpretRecordResult.fromJson(Map<String, dynamic> json) {
    return InterpretRecordResult(
      summary: json['summary']?.toString() ?? '',
      summaryBn: json['summary_bn']?.toString() ?? '',
      findings: CuraAiResponse._parseStringList(json['findings']),
      findingsBn: CuraAiResponse._parseStringList(json['findings_bn']),
    );
  }
}

class AiService {
  /// Default base URL synced with [SupabaseConfig.apiBaseUrl] (https://meetdoc.websy.bd/api).
  static String? customBaseUrl;

  static String get defaultBaseUrl {
    if (customBaseUrl != null && customBaseUrl!.isNotEmpty) {
      return customBaseUrl!.replaceAll(RegExp(r'/+$'), '');
    }
    final configured = SupabaseConfig.apiBaseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    if (configured.isNotEmpty) {
      return configured;
    }
    return 'https://meetdoc.websy.bd/api';
  }

  final String baseUrl;

  AiService({String? baseUrl})
      : baseUrl = (baseUrl ?? defaultBaseUrl).replaceAll(RegExp(r'/+$'), '');

  /// Sends a patient query or follow-up response to Cura AI RAG backend
  Future<CuraAiResponse> askQuestion({
    required String message,
    String? sessionId,
    bool isFirstMessage = false,
    Duration timeout = const Duration(seconds: 30),
  }) async {
    final client = HttpClient();
    client.connectionTimeout = timeout;

    try {
      final uri = Uri.parse('$baseUrl/ask');
      final request = await client.postUrl(uri).timeout(timeout);
      request.headers.contentType = ContentType.json;
      request.headers.set('X-Client-Platform', 'mobile');

      final body = jsonEncode({
        'session_id': sessionId,
        'message': message,
        'is_first_message': isFirstMessage,
      });

      request.write(body);
      final response = await request.close().timeout(timeout);

      final responseBody = await response.transform(utf8.decoder).join();

      if (response.statusCode >= 200 && response.statusCode < 300) {
        final data = jsonDecode(responseBody) as Map<String, dynamic>;
        return CuraAiResponse.fromJson(data);
      } else {
        throw HttpException(
          'Backend returned status code ${response.statusCode}: $responseBody',
          uri: uri,
        );
      }
    } finally {
      client.close();
    }
  }

  /// Resets an active session on the backend
  Future<bool> resetSession(String sessionId) async {
    final client = HttpClient();
    try {
      final uri = Uri.parse('$baseUrl/reset-session');
      final request = await client.postUrl(uri);
      request.headers.contentType = ContentType.json;
      request.write(jsonEncode({'session_id': sessionId}));
      final response = await request.close();
      return response.statusCode == 200;
    } catch (_) {
      return false;
    } finally {
      client.close();
    }
  }

  /// Verifies connectivity to the FastAPI backend
  Future<bool> checkHealth() async {
    final client = HttpClient();
    try {
      final uri = Uri.parse('$baseUrl/health');
      final request = await client.getUrl(uri).timeout(const Duration(seconds: 5));
      final response = await request.close();
      return response.statusCode == 200;
    } catch (_) {
      return false;
    } finally {
      client.close();
    }
  }

  /// Sends a base64 audio clip to FastAPI POST /transcribe (Groq Whisper)
  Future<String> transcribeAudio({
    required String audioBase64,
    String mimeType = 'audio/m4a',
    String language = 'en',
    String mode = 'command',
    Duration timeout = const Duration(seconds: 25),
  }) async {
    final client = HttpClient();
    client.connectionTimeout = timeout;
    try {
      final uri = Uri.parse('$baseUrl/transcribe');
      final request = await client.postUrl(uri).timeout(timeout);
      request.headers.contentType = ContentType.json;
      request.write(jsonEncode({
        'audio_base64': audioBase64,
        'mime_type': mimeType,
        'language': language,
        'mode': mode,
      }));
      final response = await request.close().timeout(timeout);
      final responseBody = await response.transform(utf8.decoder).join();
      if (response.statusCode >= 200 && response.statusCode < 300) {
        final data = jsonDecode(responseBody) as Map<String, dynamic>;
        return (data['transcript'] ?? '').toString().trim();
      }
      throw HttpException('Transcribe failed (${response.statusCode}): $responseBody', uri: uri);
    } finally {
      client.close();
    }
  }

  /// Sends a free-form spoken transcript to FastAPI POST /voice-command for role-aware AI intent routing
  Future<VoiceCommandResult> parseVoiceCommand({
    required String transcript,
    required String role,
    required String language,
    String? currentRoute,
    Duration timeout = const Duration(seconds: 15),
  }) async {
    final client = HttpClient();
    client.connectionTimeout = timeout;
    try {
      final uri = Uri.parse('$baseUrl/voice-command');
      final request = await client.postUrl(uri).timeout(timeout);
      request.headers.contentType = ContentType.json;
      request.headers.set('X-Client-Platform', 'mobile');
      request.write(jsonEncode({
        'transcript': transcript,
        'role': role,
        'language': language,
        'current_route': currentRoute,
      }));
      final response = await request.close().timeout(timeout);
      final responseBody = await response.transform(utf8.decoder).join();
      if (response.statusCode >= 200 && response.statusCode < 300) {
        final data = jsonDecode(responseBody) as Map<String, dynamic>;
        return VoiceCommandResult.fromJson(data);
      }
      throw HttpException('Voice command failed (${response.statusCode}): $responseBody', uri: uri);
    } finally {
      client.close();
    }
  }

  /// Admin Security Monitor: fetch live IP telemetry, risk alerts, and blocked IP list
  Future<Map<String, dynamic>> fetchSecurityOverview({
    String adminName = 'Mobile Admin',
    Duration timeout = const Duration(seconds: 10),
  }) async {
    final client = HttpClient();
    client.connectionTimeout = timeout;
    try {
      final uri = Uri.parse('$baseUrl/security/overview');
      final request = await client.getUrl(uri).timeout(timeout);
      request.headers.set('X-Client-Platform', 'mobile');
      request.headers.set('X-MeetDoc-Role', 'admin');
      request.headers.set('X-MeetDoc-User', adminName);
      final response = await request.close().timeout(timeout);
      final body = await response.transform(utf8.decoder).join();
      if (response.statusCode >= 200 && response.statusCode < 300) {
        return jsonDecode(body) as Map<String, dynamic>;
      }
      throw HttpException('Security overview failed (${response.statusCode}): $body', uri: uri);
    } finally {
      client.close();
    }
  }

  /// Admin Security Monitor: immediately block an IP address (timed or permanent)
  Future<void> blockIpAddress({
    required String ip,
    required String reason,
    int? durationMinutes = 60,
    String adminName = 'Mobile Admin',
  }) async {
    final client = HttpClient();
    try {
      final uri = Uri.parse('$baseUrl/security/block');
      final request = await client.postUrl(uri).timeout(const Duration(seconds: 10));
      request.headers.contentType = ContentType.json;
      request.headers.set('X-Client-Platform', 'mobile');
      request.headers.set('X-MeetDoc-Role', 'admin');
      request.headers.set('X-MeetDoc-User', adminName);
      request.write(jsonEncode({
        'ip': ip,
        'reason': reason,
        'duration_minutes': durationMinutes,
      }));
      final response = await request.close().timeout(const Duration(seconds: 10));
      final body = await response.transform(utf8.decoder).join();
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw HttpException('Block IP failed (${response.statusCode}): $body', uri: uri);
      }
    } finally {
      client.close();
    }
  }

  /// Admin Security Monitor: unblock an IP address
  Future<void> unblockIpAddress({
    required String ip,
    String adminName = 'Mobile Admin',
  }) async {
    final client = HttpClient();
    try {
      final uri = Uri.parse('$baseUrl/security/unblock');
      final request = await client.postUrl(uri).timeout(const Duration(seconds: 10));
      request.headers.contentType = ContentType.json;
      request.headers.set('X-Client-Platform', 'mobile');
      request.headers.set('X-MeetDoc-Role', 'admin');
      request.headers.set('X-MeetDoc-User', adminName);
      request.write(jsonEncode({'ip': ip}));
      final response = await request.close().timeout(const Duration(seconds: 10));
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw HttpException('Unblock IP failed (${response.statusCode})', uri: uri);
      }
    } finally {
      client.close();
    }
  }

  /// Admin Security Monitor: simulate a suspicious IP for demo & testing
  Future<void> simulateSecurityThreat({
    String ip = '185.220.101.42',
    String platform = 'mobile',
    String adminName = 'Mobile Admin',
  }) async {
    final client = HttpClient();
    try {
      final uri = Uri.parse('$baseUrl/security/simulate-threat');
      final request = await client.postUrl(uri).timeout(const Duration(seconds: 10));
      request.headers.contentType = ContentType.json;
      request.headers.set('X-Client-Platform', 'mobile');
      request.headers.set('X-MeetDoc-Role', 'admin');
      request.headers.set('X-MeetDoc-User', adminName);
      request.write(jsonEncode({'ip': ip, 'platform': platform}));
      final response = await request.close().timeout(const Duration(seconds: 10));
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw HttpException('Simulate threat failed (${response.statusCode})', uri: uri);
      }
    } finally {
      client.close();
    }
  }

  /// Doctor AI Copilot: draft structured SOAP clinical notes from consultation context
  Future<DraftSoapResult> draftSoapNotes({
    required String patientName,
    String chiefComplaint = '',
    String currentNotes = '',
    List<String> sharedRecords = const [],
    String language = 'en',
    Duration timeout = const Duration(seconds: 30),
  }) async {
    final client = HttpClient();
    client.connectionTimeout = timeout;
    try {
      final uri = Uri.parse('$baseUrl/draft-soap');
      final request = await client.postUrl(uri).timeout(timeout);
      request.headers.contentType = ContentType.json;
      request.headers.set('X-Client-Platform', 'mobile');
      request.write(jsonEncode({
        'patient_name': patientName,
        'chief_complaint': chiefComplaint,
        'chat_transcript': const [],
        'current_notes': currentNotes,
        'shared_records': sharedRecords,
        'language': language,
      }));
      final response = await request.close().timeout(timeout);
      final body = await response.transform(utf8.decoder).join();
      if (response.statusCode >= 200 && response.statusCode < 300) {
        return DraftSoapResult.fromJson(jsonDecode(body) as Map<String, dynamic>);
      }
      throw HttpException('SOAP draft failed (${response.statusCode}): $body', uri: uri);
    } finally {
      client.close();
    }
  }

  /// Patient Record AI Analyzer: summarize a lab report or medical document
  Future<InterpretRecordResult> interpretRecord({
    required String title,
    String recordType = 'Lab Report',
    String? fileName,
    String? textExcerpt,
    Duration timeout = const Duration(seconds: 30),
  }) async {
    final client = HttpClient();
    client.connectionTimeout = timeout;
    try {
      final uri = Uri.parse('$baseUrl/interpret-record');
      final request = await client.postUrl(uri).timeout(timeout);
      request.headers.contentType = ContentType.json;
      request.headers.set('X-Client-Platform', 'mobile');
      request.write(jsonEncode({
        'title': title,
        'record_type': recordType,
        'file_name': fileName,
        'text_excerpt': textExcerpt ?? '$recordType: $title',
      }));
      final response = await request.close().timeout(timeout);
      final body = await response.transform(utf8.decoder).join();
      if (response.statusCode >= 200 && response.statusCode < 300) {
        return InterpretRecordResult.fromJson(jsonDecode(body) as Map<String, dynamic>);
      }
      throw HttpException('Interpret record failed (${response.statusCode}): $body', uri: uri);
    } finally {
      client.close();
    }
  }

  /// Best-effort client heartbeat so mobile sessions register in Admin Live IP Monitor
  /// and detect when the admin has blocked this client's IP.
  Future<SecurityHeartbeatResult?> sendSecurityHeartbeat({
    required String role,
    String? userLabel,
    String route = '/mobile',
  }) async {
    final client = HttpClient();
    client.connectionTimeout = const Duration(seconds: 5);
    try {
      final uri = Uri.parse('$baseUrl/security/heartbeat');
      final request = await client.postUrl(uri).timeout(const Duration(seconds: 5));
      request.headers.contentType = ContentType.json;
      request.headers.set('X-Client-Platform', 'mobile');
      request.write(jsonEncode({
        'platform': 'mobile',
        'role': role == 'doctor' || role == 'admin' || role == 'patient' ? role : 'public',
        'user_label': userLabel,
        'route': route,
      }));
      final response = await request.close().timeout(const Duration(seconds: 5));
      final bodyText = await response.transform(utf8.decoder).join();
      if (response.statusCode == 403) {
        Map<String, dynamic> decoded = {};
        try {
          final parsed = jsonDecode(bodyText);
          if (parsed is Map<String, dynamic>) decoded = parsed;
        } catch (_) {}
        return SecurityHeartbeatResult(
          blocked: true,
          ip: decoded['ip']?.toString(),
          reason: decoded['reason']?.toString() ??
              decoded['detail']?.toString() ??
              'Blocked by MeetDoc Security Admin',
          expiresAt: decoded['expires_at']?.toString(),
          detail: decoded['detail']?.toString(),
        );
      }
      if (response.statusCode >= 200 && response.statusCode < 300) {
        return const SecurityHeartbeatResult(blocked: false);
      }
      return null;
    } catch (_) {
      // Heartbeat telemetry must never falsely block when offline
      return null;
    } finally {
      client.close();
    }
  }
}

class SecurityHeartbeatResult {
  final bool blocked;
  final String? ip;
  final String? reason;
  final String? expiresAt;
  final String? detail;

  const SecurityHeartbeatResult({
    required this.blocked,
    this.ip,
    this.reason,
    this.expiresAt,
    this.detail,
  });
}
