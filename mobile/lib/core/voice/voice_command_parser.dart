import '../constants/specialties.dart';
import 'voice_command_models.dart';

class VoiceCommandParser {
  static const Map<String, Set<String>> roleAllowedTargets = {
    'public': {'home', 'login', 'register'},
    'patient': {
      'dashboard',
      'find_doctors',
      'appointments',
      'ai_assistant',
      'medical_records',
      'notifications',
      'profile',
    },
    'doctor': {
      'dashboard',
      'calendar',
      'schedule',
      'appointments',
      'patients',
      'notifications',
      'profile',
    },
    'admin': {
      'dashboard',
      'admin_doctors',
      'admin_patients',
      'admin_appointments',
      'admin_transactions',
      'admin_reviews',
      'admin_audit',
      'admin_security',
      'admin_records',
      'admin_reports',
    },
  };

  static const List<String> _emergencyPhrases = [
    'crushing chest pain',
    'severe chest pain',
    'heart attack',
    'cannot breathe',
    "can't breathe",
    'difficulty breathing',
    'choking',
    'face drooping',
    'arm weakness',
    'slurred speech',
    'stroke',
    'unconscious',
    'coughing up blood',
    'severe bleeding',
    'call 999',
    'বুকে তীব্র ব্যথা',
    'বুকে প্রচণ্ড ব্যথা',
    'বুকে ব্যথা',
    'হার্ট অ্যাটাক',
    'শ্বাস নিতে পারছি না',
    'তীব্র শ্বাসকষ্ট',
    'স্ট্রোক',
    'অজ্ঞান',
    'রক্তবমি',
    'অতিরিক্ত রক্তপাত',
  ];

  static const List<Map<String, dynamic>> _specialtyRules = [
    {
      'canonical': 'Cardiology',
      'bn': 'হৃদরোগ (কার্ডিওলজি)',
      'kw': ['cardiolog', 'heart doctor', 'heart specialist', 'heart', 'হৃদরোগ', 'কার্ডিওলজি', 'হার্ট'],
    },
    {
      'canonical': 'Dermatology',
      'bn': 'চর্ম ও ত্বক রোগ (ডার্মাটোলজি)',
      'kw': ['dermatolog', 'skin doctor', 'skin specialist', 'skin', 'acne', 'eczema', 'চর্ম', 'ত্বক', 'ডার্মাটোলজি'],
    },
    {
      'canonical': 'Urology',
      'bn': 'ইউরোলজি',
      'kw': ['urolog', 'urinary', 'prostate', 'ইউরোলজি'],
    },
    {
      'canonical': 'Neurology',
      'bn': 'স্নায়ুরোগ (নিউরোলজি)',
      'kw': ['neurolog', 'brain doctor', 'nerve', 'স্নায়ু', 'নিউরোলজি'],
    },
    {
      'canonical': 'Orthopedics',
      'bn': 'অর্থোপেডিক্স ও হাড়ের রোগ',
      'kw': ['orthoped', 'bone doctor', 'joint doctor', 'spine', 'হাড়', 'অর্থোপেডিক্স'],
    },
    {
      'canonical': 'Gynecology & Obstetrics',
      'bn': 'স্ত্রীরোগ ও প্রসূতিবিদ্যা',
      'kw': ['gynecolog', 'obstetric', 'gynae', 'ob-gyn', 'women doctor', 'স্ত্রীরোগ', 'প্রসূতি', 'গাইনি'],
    },
    {
      'canonical': 'Pediatrics',
      'bn': 'শিশু রোগ (পেডিয়াট্রিক্স)',
      'kw': ['pediatric', 'child doctor', 'baby doctor', 'kids doctor', 'শিশু', 'বাচ্চা', 'পেডিয়াট্রিক্স'],
    },
    {
      'canonical': 'Ophthalmology',
      'bn': 'চক্ষু রোগ (অফথালমোলজি)',
      'kw': ['ophthalmolog', 'eye doctor', 'eye specialist', 'চক্ষু', 'চোখ', 'অফথালমোলজি'],
    },
    {
      'canonical': 'ENT (Otolaryngology)',
      'bn': 'নাক, কান ও গলা (ইএনটি)',
      'kw': ['otolaryngolog', 'ent doctor', 'ent specialist', 'ear nose throat', 'নাক কান গলা', 'ইএনটি'],
    },
    {
      'canonical': 'Gastroenterology',
      'bn': 'পরিপাকতন্ত্র (গ্যাস্ট্রোএন্টারোলজি)',
      'kw': ['gastroenterol', 'gastro', 'stomach doctor', 'liver doctor', 'পরিপাকতন্ত্র', 'গ্যাস্ট্রো', 'পেটের ডাক্তার'],
    },
    {
      'canonical': 'Endocrinology',
      'bn': 'হরমোন ও ডায়াবেটিস (এন্ডোক্রাইনোলজি)',
      'kw': ['endocrinolog', 'diabetes doctor', 'thyroid doctor', 'ডায়াবেটিস', 'হরমোন', 'এন্ডোক্রাইনোলজি'],
    },
    {
      'canonical': 'Nephrology',
      'bn': 'কিডনি রোগ (নেফ্রোলজি)',
      'kw': ['nephrolog', 'kidney doctor', 'কিডনি', 'নেফ্রোলজি'],
    },
    {
      'canonical': 'Pulmonology',
      'bn': 'বক্ষব্যাধি ও শ্বাসতন্ত্র (পালমোনোলজি)',
      'kw': ['pulmonolog', 'lung doctor', 'asthma doctor', 'বক্ষব্যাধি', 'শ্বাসতন্ত্র', 'পালমোনোলজি'],
    },
    {
      'canonical': 'Psychiatry',
      'bn': 'মানসিক স্বাস্থ্য (সাইকিয়াট্রি)',
      'kw': ['psychiatr', 'psycholog', 'mental health', 'therapist', 'মানসিক', 'সাইকিয়াট্রি'],
    },
    {
      'canonical': 'Oncology',
      'bn': 'ক্যান্সার চিকিৎসা (অনকোলজি)',
      'kw': ['oncolog', 'cancer doctor', 'ক্যান্সার', 'অনকোলজি'],
    },
    {
      'canonical': 'Dentistry',
      'bn': 'দন্ত চিকিৎসা (ডেন্টিস্ট্রি)',
      'kw': ['dentist', 'dentistry', 'dental', 'tooth doctor', 'দাঁত', 'দন্ত', 'ডেন্টিস্ট্রি'],
    },
    {
      'canonical': 'General Medicine',
      'bn': 'সাধারণ চিকিৎসা (জেনারেল মেডিসিন)',
      'kw': ['general medicine', 'general physician', 'family medicine', 'সাধারণ চিকিৎসা', 'মেডিসিন ডাক্তার'],
    },
    {
      'canonical': 'General Surgery',
      'bn': 'সাধারণ সার্জারি',
      'kw': ['general surgery', 'surgeon', 'surgery doctor', 'সার্জারি', 'সার্জন'],
    },
    {
      'canonical': 'Rheumatology',
      'bn': 'বাত ও জয়েন্ট রোগ (রিউমাটোলজি)',
      'kw': ['rheumatolog', 'arthritis doctor', 'বাত', 'রিউমাটোলজি'],
    },
    {
      'canonical': 'Radiology',
      'bn': 'রেডিওলজি ও ইমেজিং',
      'kw': ['radiolog', 'imaging', 'x-ray doctor', 'রেডিওলজি'],
    },
  ];

  static const List<String> _doctorIntentTokens = [
    'find',
    'search',
    'show',
    'book',
    'see',
    'need',
    'doctor',
    'specialist',
    'ডাক্তার',
    'চিকিৎসক',
    'বিশেষজ্ঞ',
    'খুঁজুন',
    'খোঁজ',
    'দেখাও',
    'বুক',
  ];

  static const List<String> _aiTriggerTokens = [
    'ask ai',
    'ask cura',
    'cura ai',
    'curaai',
    'ai assistant',
    'ai medical assistant',
    'medical assistant',
    'health assistant',
    'ai doctor',
    'ai chat',
    'chatbot',
    'symptom checker',
    'triage',
    'কিউরা এআই',
    'কিউরা',
    'এআই সহকারী',
    'মেডিকেল সহকারী',
    'স্বাস্থ্য সহকারী',
    'এআই চ্যাট',
    'উপসর্গ পরীক্ষা',
  ];

  static const List<String> _symptomIndicators = [
    'i have ',
    'i feel ',
    'feeling ',
    'fever',
    'headache',
    'cough',
    'nausea',
    'acid reflux',
    'rash',
    'itching',
    'আমার জ্বর',
    'মাথাব্যথা',
    'কাশি',
    'বমি',
    'পেট ব্যথা',
    'জ্বালাপোড়া',
  ];

  static bool hasEmergencyPhrase(String text) {
    final lower = text.trim().toLowerCase();
    if (lower.isEmpty) return false;
    return _emergencyPhrases.any((p) => lower.contains(p));
  }

  static Map<String, String>? _matchSpecialty(String lower) {
    for (final rule in _specialtyRules) {
      final kws = (rule['kw'] as List).cast<String>();
      if (kws.any((k) => lower.contains(k))) {
        return {
          'canonical': rule['canonical'] as String,
          'bn': rule['bn'] as String,
        };
      }
    }
    for (final spec in canonicalSpecialties) {
      final name = (spec['name'] ?? '').toString();
      final bn = (spec['name_bn'] ?? '').toString();
      if (name.isNotEmpty &&
          (lower.contains(name.toLowerCase()) || (bn.isNotEmpty && lower.contains(bn.toLowerCase())))) {
        return {'canonical': name, 'bn': bn};
      }
    }
    return null;
  }

  static String? _extractDoctorName(String raw) {
    final patterns = [
      RegExp(
        r'(?:find|search|look for|show|book)\s+(?:dr\.?|doctor)\s+([a-zA-Z\u0980-\u09FF][\w\s.\u0980-\u09FF-]{1,40})',
        caseSensitive: false,
      ),
      RegExp(
        r'(?:^|\s)(?:dr\.?|doctor)\s+([a-zA-Z\u0980-\u09FF][\w\s.\u0980-\u09FF-]{1,40})',
        caseSensitive: false,
      ),
      RegExp(
        r'ডাক্তার\s+([\u0980-\u09FFa-zA-Z][\u0980-\u09FFa-zA-Z\s.-]{1,40}?)(?:\s+(?:খুঁজুন|খোঁজ|দেখাও|বুক))?$',
        caseSensitive: false,
      ),
    ];

    const stopWords = {
      'for',
      'near',
      'in',
      'list',
      'directory',
      'specialist',
      'online',
      'খুঁজুন',
      'দেখাও',
      'তালিকা',
      'বুক',
    };

    for (final regex in patterns) {
      final m = regex.firstMatch(raw);
      final group = m?.group(1);
      if (group == null) continue;
      final candidate = group.trim().replaceAll(RegExp(r'[?.!,]+$'), '');
      final firstWord = candidate.split(RegExp(r'\s+')).first.toLowerCase();
      if (candidate.length < 2 || stopWords.contains(firstWord)) continue;
      if (_matchSpecialty(candidate.toLowerCase()) != null) continue;
      return candidate;
    }
    return null;
  }

  static VoiceCommandResult _nav(String target, String en, String bn) {
    return VoiceCommandResult(
      action: 'navigate',
      target: target,
      replyEn: en,
      replyBn: bn,
      source: 'local',
    );
  }

  static String _stripPunctuation(String text) {
    return text.replaceAll(RegExp('^["\'\\s.,!?।;:()]+|["\'\\s.,!?।;:()]+\$'), '').trim();
  }

  static VoiceCommandResult _reply(String en, String bn) {
    return VoiceCommandResult(
      action: 'reply',
      replyEn: en,
      replyBn: bn,
      source: 'local',
    );
  }

  /// Instant zero-latency local bilingual voice command parser.
  /// Returns null when the transcript is ambiguous so VoiceController can fall back to POST /voice-command.
  static VoiceCommandResult? parseLocally(String transcript, String role) {
    final raw = _stripPunctuation(transcript);
    final lower = raw.toLowerCase();
    if (lower.isEmpty) return null;

    // 0. Conversational greetings, help, and thanks -> always respond warmly
    if (RegExp(
      r'^(?:hi|hello|hey|good\s+(?:morning|afternoon|evening)|assalamu\s*alaikum|salam|হ্যালো|হাই|সালাম|আসসালামু\s*আলাইকুম|কেমন\s*আছেন|কেমন\s*আছো)$',
      caseSensitive: false,
    ).hasMatch(raw)) {
      return _reply(
        "Hello! I'm MeetDoc Voice Assistant. Tell me which screen to open, which specialist you need, or describe your symptoms.",
        'আসসালামু আলাইকুম! আমি মিটডক ভয়েস সহকারী। বলুন — কোন পেজে যাবেন, কোন বিশেষজ্ঞ ডাক্তার খুঁজবেন, নাকি কিউরা এআই-কে উপসর্গ বলবেন?',
      );
    }

    if (RegExp(
      r'(?:what\s+can\s+you\s+do|how\s+to\s+use|who\s+are\s+you|help\s+me|তুমি\s*কে|তুমি\s*কী\s*করতে\s*পারো|কীভাবে\s*ব্যবহার|সাহায্য\s*করো)',
      caseSensitive: false,
    ).hasMatch(raw)) {
      return _reply(
        'You can ask me to open any section (like your profile, appointments, or medical records), find a specialist doctor, switch language/theme, or send symptoms to Cura AI.',
        'আপনি আমাকে যেকোনো পেজ খুলতে (যেমন প্রোফাইল, অ্যাপয়েন্টমেন্ট, মেডিকেল রেকর্ড), বিশেষজ্ঞ ডাক্তার খুঁজতে, ভাষা/থিম পরিবর্তন করতে বা কিউরা এআই-কে প্রশ্ন করতে বলতে পারেন।',
      );
    }

    if (RegExp(r'^(?:thanks|thank\s+you|thx|ধন্যবাদ|অসংখ্য\s*ধন্যবাদ)$', caseSensitive: false)
        .hasMatch(raw)) {
      return _reply(
        "You're welcome! Tap the mic anytime you need help on MeetDoc.",
        'স্বাগতম! মিটডকে যেকোনো প্রয়োজনে আবার মাইকে ট্যাপ করুন।',
      );
    }

    // 1. Emergency safety guard
    if (hasEmergencyPhrase(lower)) {
      return VoiceCommandResult(
        action: 'emergency_alert',
        params: VoiceCommandParams(prompt: raw),
        replyEn:
            'Emergency symptoms detected. Please call 999 or visit the nearest hospital emergency department immediately.',
        replyBn:
            'জরুরি শারীরিক লক্ষণ শনাক্ত হয়েছে। অনুগ্রহ করে এখনই ৯৯৯ নম্বরে কল করুন অথবা নিকটস্থ হাসপাতালের জরুরি বিভাগে যান।',
        requiresConfirmation: true,
        source: 'local',
      );
    }

    // 2. UI settings
    if (RegExp(r'(?:switch|change|set).*(?:bangla|bengali)|(?:বাংলা\s*কর|বাংলা\s*ভাষা|বাংলায়)', caseSensitive: false)
            .hasMatch(raw) ||
        lower == 'bangla' ||
        lower == 'বাংলা') {
      return const VoiceCommandResult(
        action: 'set_language',
        params: VoiceCommandParams(language: 'bn'),
        replyEn: 'Switched language to Bangla.',
        replyBn: 'বাংলা ভাষা চালু করা হয়েছে।',
        source: 'local',
      );
    }

    if (RegExp(r'(?:switch|change|set).*(?:english)|(?:ইংরেজি\s*কর|ইংরেজি\s*ভাষা|ইংলিশ)', caseSensitive: false)
            .hasMatch(raw) ||
        lower == 'english' ||
        lower == 'ইংরেজি') {
      return const VoiceCommandResult(
        action: 'set_language',
        params: VoiceCommandParams(language: 'en'),
        replyEn: 'Switched language to English.',
        replyBn: 'ইংরেজি ভাষা চালু করা হয়েছে।',
        source: 'local',
      );
    }

    if (RegExp(r'(?:dark\s*mode|night\s*mode|ডার্ক\s*মোড|কালো\s*থিম)', caseSensitive: false).hasMatch(raw)) {
      return const VoiceCommandResult(
        action: 'set_theme',
        params: VoiceCommandParams(theme: 'dark'),
        replyEn: 'Dark mode enabled.',
        replyBn: 'ডার্ক মোড চালু করা হয়েছে।',
        source: 'local',
      );
    }

    if (RegExp(r'(?:light\s*mode|day\s*mode|লাইট\s*মোড|সাদা\s*থিম)', caseSensitive: false).hasMatch(raw)) {
      return const VoiceCommandResult(
        action: 'set_theme',
        params: VoiceCommandParams(theme: 'light'),
        replyEn: 'Light mode enabled.',
        replyBn: 'লাইট মোড চালু করা হয়েছে।',
        source: 'local',
      );
    }

    // 3. Explicit Cura AI trigger (Patient)
    if (role == 'patient' && _aiTriggerTokens.any((t) => lower.contains(t))) {
      final isPureNavigation = RegExp(
        r'^(?:bring|take|go|open|show|navigate|launch|switch)\b',
        caseSensitive: false,
      ).hasMatch(raw) &&
          !RegExp(
            r'(?:about|for|that|symptom|pain|fever|headache|cough|rash|problem)',
            caseSensitive: false,
          ).hasMatch(raw);
      final cleanedPrompt = isPureNavigation
          ? ''
          : raw
              .replaceFirst(
                RegExp(
                  r'^(?:bring\s+me\s+to|take\s+me\s+to|open|go\s+to|launch|ask|tell)?\s*(?:the\s+)?(?:cura\s*ai|curaai|ai\s*medical\s*assistant|ai\s*assistant|medical\s*assistant|health\s*assistant|ai\s*doctor|ai\s*chat|chatbot|symptom\s*checker|কিউরা\s*এআই|এআই\s*সহকারী|মেডিকেল\s*সহকারী|স্বাস্থ্য\s*সহকারী)\s*(?:about|that|to)?\s*',
                  caseSensitive: false,
                ),
                '',
              )
              .trim();
      return VoiceCommandResult(
        action: 'ask_ai',
        target: 'ai_assistant',
        params: VoiceCommandParams(prompt: cleanedPrompt.length >= 4 ? cleanedPrompt : null),
        replyEn: cleanedPrompt.isNotEmpty
            ? 'Opening Cura AI with your symptoms.'
            : 'Opening Cura AI medical assistant.',
        replyBn: cleanedPrompt.isNotEmpty
            ? 'আপনার উপসর্গ নিয়ে কিউরা এআই খোলা হচ্ছে।'
            : 'কিউরা এআই মেডিকেল সহকারী খোলা হচ্ছে।',
        source: 'local',
      );
    }

    // 4. Patient Doctor Search (Specialty or Doctor Name)
    if (role == 'patient') {
      final spec = _matchSpecialty(lower);
      final hasDoctorIntent = _doctorIntentTokens.any((t) => lower.contains(t));
      final wordCount = raw.split(RegExp(r'\s+')).length;

      if (spec != null && (hasDoctorIntent || wordCount <= 3)) {
        return VoiceCommandResult(
          action: 'find_doctors',
          target: 'find_doctors',
          params: VoiceCommandParams(specialty: spec['canonical']),
          replyEn: 'Showing ${spec['canonical']} doctors.',
          replyBn: '${spec['bn']} বিশেষজ্ঞ ডাক্তারদের তালিকা দেখানো হচ্ছে।',
          source: 'local',
        );
      }

      final docName = _extractDoctorName(raw);
      if (docName != null) {
        return VoiceCommandResult(
          action: 'find_doctors',
          target: 'find_doctors',
          params: VoiceCommandParams(query: docName),
          replyEn: 'Searching for Doctor $docName.',
          replyBn: 'ডাক্তার $docName অনুসন্ধান করা হচ্ছে।',
          source: 'local',
        );
      }
    }

    // 5. Role-specific navigation
    if (role == 'admin') {
      if (RegExp(r'financial|ledger|transaction|payment|revenue|লেনদেন|আর্থিক', caseSensitive: false).hasMatch(raw)) {
        return _nav('admin_transactions', 'Opening Financial Ledger.', 'আর্থিক লেজার খোলা হচ্ছে।');
      }
      if (RegExp(r'review|dispute|rating|রিভিউ|অভিযোগ', caseSensitive: false).hasMatch(raw)) {
        return _nav('admin_reviews', 'Opening Reviews & Disputes.', 'রিভিউ ও অভিযোগ সেকশন খোলা হচ্ছে।');
      }
      if (RegExp(r'ip\s*monitor|threat\s*monitor|block\s*ip|blocked\s*ip|suspicious|security\s*monitor|আইপি\s*মনিটর|হুমকি|ব্লক\s*আইপি', caseSensitive: false).hasMatch(raw)) {
        return _nav('admin_security', 'Opening Live IP & Threat Monitor.', 'লাইভ IP ও নিরাপত্তা হুমকি মনিটর খোলা হচ্ছে।');
      }
      if (RegExp(r'audit|telemetry|security|session|অডিট|সিকিউরিটি', caseSensitive: false).hasMatch(raw)) {
        return _nav('admin_audit', 'Opening Security Audit.', 'অডিট ও সেশন মনিটর খোলা হচ্ছে।');
      }
      if (RegExp(r'call\s*record|screenshot|কল\s*রেকর্ড|স্ক্রিনশট', caseSensitive: false).hasMatch(raw)) {
        return _nav('admin_records', 'Opening Call Records.', 'কল রেকর্ড খোলা হচ্ছে।');
      }
      if (RegExp(r'report|analytic|statistics|রিপোর্ট|বিশ্লেষণ', caseSensitive: false).hasMatch(raw)) {
        return _nav('admin_reports', 'Opening Analytics & Reports.', 'অ্যানালিটিক্স ও রিপোর্ট খোলা হচ্ছে।');
      }
      if (RegExp(r'doctor|ডাক্তার|চিকিৎসক', caseSensitive: false).hasMatch(raw)) {
        return _nav('admin_doctors', 'Opening Doctor Management.', 'ডাক্তার ম্যানেজমেন্ট খোলা হচ্ছে।');
      }
      if (RegExp(r'patient|রোগী', caseSensitive: false).hasMatch(raw)) {
        return _nav('admin_patients', 'Opening Patient Accounts.', 'রোগী তালিকা খোলা হচ্ছে।');
      }
      if (RegExp(r'appointment|booking|অ্যাপয়েন্টমেন্ট', caseSensitive: false).hasMatch(raw)) {
        return _nav('admin_appointments', 'Opening Appointments.', 'সকল অ্যাপয়েন্টমেন্ট খোলা হচ্ছে।');
      }
      if (RegExp(r'dashboard|overview|home|ড্যাশবোর্ড|ওভারভিউ', caseSensitive: false).hasMatch(raw)) {
        return _nav('dashboard', 'Opening Admin Dashboard.', 'অ্যাডমিন ড্যাশবোর্ড খোলা হচ্ছে।');
      }
    }

    if (role == 'doctor') {
      if (RegExp(r'schedule|routine|slot|availability|available\s+time|leave\s+date|শিডিউল|সময়সূচী', caseSensitive: false).hasMatch(raw)) {
        return _nav('schedule', 'Opening your weekly schedule.', 'আপনার সাপ্তাহিক সময়সূচী খোলা হচ্ছে।');
      }
      if (RegExp(r'calendar|ক্যালেন্ডার', caseSensitive: false).hasMatch(raw)) {
        return _nav('calendar', 'Opening your Calendar.', 'আপনার ক্যালেন্ডার খোলা হচ্ছে।');
      }
      if (RegExp(r'patient|রোগী', caseSensitive: false).hasMatch(raw)) {
        return _nav('patients', 'Opening your Patients.', 'আপনার রোগীদের তালিকা খোলা হচ্ছে।');
      }
      if (RegExp(r'appointment|booking|consultation|অ্যাপয়েন্টমেন্ট|পরামর্শ', caseSensitive: false).hasMatch(raw)) {
        return _nav('appointments', 'Opening Appointments.', 'অ্যাপয়েন্টমেন্ট তালিকা খোলা হচ্ছে।');
      }
      if (RegExp(r'notification|alert|নোটিফিকেশন|বিজ্ঞপ্তি', caseSensitive: false).hasMatch(raw)) {
        return _nav('notifications', 'Opening Notifications.', 'নোটিফিকেশন খোলা হচ্ছে।');
      }
      if (RegExp(
        r'profile|account|personal\s+info(?:rmation)?|my\s+details|update\s+(?:my\s+)?(?:info|details|fee|bio|phone)|edit\s+(?:my\s+)?(?:info|details|profile)|প্রোফাইল|অ্যাকাউন্ট|ব্যক্তিগত\s*তথ্য|তথ্য\s*আপডেট|পার্সোনাল\s*ইনফরমেশন',
        caseSensitive: false,
      ).hasMatch(raw)) {
        return _nav(
          'profile',
          'Opening your Profile so you can update your personal information.',
          'আপনার ব্যক্তিগত তথ্য আপডেট করার জন্য প্রোফাইল পেজ খোলা হচ্ছে।',
        );
      }
      if (RegExp(r'dashboard|overview|home|ড্যাশবোর্ড|ওভারভিউ', caseSensitive: false).hasMatch(raw)) {
        return _nav('dashboard', 'Opening Doctor Dashboard.', 'ডাক্তার ড্যাশবোর্ড খোলা হচ্ছে।');
      }
    }

    if (role == 'patient') {
      if (RegExp(
        r'medical\s*record|lab\s*report|blood\s*test|test\s*result|upload\s*(?:my\s*)?(?:report|lab|test|document)|prescription|health\s*history|allerg(?:y|ies)|chronic\s*condition|record|মেডিকেল\s*রেকর্ড|রিপোর্ট\s*আপলোড|রিপোর্ট|প্রেসক্রিপশন|অ্যালার্জি',
        caseSensitive: false,
      ).hasMatch(raw)) {
        return _nav('medical_records', 'Opening your Medical Records.', 'আপনার মেডিকেল রেকর্ড খোলা হচ্ছে।');
      }
      if (RegExp(r'appointment|booking|upcoming\s*visit|reschedule|join\s*(?:video\s*)?call|visit|অ্যাপয়েন্টমেন্ট|বুকিং|সাক্ষাৎ', caseSensitive: false).hasMatch(raw)) {
        return _nav('appointments', 'Opening your Appointments.', 'আপনার অ্যাপয়েন্টমেন্ট দেখানো হচ্ছে।');
      }
      if (RegExp(r'notification|alert|reminder|নোটিফিকেশন|বিজ্ঞপ্তি', caseSensitive: false).hasMatch(raw)) {
        return _nav('notifications', 'Opening Notifications.', 'নোটিফিকেশন খোলা হচ্ছে।');
      }
      if (RegExp(
        r'profile|account|settings|personal\s+info(?:rmation)?|my\s+info|my\s+details|update\s+(?:my\s+)?(?:info|details|phone|age|address|blood|name|password|profile)|edit\s+(?:my\s+)?(?:info|details|profile)|change\s+(?:my\s+)?(?:phone|address|age|blood\s*group|name|password)|emergency\s+contact|প্রোফাইল|অ্যাকাউন্ট|ব্যক্তিগত\s*তথ্য|তথ্য\s*আপডেট|পার্সোনাল\s*ইনফরমেশন|ঠিকানা|ফোন\s*নম্বর|রক্তের\s*গ্রুপ',
        caseSensitive: false,
      ).hasMatch(raw)) {
        return _nav(
          'profile',
          'Opening your Profile so you can update your personal information.',
          'আপনার ব্যক্তিগত তথ্য আপডেট করার জন্য প্রোফাইল পেজ খোলা হচ্ছে।',
        );
      }
      if (RegExp(r'find\s*doctor|doctor\s*list|doctors|book\s*a?\s*doctor|specialist|ডাক্তার\s*খুঁজ|ডাক্তার\s*তালিকা|ডাক্তার\s*দেখাও|ডক্টর\s*লিস্ট|ডক্টর\s*দেখাও', caseSensitive: false)
          .hasMatch(raw)) {
        return _nav('find_doctors', 'Opening Doctor Directory.', 'ডাক্তার তালিকা খোলা হচ্ছে।');
      }
      if (RegExp(r'dashboard|overview|home|ড্যাশবোর্ড|হোম', caseSensitive: false).hasMatch(raw)) {
        return _nav('dashboard', 'Opening Home.', 'হোম স্ক্রিন খোলা হচ্ছে।');
      }

      if (_symptomIndicators.any((s) => lower.contains(s)) &&
          !_doctorIntentTokens.any((t) => lower.contains(t))) {
        return VoiceCommandResult(
          action: 'ask_ai',
          target: 'ai_assistant',
          params: VoiceCommandParams(prompt: raw),
          confidence: 'medium',
          replyEn: 'Opening Cura AI to review your symptoms.',
          replyBn: 'আপনার উপসর্গ বিশ্লেষণের জন্য কিউরা এআই খোলা হচ্ছে।',
          source: 'local',
        );
      }
    }

    if (role == 'public') {
      if (RegExp(r'login|sign\s*in|লগইন|সাইন\s*ইন', caseSensitive: false).hasMatch(raw)) {
        return _nav('login', 'Opening Login screen.', 'লগইন স্ক্রিন খোলা হচ্ছে।');
      }
      if (RegExp(r'register|sign\s*up|create\s*account|রেজিস্টার|নতুন\s*অ্যাকাউন্ট', caseSensitive: false).hasMatch(raw)) {
        return _nav('register', 'Opening Registration.', 'রেজিস্ট্রেশন স্ক্রিন খোলা হচ্ছে।');
      }
      if (RegExp(r'home|welcome|হোম', caseSensitive: false).hasMatch(raw)) {
        return _nav('home', 'Going to Welcome screen.', 'হোম স্ক্রিনে যাওয়া হচ্ছে।');
      }
    }

    return null;
  }
}
