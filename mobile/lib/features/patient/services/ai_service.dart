import 'dart:convert';
import 'dart:io';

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
          json['recommended_specialty'] as String? ?? 'Family Medicine & Primary Care',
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

class AiService {
  /// Default base URL:
  /// - Android Emulator: 10.0.2.2 connects to host loopback 127.0.0.1
  /// - iOS Simulator / Desktop / Web: localhost
  static String? customBaseUrl;

  static String get defaultBaseUrl {
    if (customBaseUrl != null && customBaseUrl!.isNotEmpty) {
      return customBaseUrl!;
    }
    try {
      if (Platform.isAndroid) {
        return 'http://10.0.2.2:8000';
      }
    } catch (_) {
      // Platform not supported (e.g. web fallback)
    }
    return 'http://localhost:8000';
  }

  final String baseUrl;

  AiService({String? baseUrl}) : baseUrl = baseUrl ?? defaultBaseUrl;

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
}
