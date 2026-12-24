import 'package:flutter/material.dart';
import '../../../models/models.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/voice/voice_controller.dart';
import '../services/ai_service.dart';

class ChatMessageItem {
  final String id;
  final bool isAi;
  final String text;
  final String time;
  final bool isEmergency;
  final String? disease;
  final String? recommendedSpecialist;
  final String? recommendedSpecialty;
  final List<Doctor> matchingDoctors;
  final List<Doctor> alternativeDoctors;
  final String? confidence;
  final String? citation;
  final String? status;
  final String? specialistReason;
  final String? knowledgeSource;

  ChatMessageItem({
    required this.id,
    required this.isAi,
    required this.text,
    required this.time,
    this.isEmergency = false,
    this.disease,
    this.recommendedSpecialist,
    this.recommendedSpecialty,
    this.matchingDoctors = const [],
    this.alternativeDoctors = const [],
    this.confidence,
    this.citation,
    this.status,
    this.specialistReason,
    this.knowledgeSource,
  });
}

class AiAssistantTab extends StatefulWidget {
  final AppState state;
  final void Function(int index, [String? specialty]) onTabChange;
  final AiService? aiService;
  final String? initialPrompt;
  final VoidCallback? onPromptConsumed;
  final VoiceController? voiceController;

  const AiAssistantTab({
    super.key,
    required this.state,
    required this.onTabChange,
    this.aiService,
    this.initialPrompt,
    this.onPromptConsumed,
    this.voiceController,
  });

  @override
  State<AiAssistantTab> createState() => _AiAssistantTabState();
}

class _AiAssistantTabState extends State<AiAssistantTab> {
  final _inputController = TextEditingController();
  final _scrollController = ScrollController();
  late final AiService _aiService;
  late final VoiceController _voiceController;
  late final bool _ownsVoiceController;
  bool _autoSpeak = false;
  String? _lastConsumedPrompt;

  late String _sessionId;
  final List<ChatMessageItem> _messages = [];
  final List<String> _extractedSymptoms = [];
  String? _recommendedSpecialty;
  String? _recommendedSpecialist;
  String? _emergencyWarning;
  bool _isTyping = false;
  bool _triageExpanded = false;
  bool _examplesExpanded = false;

  final List<Map<String, dynamic>> _suggestedPrompts = [
    {
      'chip': 'Chest pain after meals',
      'label': 'I have burning chest pain after meals and acid reflux',
      'symptoms': ['Chest Burning', 'Acid Reflux'],
    },
    {
      'chip': 'Crushing chest pressure',
      'label': 'Sudden crushing chest pressure, shortness of breath, sweating',
      'symptoms': ['Chest Pressure', 'Sweating', 'Dyspnea'],
    },
    {
      'chip': 'Throbbing headache',
      'label': 'Severe throbbing headache with light sensitivity and nausea',
      'symptoms': ['Throbbing Headache', 'Photophobia', 'Nausea'],
    },
    {
      'chip': 'Itchy skin rash',
      'label': 'Persistent itchy dry skin rash on arm with red patches',
      'symptoms': ['Skin Erythema', 'Pruritus', 'Dry Patches'],
    },
    {
      'chip': 'Child fever and cough',
      'label': 'Child with barking seal-like cough and high fever',
      'symptoms': ['Barking Cough', 'Pediatric Fever'],
    },
  ];

  @override
  void initState() {
    super.initState();
    _aiService = widget.aiService ?? AiService();
    _ownsVoiceController = widget.voiceController == null;
    _voiceController = widget.voiceController ?? VoiceController(aiService: _aiService);
    _sessionId = 'mobile-${DateTime.now().millisecondsSinceEpoch}';
    final lang = widget.state.language;
    _messages.add(
      ChatMessageItem(
        id: 'msg-init',
        isAi: true,
        text: lang == 'bn'
            ? 'আপনার শারীরিক লক্ষণ বা সমস্যা লিখুন। উপসর্গ অনুযায়ী উপযুক্ত বিশেষজ্ঞ চিকিৎসক খুঁজে দেব।'
            : 'Describe how you feel or tap a symptom below to find the right specialist.',
        time: 'Now',
      ),
    );
    _consumeInitialPromptIfNeeded();
  }

  @override
  void didUpdateWidget(covariant AiAssistantTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialPrompt != oldWidget.initialPrompt) {
      _consumeInitialPromptIfNeeded();
    }
  }

  void _consumeInitialPromptIfNeeded() {
    final prompt = widget.initialPrompt?.trim();
    if (prompt == null || prompt.isEmpty || prompt == _lastConsumedPrompt) return;
    _lastConsumedPrompt = prompt;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      widget.onPromptConsumed?.call();
      _inputController.text = prompt;
      _handleSend();
    });
  }

  @override
  void dispose() {
    _inputController.dispose();
    _scrollController.dispose();
    if (_ownsVoiceController) {
      _voiceController.dispose();
    }
    super.dispose();
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          _scrollController.position.maxScrollExtent,
          duration: const Duration(milliseconds: 300),
          curve: Curves.easeOut,
        );
      }
    });
  }

  void _resetSession() {
    _aiService.resetSession(_sessionId);
    setState(() {
      _sessionId = 'mobile-${DateTime.now().millisecondsSinceEpoch}';
      _messages.clear();
      _extractedSymptoms.clear();
      _recommendedSpecialty = null;
      _recommendedSpecialist = null;
      _emergencyWarning = null;
      _isTyping = false;
      _triageExpanded = false;
      _examplesExpanded = false;

      final lang = widget.state.language;
      _messages.add(
        ChatMessageItem(
          id: 'msg-${DateTime.now().millisecondsSinceEpoch}',
          isAi: true,
          text: lang == 'bn'
              ? 'নতুন সেশন শুরু হয়েছে। আপনার নতুন কোনো শারীরিক লক্ষণ থাকলে লিখুন।'
              : 'New clinical session started. Please describe your symptoms.',
          time: 'Just now',
        ),
      );
    });
  }

  Map<String, List<Doctor>> _findMatchingDoctors(
    List<Doctor> allDoctors,
    String? specialistTitle,
    String? specialtyDepartment,
  ) {
    if (specialistTitle == null && specialtyDepartment == null) {
      return {'matching': [], 'alternatives': []};
    }

    final sLower = (specialistTitle ?? '').toLowerCase().trim();
    final deptLower = (specialtyDepartment ?? '').toLowerCase().trim();

    const specialistMappings = {
      'cardiologist': ['cardiology'],
      'dermatologist': ['dermatology'],
      'urologist': ['urology', 'general medicine'],
      'neurologist': ['neurology'],
      'orthopedic specialist': ['orthopedics', 'general medicine'],
      'gynecologist': ['gynecology & obstetrics'],
      'obstetrician': ['gynecology & obstetrics'],
      'pediatrician': ['pediatrics'],
      'ophthalmologist': ['ophthalmology', 'general medicine'],
      'ent specialist': ['ent (otolaryngology)', 'general medicine'],
      'gastroenterologist': ['gastroenterology', 'general medicine'],
      'endocrinologist': ['endocrinology', 'general medicine'],
      'nephrologist': ['nephrology', 'general medicine'],
      'pulmonologist': ['pulmonology', 'general medicine'],
      'psychiatrist': ['psychiatry'],
      'clinical psychologist': ['psychiatry'],
      'educational psychologist': ['psychiatry'],
      'oncologist': ['oncology', 'general medicine'],
      'dentist': ['dentistry', 'general medicine'],
      'general physician': ['general medicine'],
      'internal medicine specialist': ['general medicine'],
      'internal medicine / general physician': ['general medicine'],
      'primary care physician': ['general medicine'],
      'infectious disease specialist': ['general medicine'],
      'urgent care physician': ['general medicine'],
      'emergency care physician': ['general medicine'],
      'general surgeon': ['general surgery', 'general medicine'],
      'emergency care surgeon': ['general surgery', 'general medicine'],
      'rheumatologist': ['rheumatology', 'general medicine'],
      'radiologist': ['radiology', 'general medicine'],
      'hematologist': ['general medicine'],
    };

    final mapped = specialistMappings[sLower] ?? [];

    final matching = allDoctors.where((doc) {
      if (doc.status == 'inactive') return false;
      final docSpecLower = doc.specialty.toLowerCase();

      if (sLower.isNotEmpty && docSpecLower.contains(sLower)) return true;
      if (mapped.any((m) => docSpecLower.contains(m))) return true;
      if (deptLower.isNotEmpty && docSpecLower == deptLower) return true;
      return false;
    }).toList();

    List<Doctor> alternatives = [];
    if (matching.isEmpty) {
      alternatives = allDoctors.where((doc) {
        if (doc.status == 'inactive') return false;
        final docSpecLower = doc.specialty.toLowerCase();
        return docSpecLower.contains('general medicine');
      }).toList();
    }

    return {'matching': matching, 'alternatives': alternatives};
  }

  Future<void> _sendToBackend(String text) async {
    final lang = widget.state.language;
    final isFirst = _messages.where((m) => !m.isAi).length <= 1;

    setState(() {
      _isTyping = true;
    });
    _scrollToBottom();

    try {
      final response = await _aiService.askQuestion(
        message: text,
        sessionId: _sessionId,
        isFirstMessage: isFirst,
      );

      if (!mounted) return;

      setState(() {
        _isTyping = false;
        final isLowConfFollowup = response.status == 'FOLLOWUP_REQUIRED' &&
            (response.confidence == null || response.confidence == 'LOW' || response.recommendedSpecialist == null) &&
            !response.isEmergency;

        // Bind Symptom Summary chips exclusively to backend present_symptoms
        _extractedSymptoms
          ..clear()
          ..addAll(response.presentSymptoms);

        // Never prematurely lock a specialist card during LOW-confidence follow-ups
        if (isLowConfFollowup) {
          _recommendedSpecialty = null;
          _recommendedSpecialist = null;
        } else {
          _recommendedSpecialty = response.recommendedSpecialty;
          _recommendedSpecialist = response.recommendedSpecialist;
        }

        if (response.isEmergency) {
          _emergencyWarning = lang == 'bn'
              ? 'জরুরি সতর্কবার্তা: আপনার উল্লেখিত লক্ষণসমূহ জরুরি চিকিৎসার নির্দেশক হতে পারে। অবিলম্বে ৯৯৯ নম্বরে কল করুন অথবা নিকটস্থ জরুরি বিভাগে যোগাযোগ করুন।'
              : 'CRITICAL WARNING: The reported symptoms may indicate an emergency. Please call 999 or visit the nearest emergency department immediately.';
        }

        final resolvedSpecialist = isLowConfFollowup ? null : response.recommendedSpecialist;
        final resolvedSpecialty = isLowConfFollowup ? null : response.recommendedSpecialty;
        final resolvedDisease = isLowConfFollowup ? null : response.disease;
        final resolvedReason = isLowConfFollowup ? null : response.specialistReason;

        String finalText = response.reply.isNotEmpty ? response.reply : 'Clinical review complete.';
        List<Doctor> matching = [];
        List<Doctor> alternatives = [];

        if ((response.status == 'FINAL' || response.status == 'FALLBACK') && !response.isEmergency) {
          final docResult = _findMatchingDoctors(
            widget.state.doctors,
            resolvedSpecialist,
            resolvedSpecialty,
          );
          matching = docResult['matching'] ?? [];
          alternatives = docResult['alternatives'] ?? [];

          final buffer = StringBuffer();
          if (resolvedDisease != null && resolvedDisease.isNotEmpty) {
            buffer.writeln('**Possible condition: $resolvedDisease**\n');
          }
          buffer.writeln('${response.reply}\n');

          if (resolvedSpecialist != null && resolvedSpecialist.isNotEmpty) {
            buffer.writeln('**Recommended specialist:** $resolvedSpecialist\n');
          }

          buffer.writeln('**MeetDoc doctors:**');
          if (matching.isNotEmpty) {
            for (final doc in matching) {
              final docName = lang == 'bn' ? doc.nameBn : doc.name;
              final docSpec = lang == 'bn' ? doc.specialtyBn : doc.specialty;
              buffer.writeln('• $docName (${doc.degrees}) – $docSpec (Fee: ${doc.currency}${doc.consultationFee})');
            }
          } else {
            final specName = resolvedSpecialist ?? 'specialist';
            final plural = specName.toLowerCase().endsWith('s') ? specName : '${specName}s';
            buffer.writeln('No $plural are currently available on MeetDoc.');

            if (alternatives.isNotEmpty) {
              buffer.writeln('\n*Alternative consultation: You may consult a general physician for initial medical evaluation:*');
              for (final doc in alternatives) {
                final docName = lang == 'bn' ? doc.nameBn : doc.name;
                final docSpec = lang == 'bn' ? doc.specialtyBn : doc.specialty;
                buffer.writeln('• $docName (${doc.degrees}) – $docSpec (Fee: ${doc.currency}${doc.consultationFee})');
              }
            }
          }
          finalText = buffer.toString().trim();
        }

        _messages.add(
          ChatMessageItem(
            id: 'msg-${DateTime.now().millisecondsSinceEpoch}',
            isAi: true,
            text: finalText,
            time: 'Just now',
            isEmergency: response.isEmergency,
            disease: resolvedDisease,
            recommendedSpecialist: resolvedSpecialist,
            recommendedSpecialty: resolvedSpecialty,
            matchingDoctors: matching,
            alternativeDoctors: alternatives,
            confidence: response.confidence,
            citation: response.citation,
            status: response.status,
            specialistReason: resolvedReason,
            knowledgeSource: response.knowledgeSource,
          ),
        );
        if (_autoSpeak && finalText.isNotEmpty) {
          _voiceController.speak(finalText.replaceAll('*', ''), lang);
        }
      });
      _scrollToBottom();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _isTyping = false;
        _messages.add(
          ChatMessageItem(
            id: 'msg-${DateTime.now().millisecondsSinceEpoch}',
            isAi: true,
            text: lang == 'bn'
                ? 'এই মুহূর্তে কিউরাএআই-তে সংযোগ করা যাচ্ছে না। অনুগ্রহ করে ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।'
                : 'Unable to reach CuraAI right now. Check your connection and try again.',
            time: 'Just now',
            isEmergency: false,
          ),
        );
      });
      _scrollToBottom();
    }
  }

  void _handleSelectPrompt(Map<String, dynamic> prompt) {
    if (_isTyping) return;

    final label = prompt['label'] as String;
    final userMsg = ChatMessageItem(
      id: 'msg-${DateTime.now().millisecondsSinceEpoch}',
      isAi: false,
      text: label,
      time: 'Just now',
    );

    setState(() {
      _messages.add(userMsg);
    });

    _sendToBackend(label);
  }

  void _handleSend() {
    if (_isTyping) return;
    final text = _inputController.text.trim();
    if (text.isEmpty) return;

    _inputController.clear();
    final userMsg = ChatMessageItem(
      id: 'msg-${DateTime.now().millisecondsSinceEpoch}',
      isAi: false,
      text: text,
      time: 'Just now',
    );

    setState(() {
      _messages.add(userMsg);
    });

    _sendToBackend(text);
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final border = isDark ? AppColors.darkBorder : AppColors.lightBorder;
    final muted = isDark ? AppColors.darkTextMuted : AppColors.lightTextMuted;
    final titleColor = isDark ? AppColors.darkTextTitle : AppColors.lightTextTitle;
    final surface = Theme.of(context).cardTheme.color ??
        (isDark ? AppColors.darkCard : AppColors.lightCard);
    final altSurface = isDark ? AppColors.darkCardAlt : AppColors.lightCardAlt;
    final resolvedTarget = _recommendedSpecialist ?? _recommendedSpecialty;
    final hasTriageMeta = _extractedSymptoms.isNotEmpty || resolvedTarget != null;
    final hasUserMessages = _messages.any((m) => !m.isAi);
    final showExamples = !hasUserMessages || _examplesExpanded;

    return Column(
      children: [
        // Quiet notice & session controls bar
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          decoration: BoxDecoration(
            color: altSurface,
            border: Border(bottom: BorderSide(color: border)),
          ),
          child: Row(
            children: [
              Icon(Icons.info_outline_rounded, size: 16, color: muted),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  lang == 'bn'
                      ? 'প্রাথমিক নির্দেশনা মাত্র · জরুরি হলে ৯৯৯-এ কল করুন'
                      : 'Triage guidance only · Emergencies: call 999',
                  style: TextStyle(fontSize: 12, color: muted, fontWeight: FontWeight.w500),
                ),
              ),
              IconButton(
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                icon: Icon(
                  _autoSpeak ? Icons.volume_up_rounded : Icons.volume_off_rounded,
                  size: 18,
                  color: _autoSpeak ? AppColors.primary : muted,
                ),
                tooltip: _autoSpeak
                    ? (lang == 'bn' ? 'ভয়েস বন্ধ' : 'Mute voice')
                    : (lang == 'bn' ? 'ভয়েস চালু' : 'Read replies aloud'),
                onPressed: () {
                  setState(() => _autoSpeak = !_autoSpeak);
                  if (!_autoSpeak) {
                    _voiceController.stopSpeaking();
                  }
                },
              ),
              const SizedBox(width: 4),
              IconButton(
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                icon: Icon(Icons.refresh_rounded, size: 18, color: muted),
                tooltip: lang == 'bn' ? 'নতুন চ্যাট' : 'New session',
                onPressed: _resetSession,
              ),
            ],
          ),
        ),

        // Emergency Alert Banner
        if (_emergencyWarning != null)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF3F1518) : const Color(0xFFFEE2E2),
              border: Border(
                bottom: BorderSide(
                  color: AppColors.danger.withValues(alpha: 0.35),
                ),
              ),
            ),
            child: Row(
              children: [
                const Icon(Icons.warning_amber_rounded, color: AppColors.danger, size: 18),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    _emergencyWarning!,
                    style: TextStyle(
                      color: isDark ? const Color(0xFFFCA5A5) : const Color(0xFF991B1B),
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
              ],
            ),
          ),

        // Compact single-row Triage Dropdown Trigger + Bounded Drawer
        if (hasTriageMeta)
          Container(
            decoration: BoxDecoration(
              color: surface,
              border: Border(bottom: BorderSide(color: border)),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  child: Row(
                    children: [
                      Expanded(
                        child: InkWell(
                          key: const Key('cura_ai_triage_dropdown'),
                          borderRadius: BorderRadius.circular(8),
                          onTap: () => setState(() => _triageExpanded = !_triageExpanded),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
                            child: Row(
                              children: [
                                Icon(Icons.checklist_rounded, size: 16, color: muted),
                                const SizedBox(width: 8),
                                Flexible(
                                  child: Text(
                                    _extractedSymptoms.isNotEmpty
                                        ? (lang == 'bn'
                                            ? 'উপসর্গ (${_extractedSymptoms.length})'
                                            : 'Symptoms (${_extractedSymptoms.length})')
                                        : (lang == 'bn' ? 'সারাংশ' : 'Triage summary'),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w600,
                                      color: titleColor,
                                    ),
                                  ),
                                ),
                                if (resolvedTarget != null) ...[
                                  const SizedBox(width: 6),
                                  Flexible(
                                    child: Text(
                                      '· $resolvedTarget',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w600,
                                        color: isDark ? AppColors.primaryLight : AppColors.primary,
                                      ),
                                    ),
                                  ),
                                ],
                                const SizedBox(width: 4),
                                Icon(
                                  _triageExpanded
                                      ? Icons.keyboard_arrow_up_rounded
                                      : Icons.keyboard_arrow_down_rounded,
                                  size: 18,
                                  color: muted,
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                      if (resolvedTarget != null) ...[
                        const SizedBox(width: 8),
                        FilledButton(
                          style: FilledButton.styleFrom(
                            minimumSize: const Size(0, 32),
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                          ),
                          onPressed: () => widget.onTabChange(1, resolvedTarget),
                          child: Text(
                            lang == 'bn' ? 'ডাক্তার' : 'Find doctors',
                            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                if (_triageExpanded)
                  Container(
                    width: double.infinity,
                    constraints: const BoxConstraints(maxHeight: 168),
                    decoration: BoxDecoration(
                      color: altSurface.withValues(alpha: 0.55),
                      border: Border(top: BorderSide(color: border)),
                    ),
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (_extractedSymptoms.isNotEmpty) ...[
                            Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: _extractedSymptoms
                                  .map(
                                    (sym) => Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                      decoration: BoxDecoration(
                                        color: surface,
                                        borderRadius: BorderRadius.circular(8),
                                        border: Border.all(color: border),
                                      ),
                                      child: Text(
                                        '✓ $sym',
                                        style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w500,
                                          color: titleColor,
                                        ),
                                      ),
                                    ),
                                  )
                                  .toList(),
                            ),
                          ],
                          if (resolvedTarget != null) ...[
                            if (_extractedSymptoms.isNotEmpty) const SizedBox(height: 10),
                            Text(
                              lang == 'bn' ? 'প্রস্তাবিত বিশেষজ্ঞ' : 'Recommended specialist',
                              style: TextStyle(fontSize: 11.5, color: muted),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              resolvedTarget,
                              style: TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w600,
                                color: isDark ? AppColors.primaryLight : AppColors.primary,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ),

        // Chat Message List — always occupies the majority of vertical space
        Expanded(
          child: ListView.builder(
            controller: _scrollController,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            itemCount: _messages.length,
            itemBuilder: (context, idx) {
              final msg = _messages[idx];
              return _buildMessageBubble(msg);
            },
          ),
        ),

        if (_isTyping)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Row(
              children: [
                const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)),
                const SizedBox(width: 8),
                Text(
                  lang == 'bn' ? 'উপসর্গ বিশ্লেষণ করা হচ্ছে...' : 'Checking clinical notes...',
                  style: TextStyle(fontSize: 12, color: muted),
                ),
              ],
            ),
          ),

        // Collapsible Quick Example Prompts (auto-collapsed once user sends a message)
        if (showExamples)
          Container(
            height: 40,
            padding: const EdgeInsets.only(bottom: 8),
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              itemCount: _suggestedPrompts.length,
              separatorBuilder: (_, _) => const SizedBox(width: 8),
              itemBuilder: (context, idx) {
                final p = _suggestedPrompts[idx];
                final chipText = (p['chip'] as String?) ?? (p['label'] as String);
                return OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(0, 32),
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                    backgroundColor: surface,
                    side: BorderSide(color: border),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                  ),
                  onPressed: _isTyping ? null : () => _handleSelectPrompt(p),
                  child: Text(
                    chipText,
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: titleColor),
                  ),
                );
              },
            ),
          ),

        // Clean Composer Surface
        Container(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
          decoration: BoxDecoration(
            color: surface,
            border: Border(top: BorderSide(color: border)),
          ),
          child: Row(
            children: [
              if (hasUserMessages)
                IconButton(
                  key: const Key('cura_ai_examples_toggle'),
                  padding: EdgeInsets.zero,
                  constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
                  tooltip: lang == 'bn' ? 'নমুনা লক্ষণ' : 'Example prompts',
                  icon: Icon(
                    _examplesExpanded ? Icons.keyboard_arrow_down_rounded : Icons.list_alt_rounded,
                    size: 20,
                    color: _examplesExpanded ? AppColors.primary : muted,
                  ),
                  onPressed: _isTyping ? null : () => setState(() => _examplesExpanded = !_examplesExpanded),
                ),
              Expanded(
                child: TextField(
                  controller: _inputController,
                  enabled: !_isTyping,
                  minLines: 1,
                  maxLines: 3,
                  style: TextStyle(fontSize: 14, color: titleColor),
                  decoration: InputDecoration(
                    hintText: lang == 'bn'
                        ? 'আপনার উপসর্গ লিখুন'
                        : 'Describe your symptoms',
                    hintStyle: TextStyle(fontSize: 13.5, color: muted),
                    isDense: true,
                    filled: true,
                    fillColor: altSurface.withValues(alpha: 0.45),
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: BorderSide(color: border),
                    ),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: BorderSide(color: border),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: const BorderSide(color: AppColors.primary),
                    ),
                  ),
                  onSubmitted: (_) => _handleSend(),
                ),
              ),
              const SizedBox(width: 4),
              AnimatedBuilder(
                animation: _voiceController,
                builder: (context, _) {
                  final listening = _voiceController.isListening;
                  return IconButton(
                    key: const Key('cura_ai_dictation_mic'),
                    tooltip: listening
                        ? (lang == 'bn' ? 'রেকর্ডিং বন্ধ করুন' : 'Stop dictation')
                        : (lang == 'bn' ? 'ভয়েসে বলুন' : 'Dictate symptoms'),
                    icon: Icon(
                      listening ? Icons.mic_off_rounded : Icons.mic_rounded,
                      color: listening
                          ? AppColors.danger
                          : (_isTyping ? muted : AppColors.primary),
                    ),
                    onPressed: _isTyping
                        ? null
                        : () {
                            if (listening) {
                              _voiceController.stopListening();
                            } else {
                              _voiceController.startListening(
                                language: lang,
                                onFinalTranscript: (spoken) {
                                  final existing = _inputController.text.trim();
                                  _inputController.text =
                                      existing.isEmpty ? spoken : '$existing $spoken';
                                  _inputController.selection = TextSelection.fromPosition(
                                    TextPosition(offset: _inputController.text.length),
                                  );
                                },
                              );
                            }
                          },
                  );
                },
              ),
              IconButton(
                icon: Icon(
                  Icons.send_rounded,
                  color: _isTyping ? muted : AppColors.primary,
                ),
                onPressed: _isTyping ? null : _handleSend,
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildFormattedText(String text, {required bool isAi, required bool isEmergency}) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final defaultAiColor = isDark ? AppColors.darkTextTitle : AppColors.lightTextTitle;
    final boldAiColor = isDark ? Colors.white : const Color(0xFF0F172A);
    final baseColor = isAi
        ? (isEmergency
            ? (isDark ? const Color(0xFFFCA5A5) : const Color(0xFF991B1B))
            : defaultAiColor)
        : Colors.white;

    final baseStyle = TextStyle(
      fontSize: 13.5,
      height: 1.45,
      color: baseColor,
    );

    if (!text.contains('*')) {
      return Text(text, style: baseStyle);
    }

    final spans = <InlineSpan>[];
    final regex = RegExp(r'(\*\*([^*]+)\*\*|\*([^*]+)\*)');
    int lastMatchEnd = 0;

    for (final match in regex.allMatches(text)) {
      if (match.start > lastMatchEnd) {
        spans.add(TextSpan(
          text: text.substring(lastMatchEnd, match.start),
          style: baseStyle,
        ));
      }

      if (match.group(2) != null) {
        // **bold**
        spans.add(TextSpan(
          text: match.group(2),
          style: baseStyle.copyWith(
            fontWeight: FontWeight.w600,
            color: isAi
                ? (isEmergency
                    ? (isDark ? const Color(0xFFFECACA) : const Color(0xFF7F1D1D))
                    : boldAiColor)
                : Colors.white,
          ),
        ));
      } else if (match.group(3) != null) {
        spans.add(TextSpan(
          text: match.group(3),
          style: baseStyle.copyWith(fontWeight: FontWeight.w500),
        ));
      }
      lastMatchEnd = match.end;
    }

    if (lastMatchEnd < text.length) {
      spans.add(TextSpan(
        text: text.substring(lastMatchEnd),
        style: baseStyle,
      ));
    }

    return Text.rich(
      TextSpan(children: spans),
      style: baseStyle,
    );
  }

  Widget _buildMessageBubble(ChatMessageItem msg) {
    final lang = widget.state.language;
    final specialistTarget = msg.recommendedSpecialist ?? msg.recommendedSpecialty;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final border = isDark ? AppColors.darkBorder : AppColors.lightBorder;
    final muted = isDark ? AppColors.darkTextMuted : AppColors.lightTextMuted;
    final aiBg = msg.isEmergency
        ? (isDark ? const Color(0xFF3F1518) : const Color(0xFFFEE2E2))
        : (Theme.of(context).cardTheme.color ??
            (isDark ? AppColors.darkCard : AppColors.lightCard));

    return Align(
      alignment: msg.isAi ? Alignment.centerLeft : Alignment.centerRight,
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.84),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        decoration: BoxDecoration(
          color: msg.isAi ? aiBg : AppColors.primary,
          borderRadius: BorderRadius.only(
            topLeft: const Radius.circular(12),
            topRight: const Radius.circular(12),
            bottomLeft: Radius.circular(msg.isAi ? 4 : 12),
            bottomRight: Radius.circular(msg.isAi ? 12 : 4),
          ),
          border: msg.isAi ? Border.all(color: msg.isEmergency ? AppColors.danger : border) : null,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (msg.isAi)
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.medical_information_outlined,
                    size: 14,
                    color: msg.isEmergency ? AppColors.danger : AppColors.primary,
                  ),
                  const SizedBox(width: 6),
                  Text(
                    'CuraAI',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: msg.isEmergency ? AppColors.danger : AppColors.primary,
                    ),
                  ),
                  if (msg.confidence != null) ...[
                    const SizedBox(width: 8),
                    Text(
                      msg.confidence == 'HIGH'
                          ? 'High match'
                          : msg.confidence == 'MEDIUM'
                              ? 'Moderate match'
                              : 'Needs details',
                      style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w500, color: muted),
                    ),
                  ],
                ],
              ),
            if (msg.isAi) const SizedBox(height: 6),
            _buildFormattedText(
              msg.text,
              isAi: msg.isAi,
              isEmergency: msg.isEmergency,
            ),
            if (msg.isAi && msg.specialistReason != null && msg.specialistReason!.isNotEmpty && !msg.isEmergency) ...[
              const SizedBox(height: 6),
              Text(
                msg.specialistReason!,
                style: TextStyle(fontSize: 11.5, color: muted),
              ),
            ],
            if (msg.isAi && specialistTarget != null && !msg.isEmergency) ...[
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(0, 36),
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                  ),
                  icon: const Icon(Icons.search_rounded, size: 16),
                  label: Text(
                    lang == 'bn'
                        ? '$specialistTarget খুঁজুন'
                        : 'Find $specialistTarget',
                    style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                  ),
                  onPressed: () => widget.onTabChange(1, specialistTarget),
                ),
              ),
            ],
            if (msg.citation != null && msg.citation!.isNotEmpty) ...[
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
                decoration: BoxDecoration(
                  color: (isDark ? Colors.white : Colors.black).withValues(alpha: 0.04),
                  borderRadius: BorderRadius.circular(8),
                  border: const Border(
                    left: BorderSide(color: AppColors.accent, width: 2),
                  ),
                ),
                child: Text(
                  msg.knowledgeSource != null && msg.knowledgeSource!.isNotEmpty
                      ? '${msg.knowledgeSource}: ${msg.citation}'
                      : 'Source: ${msg.citation}',
                  style: TextStyle(fontSize: 11, color: muted),
                ),
              ),
            ],
            const SizedBox(height: 6),
            Row(
              mainAxisAlignment:
                  msg.isAi ? MainAxisAlignment.spaceBetween : MainAxisAlignment.end,
              children: [
                if (msg.isAi)
                  InkWell(
                    onTap: () => _voiceController.speak(
                      msg.text.replaceAll('*', ''),
                      lang,
                    ),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 2, horizontal: 2),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(Icons.volume_up_rounded, size: 14, color: AppColors.primary),
                          const SizedBox(width: 4),
                          Text(
                            lang == 'bn' ? 'শুনুন' : 'Listen',
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: AppColors.primary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                Text(
                  msg.time,
                  style: TextStyle(
                    fontSize: 11,
                    fontFeatures: const [FontFeature.tabularFigures()],
                    color: msg.isAi ? muted : Colors.white70,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
