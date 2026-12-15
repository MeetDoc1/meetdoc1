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

  final List<Map<String, dynamic>> _suggestedPrompts = [
    {
      'label': 'Burning chest pain after meals and acid reflux',
      'symptoms': ['Chest Burning', 'Acid Reflux'],
    },
    {
      'label': 'Sudden crushing chest pressure, shortness of breath, sweating',
      'symptoms': ['Chest Pressure', 'Sweating', 'Dyspnea'],
    },
    {
      'label': 'Severe throbbing headache with light sensitivity and nausea',
      'symptoms': ['Throbbing Headache', 'Photophobia', 'Nausea'],
    },
    {
      'label': 'Persistent itchy dry skin rash on arm with red patches',
      'symptoms': ['Skin Erythema', 'Pruritus', 'Dry Patches'],
    },
    {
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
            ? 'আসসালামু আলাইকুম! আমি কিউরাএআই (CuraAI), আপনার প্রাথমিক স্বাস্থ্য সহায়তাকারী। আপনার শারীরিক কোনো লক্ষণ বা উপসর্গ থাকলে জানান। আমি আপনাকে উপযুক্ত বিশেষজ্ঞ চিকিৎসক বেছে নিতে সহায়তা করব।'
            : 'Hello! I am CuraAI, your clinical triage assistant powered by our medical RAG knowledge base. Please describe your symptoms or discomfort, and I will recommend matching medical specialists.',
        time: '10:00 AM',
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
                ? 'সার্ভারের সাথে সংযোগ স্থাপন করা সম্ভব হয়নি। ব্যাকএন্ড (${_aiService.baseUrl}) চালু রয়েছে কিনা যাচাই করুন।'
                : 'Unable to connect to Cura AI backend at ${_aiService.baseUrl}. Please check that the Python server is running.',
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

    return Column(
      children: [
        // Medical Disclaimer Banner & Reset Action
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          color: const Color(0xFFFEF3C7),
          child: Row(
            children: [
              const Icon(Icons.shield_outlined, size: 16, color: Color(0xFFB45309)),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  lang == 'bn'
                      ? 'চিকিৎসা পরামর্শ বিজ্ঞপ্তি: কিউরাএআই প্রাথমিক ট্রায়াজ সহায়ক। জরুরি ক্ষেত্রে সরাসরি হাসপাতালে যোগাযোগ করুন।'
                      : 'Medical Disclaimer: CuraAI provides preliminary educational triage, not a definitive medical diagnosis.',
                  style: const TextStyle(fontSize: 10, color: Color(0xFF92400E), fontWeight: FontWeight.w600),
                ),
              ),
              IconButton(
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(),
                icon: Icon(
                  _autoSpeak ? Icons.volume_up_rounded : Icons.volume_off_rounded,
                  size: 18,
                  color: const Color(0xFFB45309),
                ),
                tooltip: _autoSpeak
                    ? (lang == 'bn' ? 'ভয়েস পড়া বন্ধ করুন' : 'Auto-Speak ON')
                    : (lang == 'bn' ? 'ভয়েস পড়া চালু করুন' : 'Auto-Speak OFF'),
                onPressed: () {
                  setState(() => _autoSpeak = !_autoSpeak);
                  if (!_autoSpeak) {
                    _voiceController.stopSpeaking();
                  }
                },
              ),
              const SizedBox(width: 8),
              IconButton(
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(),
                icon: const Icon(Icons.refresh_rounded, size: 18, color: Color(0xFFB45309)),
                tooltip: lang == 'bn' ? 'নতুন সেশন' : 'Reset Session',
                onPressed: _resetSession,
              ),
            ],
          ),
        ),

        // Emergency Alert Banner
        if (_emergencyWarning != null)
          Container(
            padding: const EdgeInsets.all(12),
            color: const Color(0xFFFEE2E2),
            child: Row(
              children: [
                const Icon(Icons.warning_amber_rounded, color: Colors.red, size: 24),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    _emergencyWarning!,
                    style: const TextStyle(color: Colors.red, fontSize: 11, fontWeight: FontWeight.bold),
                  ),
                ),
              ],
            ),
          ),

        // Symptom Summary Chips (bound strictly to backend present_symptoms)
        if (_extractedSymptoms.isNotEmpty)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: const BoxDecoration(
              border: Border(bottom: BorderSide(color: AppColors.lightBorder)),
            ),
            child: Wrap(
              spacing: 6,
              runSpacing: 4,
              children: _extractedSymptoms
                  .map(
                    (sym) => Chip(
                      materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      visualDensity: VisualDensity.compact,
                      label: Text('✓ $sym', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600)),
                    ),
                  )
                  .toList(),
            ),
          ),

        // Recommendation / Triage Summary Card (hidden while LOW follow-up is unresolved)
        if (_recommendedSpecialty != null || _recommendedSpecialist != null)
          Container(
            margin: const EdgeInsets.all(12),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: AppColors.primary.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppColors.primary.withValues(alpha: 0.3)),
            ),
            child: Row(
              children: [
                const Icon(Icons.recommend_rounded, color: AppColors.primary, size: 22),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        lang == 'bn' ? 'সুপারিশকৃত বিভাগ:' : 'Recommended Specialty:',
                        style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted),
                      ),
                      Text(
                        _recommendedSpecialist ?? _recommendedSpecialty!,
                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: AppColors.primary),
                      ),
                    ],
                  ),
                ),
                FilledButton.tonal(
                  style: FilledButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6)),
                  onPressed: () => widget.onTabChange(1, _recommendedSpecialist ?? _recommendedSpecialty),
                  child: Text(lang == 'bn' ? 'ডাক্তার খুঁজুন' : 'Find Doctors', style: const TextStyle(fontSize: 11)),
                ),
              ],
            ),
          ),

        // Chat Message List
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
            padding: const EdgeInsets.only(left: 20, bottom: 8),
            child: Row(
              children: const [
                SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)),
                SizedBox(width: 8),
                Text('CuraAI is searching clinical evidence...', style: TextStyle(fontSize: 11, color: AppColors.lightTextMuted)),
              ],
            ),
          ),

        // Quick Suggestion Chips
        SizedBox(
          height: 38,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            itemCount: _suggestedPrompts.length,
            separatorBuilder: (_, _) => const SizedBox(width: 6),
            itemBuilder: (context, idx) {
              final p = _suggestedPrompts[idx];
              final label = p['label'] as String;
              return ActionChip(
                avatar: const Icon(Icons.auto_awesome, size: 14, color: AppColors.primary),
                label: Text(
                  label.length > 30 ? '${label.substring(0, 30)}...' : label,
                  style: const TextStyle(fontSize: 11),
                ),
                onPressed: _isTyping ? null : () => _handleSelectPrompt(p),
              );
            },
          ),
        ),
        const SizedBox(height: 6),

        // Input Box
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            color: Theme.of(context).cardTheme.color,
            border: const Border(top: BorderSide(color: AppColors.lightBorder)),
          ),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _inputController,
                  enabled: !_isTyping,
                  decoration: InputDecoration(
                    hintText: lang == 'bn'
                        ? 'আপনার উপসর্গ লিখুন বা মাইকে বলুন...'
                        : 'Describe your symptoms or tap mic...',
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(24)),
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
                        : (lang == 'bn' ? 'ভয়েসে উপসর্গ বলুন' : 'Dictate symptoms'),
                    icon: Icon(
                      listening ? Icons.mic_off_rounded : Icons.mic_rounded,
                      color: listening
                          ? Colors.red.shade600
                          : (_isTyping ? Colors.grey : AppColors.primary),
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
                  color: _isTyping ? Colors.grey : AppColors.primary,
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
    final baseColor = isAi
        ? (isEmergency ? const Color(0xFF991B1B) : AppColors.lightTextTitle)
        : Colors.white;

    final baseStyle = TextStyle(
      fontSize: 13,
      height: 1.4,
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
            fontWeight: FontWeight.bold,
            color: isAi
                ? (isEmergency ? const Color(0xFF7F1D1D) : const Color(0xFF0F172A))
                : Colors.white,
          ),
        ));
      } else if (match.group(3) != null) {
        // *italic*
        spans.add(TextSpan(
          text: match.group(3),
          style: baseStyle.copyWith(fontStyle: FontStyle.italic),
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

    return Align(
      alignment: msg.isAi ? Alignment.centerLeft : Alignment.centerRight,
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.82),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        decoration: BoxDecoration(
          color: msg.isAi
              ? (msg.isEmergency ? const Color(0xFFFEE2E2) : Theme.of(context).cardTheme.color)
              : AppColors.primary,
          borderRadius: BorderRadius.only(
            topLeft: const Radius.circular(16),
            topRight: const Radius.circular(16),
            bottomLeft: Radius.circular(msg.isAi ? 4 : 16),
            bottomRight: Radius.circular(msg.isAi ? 16 : 4),
          ),
          border: msg.isAi ? Border.all(color: msg.isEmergency ? Colors.red : AppColors.lightBorder) : null,
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.03),
              blurRadius: 4,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (msg.isAi)
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.smart_toy_rounded, size: 14, color: AppColors.primary),
                  const SizedBox(width: 4),
                  Text(
                    'CuraAI',
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.bold,
                      color: msg.isEmergency ? Colors.red : AppColors.primary,
                    ),
                  ),
                  if (msg.confidence != null) ...[
                    const SizedBox(width: 6),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                      decoration: BoxDecoration(
                        color: msg.confidence == 'HIGH'
                            ? const Color(0xFFDCFCE7)
                            : msg.confidence == 'MEDIUM'
                                ? const Color(0xFFFEF3C7)
                                : const Color(0xFFF1F5F9),
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Text(
                        'Confidence: ${msg.confidence}',
                        style: TextStyle(
                          fontSize: 9,
                          fontWeight: FontWeight.bold,
                          color: msg.confidence == 'HIGH'
                              ? const Color(0xFF166534)
                              : msg.confidence == 'MEDIUM'
                                  ? const Color(0xFF92400E)
                                  : const Color(0xFF475569),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            const SizedBox(height: 6),
            _buildFormattedText(
              msg.text,
              isAi: msg.isAi,
              isEmergency: msg.isEmergency,
            ),
            if (msg.isAi && msg.specialistReason != null && msg.specialistReason!.isNotEmpty && !msg.isEmergency) ...[
              const SizedBox(height: 6),
              Text(
                msg.specialistReason!,
                style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted),
              ),
            ],
            if (msg.isAi && specialistTarget != null && !msg.isEmergency) ...[
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  style: FilledButton.styleFrom(
                    backgroundColor: AppColors.primary,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                  ),
                  icon: const Icon(Icons.search_rounded, size: 16),
                  label: Text(
                    lang == 'bn'
                        ? '$specialistTarget খুঁজুন'
                        : 'Find $specialistTarget on MeetDoc',
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                  ),
                  onPressed: () => widget.onTabChange(1, specialistTarget),
                ),
              ),
            ],
            if (msg.citation != null && msg.citation!.isNotEmpty) ...[
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(6),
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: 0.04),
                  borderRadius: BorderRadius.circular(4),
                  border: const Border(
                    left: BorderSide(color: AppColors.accent, width: 3),
                  ),
                ),
                child: Text(
                  msg.knowledgeSource != null && msg.knowledgeSource!.isNotEmpty
                      ? 'Source (${msg.knowledgeSource}): ${msg.citation}'
                      : 'Source: ${msg.citation}',
                  style: const TextStyle(
                    fontSize: 10,
                    fontStyle: FontStyle.italic,
                    color: AppColors.lightTextMuted,
                  ),
                ),
              ),
            ],
            const SizedBox(height: 4),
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
                          const Icon(Icons.volume_up_rounded, size: 13, color: AppColors.primary),
                          const SizedBox(width: 3),
                          Text(
                            lang == 'bn' ? 'শুনুন' : 'Listen',
                            style: const TextStyle(
                              fontSize: 10,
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
                    fontSize: 9,
                    color: msg.isAi ? AppColors.lightTextMuted : Colors.white70,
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
