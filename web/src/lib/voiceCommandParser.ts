import { CANONICAL_SPECIALTIES } from '../constants/specialties'
import type { VoiceCommandResult, VoiceRole, VoiceTarget } from '../types/voice'

export const ROLE_ALLOWED_TARGETS: Record<VoiceRole, ReadonlySet<VoiceTarget>> = {
  public: new Set(['home', 'doctors', 'about', 'faq', 'login', 'register']),
  patient: new Set([
    'dashboard',
    'find_doctors',
    'appointments',
    'ai_assistant',
    'medical_records',
    'notifications',
    'profile',
  ]),
  doctor: new Set([
    'dashboard',
    'schedule',
    'appointments',
    'patients',
    'consultations',
    'notifications',
    'profile',
  ]),
  admin: new Set([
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
  ]),
}

const EMERGENCY_PHRASES: readonly string[] = [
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
  'emergency 999',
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
]

const SPECIALTY_KEYWORDS: Array<{ canonical: string; nameBn: string; keywords: string[] }> = [
  {
    canonical: 'Cardiology',
    nameBn: 'হৃদরোগ (কার্ডিওলজি)',
    keywords: ['cardiolog', 'heart doctor', 'heart specialist', 'heart', 'হৃদরোগ', 'কার্ডিওলজি', 'হার্ট'],
  },
  {
    canonical: 'Dermatology',
    nameBn: 'চর্ম ও ত্বক রোগ (ডার্মাটোলজি)',
    keywords: ['dermatolog', 'skin doctor', 'skin specialist', 'skin', 'acne', 'eczema', 'চর্ম', 'ত্বক', 'ডার্মাটোলজি'],
  },
  {
    canonical: 'Urology',
    nameBn: 'ইউরোলজি',
    keywords: ['urolog', 'urinary', 'prostate', 'ইউরোলজি'],
  },
  {
    canonical: 'Neurology',
    nameBn: 'স্নায়ুরোগ (নিউরোলজি)',
    keywords: ['neurolog', 'brain doctor', 'nerve', 'migraine doctor', 'স্নায়ু', 'নিউরোলজি'],
  },
  {
    canonical: 'Orthopedics',
    nameBn: 'অর্থোপেডিক্স ও হাড়ের রোগ',
    keywords: ['orthoped', 'bone doctor', 'joint doctor', 'spine', 'হাড়', 'অর্থোপেডিক্স'],
  },
  {
    canonical: 'Gynecology & Obstetrics',
    nameBn: 'স্ত্রীরোগ ও প্রসূতিবিদ্যা',
    keywords: ['gynecolog', 'obstetric', 'gynae', 'ob-gyn', 'obgyn', 'women doctor', 'pregnancy doctor', 'স্ত্রীরোগ', 'প্রসূতি', 'গাইনি'],
  },
  {
    canonical: 'Pediatrics',
    nameBn: 'শিশু রোগ (পেডিয়াট্রিক্স)',
    keywords: ['pediatric', 'child doctor', 'baby doctor', 'kids doctor', 'শিশু', 'বাচ্চা', 'পেডিয়াট্রিক্স'],
  },
  {
    canonical: 'Ophthalmology',
    nameBn: 'চক্ষু রোগ (অফথালমোলজি)',
    keywords: ['ophthalmolog', 'eye doctor', 'eye specialist', 'vision doctor', 'চক্ষু', 'চোখ', 'অফথালমোলজি'],
  },
  {
    canonical: 'ENT (Otolaryngology)',
    nameBn: 'নাক, কান ও গলা (ইএনটি)',
    keywords: ['otolaryngolog', 'ent doctor', 'ent specialist', 'ent ', 'ear nose throat', 'নাক কান গলা', 'নাক, কান', 'ইএনটি'],
  },
  {
    canonical: 'Gastroenterology',
    nameBn: 'পরিপাকতন্ত্র (গ্যাস্ট্রোএন্টারোলজি)',
    keywords: ['gastroenterol', 'gastro', 'stomach doctor', 'digestive', 'liver doctor', 'পরিপাকতন্ত্র', 'গ্যাস্ট্রো', 'পেটের ডাক্তার'],
  },
  {
    canonical: 'Endocrinology',
    nameBn: 'হরমোন ও ডায়াবেটিস (এন্ডোক্রাইনোলজি)',
    keywords: ['endocrinolog', 'diabetes doctor', 'thyroid doctor', 'hormone', 'ডায়াবেটিস', 'হরমোন', 'এন্ডোক্রাইনোলজি'],
  },
  {
    canonical: 'Nephrology',
    nameBn: 'কিডনি রোগ (নেফ্রোলজি)',
    keywords: ['nephrolog', 'kidney doctor', 'kidney specialist', 'কিডনি', 'নেফ্রোলজি'],
  },
  {
    canonical: 'Pulmonology',
    nameBn: 'বক্ষব্যাধি ও শ্বাসতন্ত্র (পালমোনোলজি)',
    keywords: ['pulmonolog', 'lung doctor', 'chest specialist', 'asthma doctor', 'বক্ষব্যাধি', 'শ্বাসতন্ত্র', 'পালমোনোলজি'],
  },
  {
    canonical: 'Psychiatry',
    nameBn: 'মানসিক স্বাস্থ্য (সাইকিয়াট্রি)',
    keywords: ['psychiatr', 'psycholog', 'mental health', 'therapist', 'মানসিক', 'সাইকিয়াট্রি'],
  },
  {
    canonical: 'Oncology',
    nameBn: 'ক্যান্সার চিকিৎসা (অনকোলজি)',
    keywords: ['oncolog', 'cancer doctor', 'cancer specialist', 'ক্যান্সার', 'অনকোলজি'],
  },
  {
    canonical: 'Dentistry',
    nameBn: 'দন্ত চিকিৎসা (ডেন্টিস্ট্রি)',
    keywords: ['dentist', 'dentistry', 'dental', 'tooth doctor', 'দাঁত', 'দন্ত', 'ডেন্টিস্ট্রি'],
  },
  {
    canonical: 'General Medicine',
    nameBn: 'সাধারণ চিকিৎসা (জেনারেল মেডিসিন)',
    keywords: ['general medicine', 'general physician', 'primary care', 'family medicine', 'সাধারণ চিকিৎসা', 'মেডিসিন ডাক্তার'],
  },
  {
    canonical: 'General Surgery',
    nameBn: 'সাধারণ সার্জারি',
    keywords: ['general surgery', 'surgeon', 'surgery doctor', 'সার্জারি', 'সার্জন'],
  },
  {
    canonical: 'Rheumatology',
    nameBn: 'বাত ও জয়েন্ট রোগ (রিউমাটোলজি)',
    keywords: ['rheumatolog', 'arthritis doctor', 'বাত', 'রিউমাটোলজি'],
  },
  {
    canonical: 'Radiology',
    nameBn: 'রেডিওলজি ও ইমেজিং',
    keywords: ['radiolog', 'imaging', 'x-ray doctor', 'রেডিওলজি'],
  },
]

const DOCTOR_SEARCH_INTENT_TOKENS = [
  'find',
  'search',
  'show',
  'book',
  'see',
  'need',
  'want',
  'looking for',
  'doctor',
  'specialist',
  'ডাক্তার',
  'চিকিৎসক',
  'বিশেষজ্ঞ',
  'খুঁজুন',
  'খোঁজ',
  'দেখাও',
  'বুক',
]

const SYMPTOM_AI_TRIGGER_TOKENS = [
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
  'check my symptom',
  'check symptom',
  'triage',
  'কিউরা এআই',
  'কিউরা',
  'এআই সহকারী',
  'মেডিকেল সহকারী',
  'স্বাস্থ্য সহকারী',
  'এআই চ্যাট',
  'উপসর্গ পরীক্ষা',
]

const SYMPTOM_INDICATORS = [
  'i have ',
  'i feel ',
  'feeling ',
  'suffering from ',
  'my symptom',
  'fever',
  'headache',
  'cough',
  'nausea',
  'vomiting',
  'dizziness',
  'burning',
  'acid reflux',
  'stomach pain',
  'back pain',
  'rash',
  'itching',
  'আমার জ্বর',
  'মাথাব্যথা',
  'কাশি',
  'বমি',
  'পেট ব্যথা',
  'জ্বালাপোড়া',
  'চুলকানি',
]

export function hasEmergencyPhrase(transcript: string): boolean {
  const lower = transcript.trim().toLowerCase()
  if (!lower) return false
  return EMERGENCY_PHRASES.some((phrase) => lower.includes(phrase))
}

function matchSpecialty(lower: string): { canonical: string; nameBn: string } | null {
  for (const item of SPECIALTY_KEYWORDS) {
    if (item.keywords.some((kw) => lower.includes(kw))) {
      return { canonical: item.canonical, nameBn: item.nameBn }
    }
  }
  for (const spec of CANONICAL_SPECIALTIES) {
    if (lower.includes(spec.name.toLowerCase()) || lower.includes(spec.nameBn.toLowerCase())) {
      return { canonical: spec.name, nameBn: spec.nameBn }
    }
  }
  return null
}

function extractDoctorNameQuery(raw: string): string | null {
  const patterns = [
    /(?:find|search|look for|show|book)\s+(?:dr\.?|doctor)\s+([a-zA-Z\u0980-\u09FF][\w\s.\u0980-\u09FF-]{1,40})/i,
    /(?:^|\s)(?:dr\.?|doctor)\s+([a-zA-Z\u0980-\u09FF][\w\s.\u0980-\u09FF-]{1,40})/i,
    /ডাক্তার\s+([\u0980-\u09FFa-zA-Z][\u0980-\u09FFa-zA-Z\s.-]{1,40}?)(?:\s+(?:খুঁজুন|খোঁজ|দেখাও|বুক))?$/i,
  ]

  const stopWords = new Set([
    'for',
    'near',
    'in',
    'list',
    'directory',
    'page',
    'specialist',
    'online',
    'available',
    'খুঁজুন',
    'দেখাও',
    'তালিকা',
    'বুক',
    'অ্যাপয়েন্টমেন্ট',
  ])

  for (const pattern of patterns) {
    const match = raw.match(pattern)
    if (!match?.[1]) continue
    const candidate = match[1].trim().replace(/[?.!,]+$/, '')
    const firstWord = candidate.split(/\s+/)[0]?.toLowerCase() || ''
    if (candidate.length < 2 || stopWords.has(firstWord)) continue
    if (matchSpecialty(candidate.toLowerCase())) continue
    return candidate
  }

  return null
}

function buildNavResult(
  target: VoiceTarget,
  replyEn: string,
  replyBn: string
): VoiceCommandResult {
  return {
    action: 'navigate',
    target,
    params: {},
    confidence: 'high',
    reply_en: replyEn,
    reply_bn: replyBn,
    requires_confirmation: false,
    source: 'local',
  }
}

export function resolveWebRouteForVoiceResult(
  result: VoiceCommandResult,
  role: VoiceRole
): string | null {
  if (result.action === 'find_doctors') {
    const base = role === 'patient' ? '/patient/find-doctors' : role === 'public' ? '/doctors' : null
    if (!base) return null
    const params = new URLSearchParams()
    if (result.params.specialty) params.set('specialty', result.params.specialty)
    if (result.params.query) params.set('q', result.params.query)
    const qs = params.toString()
    return qs ? `${base}?${qs}` : base
  }

  if (result.action === 'ask_ai') {
    if (role !== 'patient') return null
    const prompt = result.params.prompt?.trim()
    return prompt
      ? `/patient/ai-assistant?prompt=${encodeURIComponent(prompt)}`
      : '/patient/ai-assistant'
  }

  if (result.action !== 'navigate' || !result.target) return null
  if (!ROLE_ALLOWED_TARGETS[role].has(result.target)) return null

  const routeMap: Record<VoiceRole, Partial<Record<VoiceTarget, string>>> = {
    public: {
      home: '/',
      doctors: '/doctors',
      about: '/about',
      faq: '/faq',
      login: '/login',
      register: '/register',
    },
    patient: {
      dashboard: '/patient/dashboard',
      find_doctors: '/patient/find-doctors',
      appointments: '/patient/appointments',
      ai_assistant: '/patient/ai-assistant',
      medical_records: '/patient/medical-records',
      notifications: '/patient/notifications',
      profile: '/patient/profile',
    },
    doctor: {
      dashboard: '/doctor/dashboard',
      schedule: '/doctor/schedule',
      appointments: '/doctor/appointments',
      patients: '/doctor/patients',
      consultations: '/doctor/consultations',
      notifications: '/doctor/notifications',
      profile: '/doctor/profile',
    },
    admin: {
      dashboard: '/admin/dashboard',
      admin_doctors: '/admin/doctors',
      admin_patients: '/admin/patients',
      admin_appointments: '/admin/appointments',
      admin_transactions: '/admin/transactions',
      admin_reviews: '/admin/reviews',
      admin_audit: '/admin/audit',
      admin_security: '/admin/security',
      admin_records: '/admin/records',
      admin_reports: '/admin/reports',
    },
  }

  return routeMap[role][result.target] ?? null
}

/** Strip leading/trailing punctuation including Bangla dari ('।'). */
function stripVoicePunctuation(text: string): string {
  return text.replace(/^[\s.,!?।;:"'()]+|[\s.,!?।;:"'()]+$/g, '').trim()
}

function buildReplyResult(replyEn: string, replyBn: string): VoiceCommandResult {
  return {
    action: 'reply',
    target: null,
    params: {},
    confidence: 'high',
    reply_en: replyEn,
    reply_bn: replyBn,
    requires_confirmation: false,
    source: 'local',
  }
}

/**
 * Zero-latency local bilingual (EN + BN + Banglish) voice command parser.
 * Returns null for complex/ambiguous sentences so the UI can fall back to FastAPI POST /voice-command.
 */
export function parseVoiceCommandLocally(
  transcript: string,
  role: VoiceRole
): VoiceCommandResult | null {
  const raw = stripVoicePunctuation(transcript)
  const lower = raw.toLowerCase()
  if (!lower) return null

  // 0. Conversational greetings, help & thanks -> always respond warmly
  if (
    /^(?:hi|hello|hey|good\s+(?:morning|afternoon|evening)|assalamu\s*alaikum|salam|হ্যালো|হাই|সালাম|আসসালামু\s*আলাইকুম|কেমন\s*আছেন|কেমন\s*আছো)$/i.test(
      raw
    )
  ) {
    return buildReplyResult(
      "Hello! I'm MeetDoc Voice Assistant. Tell me which page to open, which specialist you need, or describe your symptoms.",
      'আসসালামু আলাইকুম! আমি মিটডক ভয়েস সহকারী। বলুন — কোন পেজে যাবেন, কোন বিশেষজ্ঞ ডাক্তার খুঁজবেন, নাকি কিউরা এআই-কে উপসর্গ বলবেন?'
    )
  }

  if (
    /(?:what\s+can\s+you\s+do|how\s+to\s+use|who\s+are\s+you|help\s+me|তুমি\s*কে|তুমি\s*কী\s*করতে\s*পারো|কীভাবে\s*ব্যবহার|সাহায্য\s*করো)/i.test(
      raw
    )
  ) {
    return buildReplyResult(
      'You can ask me to open any page (like your profile, appointments, or medical records), find a specialist doctor, switch language/theme, or send symptoms to Cura AI.',
      'আপনি আমাকে যেকোনো পেজ খুলতে (যেমন প্রোফাইল, অ্যাপয়েন্টমেন্ট, মেডিকেল রেকর্ড), বিশেষজ্ঞ ডাক্তার খুঁজতে, ভাষা/থিম পরিবর্তন করতে বা কিউরা এআই-কে প্রশ্ন করতে বলতে পারেন।'
    )
  }

  if (/^(?:thanks|thank\s+you|thx|ধন্যবাদ|অসংখ্য\s*ধন্যবাদ)$/i.test(raw)) {
    return buildReplyResult(
      "You're welcome! Tap the mic anytime you need help on MeetDoc.",
      'স্বাগতম! মিটডকে যেকোনো প্রয়োজনে আবার মাইকে ট্যাপ করুন।'
    )
  }

  // 1. Emergency safety check (always highest priority)
  if (hasEmergencyPhrase(lower)) {
    return {
      action: 'emergency_alert',
      target: null,
      params: { prompt: raw },
      confidence: 'high',
      reply_en:
        'Emergency symptoms detected. Please call 999 or proceed to the nearest hospital emergency department immediately.',
      reply_bn:
        'জরুরি শারীরিক লক্ষণ শনাক্ত হয়েছে। অনুগ্রহ করে এখনই ৯৯৯ নম্বরে কল করুন অথবা নিকটস্থ হাসপাতালের জরুরি বিভাগে যান।',
      requires_confirmation: true,
      source: 'local',
    }
  }

  // 2. UI Settings (language, theme, refresh, help)
  if (
    /(?:switch|change|set).*(?:bangla|bengali)|(?:বাংলা\s*কর|বাংলা\s*ভাষা|বাংলায়)/i.test(raw) ||
    lower === 'bangla' ||
    lower === 'বাংলা'
  ) {
    return {
      action: 'set_language',
      target: null,
      params: { language: 'bn' },
      confidence: 'high',
      reply_en: 'Switched language to Bangla.',
      reply_bn: 'বাংলা ভাষা চালু করা হয়েছে।',
      requires_confirmation: false,
      source: 'local',
    }
  }

  if (
    /(?:switch|change|set).*(?:english)|(?:ইংরেজি\s*কর|ইংরেজি\s*ভাষা|ইংলিশ)/i.test(raw) ||
    lower === 'english' ||
    lower === 'ইংরেজি'
  ) {
    return {
      action: 'set_language',
      target: null,
      params: { language: 'en' },
      confidence: 'high',
      reply_en: 'Switched language to English.',
      reply_bn: 'ইংরেজি ভাষা চালু করা হয়েছে।',
      requires_confirmation: false,
      source: 'local',
    }
  }

  if (/(?:dark\s*mode|night\s*mode|ডার্ক\s*মোড|কালো\s*থিম)/i.test(raw)) {
    return {
      action: 'set_theme',
      target: null,
      params: { theme: 'dark' },
      confidence: 'high',
      reply_en: 'Dark mode enabled.',
      reply_bn: 'ডার্ক মোড চালু করা হয়েছে।',
      requires_confirmation: false,
      source: 'local',
    }
  }

  if (/(?:light\s*mode|day\s*mode|লাইট\s*মোড|সাদা\s*থিম)/i.test(raw)) {
    return {
      action: 'set_theme',
      target: null,
      params: { theme: 'light' },
      confidence: 'high',
      reply_en: 'Light mode enabled.',
      reply_bn: 'লাইট মোড চালু করা হয়েছে।',
      requires_confirmation: false,
      source: 'local',
    }
  }

  if (/(?:refresh|reload|sync\s*data|রিফ্রেশ|ডেটা\s*রিফ্রেশ|পুনরায়\s*লোড)/i.test(raw)) {
    return {
      action: 'refresh',
      target: null,
      params: {},
      confidence: 'high',
      reply_en: 'Refreshing MeetDoc data.',
      reply_bn: 'ডেটা রিফ্রেশ করা হচ্ছে।',
      requires_confirmation: false,
      source: 'local',
    }
  }

  // 3. Explicit Cura AI / Symptom Triage Handoff (Patient role)
  const explicitAiTrigger = SYMPTOM_AI_TRIGGER_TOKENS.some((tok) => lower.includes(tok))
  if (explicitAiTrigger && role === 'patient') {
    const isPureNavigation =
      /^(?:bring|take|go|open|show|navigate|launch|switch)\b/i.test(raw) &&
      !/(?:about|for|that|symptom|pain|fever|headache|cough|rash|problem)/i.test(raw)
    const cleanedPrompt = isPureNavigation
      ? ''
      : raw
          .replace(
            /^(?:bring\s+me\s+to|take\s+me\s+to|open|go\s+to|launch|ask|tell)?\s*(?:the\s+)?(?:cura\s*ai|curaai|ai\s*medical\s*assistant|ai\s*assistant|medical\s*assistant|health\s*assistant|ai\s*doctor|ai\s*chat|chatbot|symptom\s*checker|কিউরা\s*এআই|এআই\s*সহকারী|মেডিকেল\s*সহকারী|স্বাস্থ্য\s*সহকারী)\s*(?:about|that|to)?\s*/i,
            ''
          )
          .trim()
    return {
      action: 'ask_ai',
      target: 'ai_assistant',
      params: { prompt: cleanedPrompt.length >= 4 ? cleanedPrompt : null },
      confidence: 'high',
      reply_en: cleanedPrompt
        ? 'Opening Cura AI with your symptoms.'
        : 'Opening Cura AI medical assistant.',
      reply_bn: cleanedPrompt
        ? 'আপনার উপসর্গ নিয়ে কিউরা এআই খোলা হচ্ছে।'
        : 'কিউরা এআই মেডিকেল সহকারী খোলা হচ্ছে।',
      requires_confirmation: false,
      source: 'local',
    }
  }

  // 4. Doctor Search by Specialty or Doctor Name (Patient & Public roles)
  if (role === 'patient' || role === 'public') {
    const matchedSpec = matchSpecialty(lower)
    const hasDoctorIntent = DOCTOR_SEARCH_INTENT_TOKENS.some((tok) => lower.includes(tok))
    const wordCount = raw.split(/\s+/).length

    if (matchedSpec && (hasDoctorIntent || wordCount <= 3)) {
      return {
        action: 'find_doctors',
        target: role === 'patient' ? 'find_doctors' : 'doctors',
        params: { specialty: matchedSpec.canonical },
        confidence: 'high',
        reply_en: `Showing ${matchedSpec.canonical} doctors.`,
        reply_bn: `${matchedSpec.nameBn} বিশেষজ্ঞ ডাক্তারদের তালিকা দেখানো হচ্ছে।`,
        requires_confirmation: false,
        source: 'local',
      }
    }

    const doctorName = extractDoctorNameQuery(raw)
    if (doctorName) {
      return {
        action: 'find_doctors',
        target: role === 'patient' ? 'find_doctors' : 'doctors',
        params: { query: doctorName },
        confidence: 'high',
        reply_en: `Searching for Doctor ${doctorName}.`,
        reply_bn: `ডাক্তার ${doctorName} অনুসন্ধান করা হচ্ছে।`,
        requires_confirmation: false,
        source: 'local',
      }
    }
  }

  // 5. Role-specific direct page navigation
  const allowed = ROLE_ALLOWED_TARGETS[role]

  if (role === 'admin') {
    if (/(?:financial|ledger|transaction|payment|revenue|refund|money|লেনদেন|আর্থিক|পেমেন্ট|রিফান্ড)/i.test(raw)) {
      return buildNavResult('admin_transactions', 'Opening Financial Ledger.', 'আর্থিক লেজার খোলা হচ্ছে।')
    }
    if (/(?:review|dispute|rating|complaint|রিভিউ|অভিযোগ)/i.test(raw)) {
      return buildNavResult('admin_reviews', 'Opening Reviews and Disputes.', 'রিভিউ ও অভিযোগ সেকশন খোলা হচ্ছে।')
    }
    if (/(?:ip\s*monitor|threat\s*monitor|block\s*ip|blocked\s*ip|suspicious|security\s*monitor|আইপি\s*মনিটর|হুমকি|ব্লক\s*আইপি)/i.test(raw)) {
      return buildNavResult(
        'admin_security',
        'Opening Live IP and Threat Security Monitor.',
        'লাইভ IP ও নিরাপত্তা হুমকি মনিটর খোলা হচ্ছে।'
      )
    }
    if (/(?:audit|telemetry|security|session|log|অডিট|সিকিউরিটি)/i.test(raw)) {
      return buildNavResult('admin_audit', 'Opening Audit and Sessions.', 'অডিট ও সেশন মনিটর খোলা হচ্ছে।')
    }
    if (/(?:call\s*record|screenshot|কল\s*রেকর্ড|স্ক্রিনশট)/i.test(raw)) {
      return buildNavResult('admin_records', 'Opening Call Records.', 'কল রেকর্ড খোলা হচ্ছে।')
    }
    if (/(?:report|analytic|statistics|stats|রিপোর্ট|বিশ্লেষণ)/i.test(raw)) {
      return buildNavResult('admin_reports', 'Opening Analytics and Reports.', 'অ্যানালিটিক্স ও রিপোর্ট খোলা হচ্ছে।')
    }
    if (/(?:doctor|approve\s+doctor|pending\s+doctor|ডাক্তার|ডক্টর|চিকিৎসক)/i.test(raw)) {
      return buildNavResult('admin_doctors', 'Opening Doctor Management.', 'ডাক্তার ম্যানেজমেন্ট খোলা হচ্ছে।')
    }
    if (/(?:patient|রোগী)/i.test(raw)) {
      return buildNavResult('admin_patients', 'Opening Patient Management.', 'রোগী ম্যানেজমেন্ট খোলা হচ্ছে।')
    }
    if (/(?:appointment|booking|অ্যাপয়েন্টমেন্ট)/i.test(raw)) {
      return buildNavResult('admin_appointments', 'Opening All Appointments.', 'সকল অ্যাপয়েন্টমেন্ট খোলা হচ্ছে।')
    }
    if (/(?:dashboard|overview|home|ড্যাশবোর্ড|ওভারভিউ)/i.test(raw)) {
      return buildNavResult('dashboard', 'Opening Admin Dashboard.', 'অ্যাডমিন ড্যাশবোর্ড খোলা হচ্ছে।')
    }
  }

  if (role === 'doctor') {
    if (/(?:schedule|routine|slot|availability|available\s+time|leave\s+date|blackout|শিডিউল|সময়সূচী)/i.test(raw)) {
      return buildNavResult('schedule', 'Opening your weekly schedule.', 'আপনার সাপ্তাহিক সময়সূচী খোলা হচ্ছে।')
    }
    if (/(?:consultation|video\s*call|call\s*room|soap\s*note|পরামর্শ|ভিডিও\s*কল)/i.test(raw)) {
      return buildNavResult('consultations', 'Opening Consultations.', 'কনসালটেশন পেজ খোলা হচ্ছে।')
    }
    if (/(?:patient|রোগী)/i.test(raw)) {
      return buildNavResult('patients', 'Opening your patient list.', 'আপনার রোগীদের তালিকা খোলা হচ্ছে।')
    }
    if (/(?:appointment|booking|অ্যাপয়েন্টমেন্ট)/i.test(raw)) {
      return buildNavResult('appointments', 'Opening Appointments.', 'অ্যাপয়েন্টমেন্ট তালিকা খোলা হচ্ছে।')
    }
    if (/(?:notification|alert|নোটিফিকেশন|বিজ্ঞপ্তি)/i.test(raw)) {
      return buildNavResult('notifications', 'Opening Notifications.', 'নোটিফিকেশন খোলা হচ্ছে।')
    }
    if (
      /(?:profile|account|personal\s+info(?:rmation)?|my\s+details|update\s+(?:my\s+)?(?:info|details|fee|bio|phone)|edit\s+(?:my\s+)?(?:info|details|profile)|প্রোফাইল|অ্যাকাউন্ট|ব্যক্তিগত\s*তথ্য|তথ্য\s*আপডেট|পার্সোনাল\s*ইনফরমেশন)/i.test(
        raw
      )
    ) {
      return buildNavResult(
        'profile',
        'Opening your Doctor Profile so you can update your personal details.',
        'আপনার ব্যক্তিগত তথ্য আপডেট করার জন্য প্রোফাইল পেজ খোলা হচ্ছে।'
      )
    }
    if (/(?:dashboard|overview|home|ড্যাশবোর্ড|ওভারভিউ)/i.test(raw)) {
      return buildNavResult('dashboard', 'Opening Doctor Dashboard.', 'ডাক্তার ড্যাশবোর্ড খোলা হচ্ছে।')
    }
  }

  if (role === 'patient') {
    if (
      /(?:medical\s*record|lab\s*report|blood\s*test|test\s*result|upload\s*(?:my\s*)?(?:report|lab|test|document)|prescription|health\s*record|health\s*history|allerg(?:y|ies)|chronic\s*condition|vault|মেডিকেল\s*রেকর্ড|রিপোর্ট\s*আপলোড|রিপোর্ট|প্রেসক্রিপশন|অ্যালার্জি)/i.test(
        raw
      )
    ) {
      return buildNavResult('medical_records', 'Opening your Medical Records.', 'আপনার মেডিকেল রেকর্ড খোলা হচ্ছে।')
    }
    if (/(?:appointment|booking|upcoming\s*visit|reschedule|join\s*(?:video\s*)?call|visit|অ্যাপয়েন্টমেন্ট|বুকিং|সাক্ষাৎ|কলে\s*যোগ)/i.test(raw)) {
      return buildNavResult('appointments', 'Opening your Appointments.', 'আপনার অ্যাপয়েন্টমেন্ট দেখানো হচ্ছে।')
    }
    if (/(?:notification|alert|reminder|নোটিফিকেশন|বিজ্ঞপ্তি)/i.test(raw)) {
      return buildNavResult('notifications', 'Opening Notifications.', 'নোটিফিকেশন খোলা হচ্ছে।')
    }
    if (
      /(?:profile|account|settings|personal\s+info(?:rmation)?|my\s+info|my\s+details|update\s+(?:my\s+)?(?:info|details|phone|age|address|blood|name|password|profile)|edit\s+(?:my\s+)?(?:info|details|profile)|change\s+(?:my\s+)?(?:phone|address|age|blood\s*group|name|password)|emergency\s+contact|প্রোফাইল|অ্যাকাউন্ট|ব্যক্তিগত\s*তথ্য|তথ্য\s*আপডেট|পার্সোনাল\s*ইনফরমেশন|ঠিকানা|ফোন\s*নম্বর|রক্তের\s*গ্রুপ)/i.test(
        raw
      )
    ) {
      return buildNavResult(
        'profile',
        'Opening your Profile so you can update your personal information.',
        'আপনার ব্যক্তিগত তথ্য আপডেট করার জন্য প্রোফাইল পেজ খোলা হচ্ছে।'
      )
    }
    if (/(?:find\s*doctor|doctor\s*list|doctors|book\s*a?\s*doctor|specialist|ডাক্তার\s*খুঁজ|ডাক্তার\s*তালিকা|ডাক্তার\s*দেখাও|ডক্টর\s*লিস্ট|ডক্টর\s*দেখাও)/i.test(raw)) {
      return buildNavResult('find_doctors', 'Opening Find Doctors.', 'ডাক্তার খোঁজার পেজ খোলা হচ্ছে।')
    }
    if (/(?:dashboard|overview|home|ড্যাশবোর্ড|ওভারভিউ|হোম)/i.test(raw)) {
      return buildNavResult('dashboard', 'Opening Patient Dashboard.', 'রোগী ড্যাশবোর্ড খোলা হচ্ছে।')
    }

    // Symptom sentence without explicit doctor request -> Cura AI handoff
    if (SYMPTOM_INDICATORS.some((ind) => lower.includes(ind)) && !DOCTOR_SEARCH_INTENT_TOKENS.some((tok) => lower.includes(tok))) {
      return {
        action: 'ask_ai',
        target: 'ai_assistant',
        params: { prompt: raw },
        confidence: 'medium',
        reply_en: 'Opening Cura AI to review your symptoms.',
        reply_bn: 'আপনার উপসর্গ বিশ্লেষণের জন্য কিউরা এআই খোলা হচ্ছে।',
        requires_confirmation: false,
        source: 'local',
      }
    }
  }

  if (role === 'public') {
    if (/(?:login|sign\s*in|লগইন|সাইন\s*ইন)/i.test(raw) && allowed.has('login')) {
      return buildNavResult('login', 'Opening Login page.', 'লগইন পেজ খোলা হচ্ছে।')
    }
    if (/(?:register|sign\s*up|create\s*account|রেজিস্টার|নতুন\s*অ্যাকাউন্ট)/i.test(raw) && allowed.has('register')) {
      return buildNavResult('register', 'Opening Registration page.', 'রেজিস্ট্রেশন পেজ খোলা হচ্ছে।')
    }
    if (/(?:faq|help|question|প্রশ্ন|সাহায্য)/i.test(raw) && allowed.has('faq')) {
      return buildNavResult('faq', 'Opening FAQ page.', 'প্রশ্নোত্তর পেজ খোলা হচ্ছে।')
    }
    if (/(?:about|সম্পর্কে)/i.test(raw) && allowed.has('about')) {
      return buildNavResult('about', 'Opening About MeetDoc.', 'মিটডক সম্পর্কে পেজ খোলা হচ্ছে।')
    }
    if (/(?:doctor|specialist|ডাক্তার|চিকিৎসক)/i.test(raw) && allowed.has('doctors')) {
      return buildNavResult('doctors', 'Opening Doctor Directory.', 'ডাক্তার তালিকা খোলা হচ্ছে।')
    }
    if (/(?:home|হোম)/i.test(raw) && allowed.has('home')) {
      return buildNavResult('home', 'Going to Home page.', 'হোম পেজে যাওয়া হচ্ছে।')
    }
  }

  // Return null so the widget seamlessly calls FastAPI POST /voice-command for free-form natural language
  return null
}
