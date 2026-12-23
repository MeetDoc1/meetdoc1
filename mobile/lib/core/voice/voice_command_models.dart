class VoiceCommandParams {
  final String? specialty;
  final String? query;
  final String? prompt;
  final String? language;
  final String? theme;

  const VoiceCommandParams({
    this.specialty,
    this.query,
    this.prompt,
    this.language,
    this.theme,
  });

  factory VoiceCommandParams.fromJson(Map<String, dynamic>? json) {
    if (json == null) return const VoiceCommandParams();
    return VoiceCommandParams(
      specialty: json['specialty']?.toString(),
      query: json['query']?.toString(),
      prompt: json['prompt']?.toString(),
      language: json['language']?.toString(),
      theme: json['theme']?.toString(),
    );
  }
}

class VoiceCommandResult {
  final String action;
  final String? target;
  final VoiceCommandParams params;
  final String confidence;
  final String replyEn;
  final String replyBn;
  final bool requiresConfirmation;
  final String source;

  const VoiceCommandResult({
    required this.action,
    this.target,
    this.params = const VoiceCommandParams(),
    this.confidence = 'high',
    required this.replyEn,
    required this.replyBn,
    this.requiresConfirmation = false,
    this.source = 'local',
  });

  String replyFor(String language) => language == 'bn' ? replyBn : replyEn;

  factory VoiceCommandResult.fromJson(Map<String, dynamic> json) {
    final rawParams = json['params'] is Map<String, dynamic>
        ? json['params'] as Map<String, dynamic>
        : null;
    return VoiceCommandResult(
      action: json['action']?.toString() ?? 'unknown',
      target: json['target']?.toString(),
      params: VoiceCommandParams.fromJson(rawParams),
      confidence: json['confidence']?.toString() ?? 'medium',
      replyEn: json['reply_en']?.toString() ?? 'Command processed.',
      replyBn: json['reply_bn']?.toString() ?? 'কমান্ড সম্পন্ন হয়েছে।',
      requiresConfirmation: json['requires_confirmation'] == true,
      source: json['source']?.toString() ?? 'ai',
    );
  }
}
