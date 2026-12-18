"""
Wispr-Flow-style audio transcription (Groq Whisper) and role-aware bilingual
voice command intent router for MeetDoc (English, Bangla, and Banglish).
"""

from __future__ import annotations

import base64
import binascii
import os
import re
from typing import Any, Callable, Dict, List, Optional, Set

from disease_specialties import SPECIALTIES
from llm.groq_client import get_client, is_groq_configured

MAX_AUDIO_BYTES = 10 * 1024 * 1024  # 10 MB safety cap

MIME_TO_EXTENSION: Dict[str, str] = {
    "audio/webm": "webm",
    "audio/webm;codecs=opus": "webm",
    "audio/ogg": "ogg",
    "audio/ogg;codecs=opus": "ogg",
    "audio/mp4": "m4a",
    "audio/m4a": "m4a",
    "audio/x-m4a": "m4a",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/flac": "flac",
}

CANONICAL_SPECIALTY_LIST: List[str] = list(SPECIALTIES.values())
CANONICAL_SPECIALTY_BY_LOWER: Dict[str, str] = {s.lower(): s for s in CANONICAL_SPECIALTY_LIST}

# Custom medical & platform vocabulary prompt passed to Whisper (Wispr-Flow style)
MEETDOC_WHISPER_PROMPT = (
    "MeetDoc telehealth voice command or medical symptoms in English, Bangla (বাংলা), or Banglish. "
    "Platform terms: MeetDoc, CuraAI, appointments, medical records, notifications, schedule, consultations, "
    "financial ledger, bKash, Bangla, English, dark mode, light mode. "
    "Specialties: " + ", ".join(CANONICAL_SPECIALTY_LIST) + ". "
    "বাংলা শব্দ: ডাক্তার, অ্যাপয়েন্টমেন্ট, মেডিকেল রেকর্ড, হৃদরোগ, চর্মরোগ, স্নায়ুরোগ, শিশু রোগ, "
    "স্ত্রীরোগ, চক্ষু, নাক কান গলা, গ্যাস্ট্রো, ডায়াবেটিস, কিডনি, মানসিক স্বাস্থ্য, কিউরা এআই।"
)

VALID_ACTIONS: Set[str] = {
    "navigate",
    "find_doctors",
    "ask_ai",
    "set_language",
    "set_theme",
    "refresh",
    "open_help",
    "reply",
    "emergency_alert",
    "unknown",
}

TARGET_DESCRIPTIONS: Dict[str, str] = {
    "home": "Public landing page",
    "doctors": "Public doctor directory (search/filter verified doctors by specialty or name)",
    "about": "About MeetDoc platform",
    "faq": "Frequently asked questions and help",
    "login": "Sign in to MeetDoc account",
    "register": "Create a new patient or doctor account",
    "dashboard": "Role overview dashboard with summary stats and upcoming schedule",
    "find_doctors": "Search, filter, and book doctors by specialty, fee, rating, or doctor name",
    "appointments": "View upcoming/past appointments, reschedule visits, or join video consultations",
    "ai_assistant": "Cura AI medical symptom triage chatbot and specialist recommender",
    "medical_records": "Medical vault to upload/view lab reports, blood tests, prescriptions, allergies, and chronic conditions",
    "notifications": "Inbox of appointment reminders, alerts, and system notifications",
    "profile": "Update personal information, full name, phone number, age, gender, blood group, address, emergency contact, avatar, bio, or consultation fee",
    "schedule": "Doctor weekly availability routine, time slots, and blackout/leave dates",
    "patients": "Doctor's list of patients and their shared clinical history",
    "consultations": "Doctor live video consultation room, clinical SOAP notes, and prescriptions",
    "admin_doctors": "Approve, reject, or review pending doctor applications and credentials",
    "admin_patients": "Manage patient accounts and account status",
    "admin_appointments": "Monitor all platform appointments",
    "admin_transactions": "Financial ledger, payments, bKash settlements, and refunds",
    "admin_reviews": "Moderate patient reviews and resolve disputes/complaints",
    "admin_audit": "Active session telemetry and security audit logs",
    "admin_security": "Live IP and Threat Monitor to view connected Web/Mobile IPs, detect suspicious activity, and block/unblock IPs immediately",
    "admin_records": "Call records and consultation screenshots",
    "admin_reports": "Platform analytics, revenue charts, and downloadable reports",
}

ROLE_ALLOWED_TARGETS: Dict[str, Set[str]] = {
    "public": {"home", "doctors", "about", "faq", "login", "register"},
    "patient": {
        "dashboard",
        "find_doctors",
        "appointments",
        "ai_assistant",
        "medical_records",
        "notifications",
        "profile",
    },
    "doctor": {
        "dashboard",
        "schedule",
        "appointments",
        "patients",
        "consultations",
        "notifications",
        "profile",
    },
    "admin": {
        "dashboard",
        "admin_doctors",
        "admin_patients",
        "admin_appointments",
        "admin_transactions",
        "admin_reviews",
        "admin_audit",
        "admin_security",
        "admin_records",
        "admin_reports",
    },
}

EMERGENCY_PHRASES_EN_BN: tuple[str, ...] = (
    "crushing chest pain",
    "severe chest pain",
    "heart attack",
    "cannot breathe",
    "can't breathe",
    "difficulty breathing",
    "choking",
    "face drooping",
    "arm weakness",
    "slurred speech",
    "stroke",
    "unconscious",
    "coughing up blood",
    "severe bleeding",
    "suicide",
    "kill myself",
    "বুকে তীব্র ব্যথা",
    "বুকে প্রচণ্ড ব্যথা",
    "বুকে ব্যথা",
    "হার্ট অ্যাটাক",
    "শ্বাস নিতে পারছি না",
    "তীব্র শ্বাসকষ্ট",
    "স্ট্রোক",
    "অজ্ঞান",
    "রক্তবমি",
    "অতিরিক্ত রক্তপাত",
)

# Common spoken aliases -> canonical MeetDoc specialty
SPECIALTY_ALIASES: Dict[str, str] = {
    "heart": "Cardiology",
    "cardiologist": "Cardiology",
    "cardiology": "Cardiology",
    "হৃদরোগ": "Cardiology",
    "হার্ট": "Cardiology",
    "skin": "Dermatology",
    "dermatologist": "Dermatology",
    "dermatology": "Dermatology",
    "rash": "Dermatology",
    "acne": "Dermatology",
    "eczema": "Dermatology",
    "চর্ম": "Dermatology",
    "ত্বক": "Dermatology",
    "urologist": "Urology",
    "urology": "Urology",
    "ইউরোলজি": "Urology",
    "brain": "Neurology",
    "neurologist": "Neurology",
    "neurology": "Neurology",
    "migraine": "Neurology",
    "স্নায়ু": "Neurology",
    "নিউরোলজি": "Neurology",
    "bone": "Orthopedics",
    "orthopedic": "Orthopedics",
    "orthopedics": "Orthopedics",
    "fracture": "Orthopedics",
    "হাড়": "Orthopedics",
    "অর্থোপেডিক্স": "Orthopedics",
    "gynecologist": "Gynecology & Obstetrics",
    "gynecology": "Gynecology & Obstetrics",
    "obstetrics": "Gynecology & Obstetrics",
    "pregnancy": "Gynecology & Obstetrics",
    "women": "Gynecology & Obstetrics",
    "স্ত্রীরোগ": "Gynecology & Obstetrics",
    "গাইনি": "Gynecology & Obstetrics",
    "child": "Pediatrics",
    "baby": "Pediatrics",
    "pediatrician": "Pediatrics",
    "pediatrics": "Pediatrics",
    "শিশু": "Pediatrics",
    "বাচ্চা": "Pediatrics",
    "eye": "Ophthalmology",
    "vision": "Ophthalmology",
    "ophthalmologist": "Ophthalmology",
    "ophthalmology": "Ophthalmology",
    "চক্ষু": "Ophthalmology",
    "চোখ": "Ophthalmology",
    "ent": "ENT (Otolaryngology)",
    "ear": "ENT (Otolaryngology)",
    "nose": "ENT (Otolaryngology)",
    "throat": "ENT (Otolaryngology)",
    "নাক কান গলা": "ENT (Otolaryngology)",
    "ইএনটি": "ENT (Otolaryngology)",
    "stomach": "Gastroenterology",
    "gastro": "Gastroenterology",
    "gastroenterologist": "Gastroenterology",
    "gastroenterology": "Gastroenterology",
    "acidity": "Gastroenterology",
    "gastritis": "Gastroenterology",
    "পেট": "Gastroenterology",
    "গ্যাস্ট্রো": "Gastroenterology",
    "diabetes": "Endocrinology",
    "thyroid": "Endocrinology",
    "hormone": "Endocrinology",
    "endocrinologist": "Endocrinology",
    "endocrinology": "Endocrinology",
    "ডায়াবেটিস": "Endocrinology",
    "হরমোন": "Endocrinology",
    "kidney": "Nephrology",
    "nephrologist": "Nephrology",
    "nephrology": "Nephrology",
    "কিডনি": "Nephrology",
    "lung": "Pulmonology",
    "asthma": "Pulmonology",
    "pulmonologist": "Pulmonology",
    "pulmonology": "Pulmonology",
    "বক্ষব্যাধি": "Pulmonology",
    "শ্বাসতন্ত্র": "Pulmonology",
    "mental": "Psychiatry",
    "psychiatrist": "Psychiatry",
    "psychologist": "Psychiatry",
    "psychiatry": "Psychiatry",
    "depression": "Psychiatry",
    "anxiety": "Psychiatry",
    "মানসিক": "Psychiatry",
    "cancer": "Oncology",
    "oncologist": "Oncology",
    "oncology": "Oncology",
    "ক্যান্সার": "Oncology",
    "tooth": "Dentistry",
    "teeth": "Dentistry",
    "dental": "Dentistry",
    "dentist": "Dentistry",
    "dentistry": "Dentistry",
    "দাঁত": "Dentistry",
    "দন্ত": "Dentistry",
    "general": "General Medicine",
    "general medicine": "General Medicine",
    "general physician": "General Medicine",
    "family medicine": "General Medicine",
    "medicine": "General Medicine",
    "সাধারণ চিকিৎসা": "General Medicine",
    "surgery": "General Surgery",
    "surgeon": "General Surgery",
    "সার্জারি": "General Surgery",
    "arthritis": "Rheumatology",
    "rheumatologist": "Rheumatology",
    "rheumatology": "Rheumatology",
    "বাত": "Rheumatology",
    "xray": "Radiology",
    "x-ray": "Radiology",
    "mri": "Radiology",
    "radiologist": "Radiology",
    "radiology": "Radiology",
    "রেডিওলজি": "Radiology",
}


def has_emergency_voice_phrase(text: str) -> bool:
    lower = (text or "").strip().lower()
    if not lower:
        return False
    return any(phrase in lower for phrase in EMERGENCY_PHRASES_EN_BN)


def normalize_canonical_specialty(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    lower = cleaned.lower()
    if lower in CANONICAL_SPECIALTY_BY_LOWER:
        return CANONICAL_SPECIALTY_BY_LOWER[lower]
    if lower in SPECIALTY_ALIASES:
        return SPECIALTY_ALIASES[lower]
    for alias, canonical in SPECIALTY_ALIASES.items():
        if alias in lower:
            return canonical
    return None


def clean_dictation_text(text: str) -> str:
    """Light deterministic Wispr-Flow-style cleanup (filler words & spacing without altering clinical facts)."""
    cleaned = (text or "").strip()
    if not cleaned:
        return ""
    # Remove isolated leading English filler sounds ("uh,", "um,", "err,")
    cleaned = re.sub(r"^(?:uh+|um+|erm+|hmm+)[,\s]+", "", cleaned, flags=re.IGNORECASE)
    # Collapse repeated whitespace
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    return cleaned


def transcribe_voice_audio(
    audio_base64: str,
    mime_type: str = "audio/webm",
    language: str = "en",
    mode: str = "command",
    groq_client_fn: Optional[Callable[[], Any]] = None,
) -> Dict[str, Any]:
    """
    Transcribe base64 audio using Groq Whisper (whisper-large-v3-turbo) with MeetDoc's
    bilingual medical vocabulary prompt.
    """
    raw_b64 = (audio_base64 or "").strip()
    if not raw_b64:
        raise ValueError("Audio payload cannot be empty.")

    if "," in raw_b64 and raw_b64.lower().startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1].strip()

    try:
        audio_bytes = base64.b64decode(raw_b64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("Invalid base64 audio payload.") from exc

    if not audio_bytes:
        raise ValueError("Decoded audio payload is empty.")
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise ValueError("Audio clip exceeds the 10 MB maximum size limit.")

    if groq_client_fn is None:
        if not is_groq_configured():
            raise ValueError(
                "GROQ_API_KEY is not configured for Whisper transcription. "
                "Add GROQ_API_KEY in backend/.env or use browser/device speech recognition."
            )
        client = get_client()
    else:
        client = groq_client_fn()

    normalized_mime = (mime_type or "audio/webm").split(";")[0].strip().lower()
    ext = MIME_TO_EXTENSION.get(mime_type.lower().strip()) or MIME_TO_EXTENSION.get(normalized_mime) or "webm"
    filename = f"meetdoc_voice.{ext}"
    model = (os.getenv("GROQ_WHISPER_MODEL") or "whisper-large-v3-turbo").strip() or "whisper-large-v3-turbo"

    kwargs: Dict[str, Any] = {
        "file": (filename, audio_bytes, normalized_mime or "audio/webm"),
        "model": model,
        "prompt": MEETDOC_WHISPER_PROMPT,
        "response_format": "json",
        "temperature": 0.0,
    }
    # Let Whisper auto-detect English / Bangla / Banglish unless user explicitly uses English-only dictation
    # Passing no hard language lock handles Banglish code-switching dramatically better.
    response = client.audio.transcriptions.create(**kwargs)

    raw_text = getattr(response, "text", None)
    if raw_text is None and isinstance(response, dict):
        raw_text = response.get("text", "")
    transcript = clean_dictation_text(str(raw_text or ""))

    return {
        "status": "ok",
        "transcript": transcript,
        "provider": "groq_whisper",
        "model": model,
        "language": language if language in {"en", "bn"} else "en",
        "mode": mode,
    }


def _default_bilingual_reply(
    action: str,
    target: Optional[str],
    params: Dict[str, Any],
) -> tuple[str, str]:
    if action == "emergency_alert":
        return (
            "Emergency symptoms detected. Please call 999 or go to the nearest hospital emergency department immediately.",
            "জরুরি শারীরিক লক্ষণ শনাক্ত হয়েছে। অনুগ্রহ করে এখনই ৯৯৯ নম্বরে কল করুন অথবা নিকটস্থ হাসপাতালের জরুরি বিভাগে যান।",
        )
    if action == "find_doctors":
        spec = params.get("specialty")
        query = params.get("query")
        if spec:
            return (f"Showing {spec} doctors.", f"{spec} বিশেষজ্ঞ ডাক্তারদের তালিকা দেখানো হচ্ছে।")
        if query:
            return (f"Searching doctors for {query}.", f"{query} অনুসন্ধান করা হচ্ছে।")
        return ("Opening the doctor directory.", "ডাক্তার তালিকা খোলা হচ্ছে।")
    if action == "ask_ai":
        return ("Opening Cura AI with your health question.", "আপনার প্রশ্নের সাথে কিউরা এআই খোলা হচ্ছে।")
    if action == "set_language":
        if params.get("language") == "bn":
            return ("Switched language to Bangla.", "বাংলা ভাষা চালু করা হয়েছে।")
        return ("Switched language to English.", "ইংরেজি ভাষা চালু করা হয়েছে।")
    if action == "set_theme":
        if params.get("theme") == "dark":
            return ("Dark mode enabled.", "ডার্ক মোড চালু করা হয়েছে।")
        return ("Light mode enabled.", "লাইট মোড চালু করা হয়েছে।")
    if action == "refresh":
        return ("Refreshing MeetDoc data.", "ডেটা রিফ্রেশ করা হচ্ছে।")
    if action == "navigate" and target:
        pretty = target.replace("admin_", "").replace("_", " ").title()
        return (f"Opening {pretty}.", f"{pretty} পেজ খোলা হচ্ছে।")
    return (
        "I didn't catch a matching command. Try saying 'Find a cardiologist', 'Open appointments', or 'Ask Cura AI'.",
        "কমান্ডটি বোঝা যায়নি। বলুন 'অ্যাপয়েন্টমেন্ট দেখাও', 'হৃদরোগের ডাক্তার খুঁজুন' বা 'কিউরা এআই খোলো'।",
    )


def _strip_voice_punctuation(text: str) -> str:
    """Strip whitespace and trailing English/Bangla punctuation (including Bangla dari '।')."""
    return re.sub(r"^[\s.,!?।;:\"'()]+|[\s.,!?।;:\"'()]+$", "", text or "").strip()


def _match_deterministic_backend_intent(
    clean_text: str,
    role: str,
    allowed_targets: Set[str],
) -> Optional[Dict[str, Any]]:
    """Fast deterministic greeting/help + natural task-description fallback (zero LLM latency)."""
    stripped = _strip_voice_punctuation(clean_text)
    lower = stripped.lower()
    if not lower:
        return None

    # 1. Greetings & conversational check-ins -> warm 'reply'
    if re.fullmatch(
        r"(?:hi|hello|hey|good\s+(?:morning|afternoon|evening)|assalamu\s*alaikum|salam|"
        r"হ্যালো|হাই|সালাম|আসসালামু\s*আলাইকুম|কেমন\s*আছেন|কেমন\s*আছো)",
        lower,
    ):
        return {
            "action": "reply",
            "target": None,
            "params": {},
            "confidence": "high",
            "reply_en": (
                "Hello! I'm MeetDoc Voice Assistant. Tell me which page to open, "
                "which specialist you need, or describe your symptoms."
            ),
            "reply_bn": (
                "আসসালামু আলাইকুম! আমি মিটডক ভয়েস সহকারী। বলুন — কোন পেজে যাবেন, "
                "কোন বিশেষজ্ঞ ডাক্তার খুঁজবেন, নাকি কিউরা এআই-কে উপসর্গ বলবেন?"
            ),
            "requires_confirmation": False,
            "source": "local",
        }

    # 2. Help / Capabilities
    if re.search(
        r"(?:what\s+can\s+you\s+do|how\s+to\s+use|who\s+are\s+you|help\s+me|"
        r"তুমি\s*কে|তুমি\s*কী\s*করতে\s*পারো|কীভাবে\s*ব্যবহার|সাহায্য\s*করো)",
        lower,
    ):
        return {
            "action": "reply",
            "target": None,
            "params": {},
            "confidence": "high",
            "reply_en": (
                "You can ask me to open any section (like your profile, appointments, or medical records), "
                "find a specialist doctor, switch language/theme, or send symptoms to Cura AI."
            ),
            "reply_bn": (
                "আপনি আমাকে যেকোনো পেজ খুলতে (যেমন প্রোফাইল, অ্যাপয়েন্টমেন্ট, মেডিকেল রেকর্ড), "
                "বিশেষজ্ঞ ডাক্তার খুঁজতে, ভাষা/থিম পরিবর্তন করতে বা কিউরা এআই-কে প্রশ্ন করতে বলতে পারেন।"
            ),
            "requires_confirmation": False,
            "source": "local",
        }

    # 3. Thanks
    if re.fullmatch(r"(?:thanks|thank\s+you|thx|ধন্যবাদ|অসংখ্য\s*ধন্যবাদ)", lower):
        return {
            "action": "reply",
            "target": None,
            "params": {},
            "confidence": "high",
            "reply_en": "You're welcome! Tap the mic anytime you need help on MeetDoc.",
            "reply_bn": "স্বাগতম! মিটডকে যেকোনো প্রয়োজনে আবার মাইকে ট্যাপ করুন।",
            "requires_confirmation": False,
            "source": "local",
        }

    # 4. Natural task-description fallback for profile / personal information
    if "profile" in allowed_targets and re.search(
        r"(?:personal\s+info(?:rmation)?|update\s+(?:my\s+)?(?:info|details|phone|age|address|blood|profile)|"
        r"edit\s+(?:my\s+)?(?:info|details|profile)|change\s+(?:my\s+)?(?:phone|address|age|blood\s*group|name|password)|"
        r"emergency\s+contact|ব্যক্তিগত\s*তথ্য|তথ্য\s*আপডেট|পার্সোনাল\s*ইনফরমেশন|প্রোফাইল\s*আপডেট)",
        lower,
    ):
        return {
            "action": "navigate",
            "target": "profile",
            "params": {},
            "confidence": "high",
            "reply_en": "Opening your Profile so you can update your personal information.",
            "reply_bn": "আপনার ব্যক্তিগত তথ্য আপডেট করার জন্য প্রোফাইল পেজ খোলা হচ্ছে।",
            "requires_confirmation": False,
            "source": "local",
        }

    # 5. Natural task-description fallback for medical records
    if "medical_records" in allowed_targets and re.search(
        r"(?:upload\s+(?:my\s+)?(?:report|lab|test|document)|blood\s+test|lab\s+report|test\s+result|"
        r"prescription|allerg(?:y|ies)|chronic\s+condition|health\s+history|রিপোর্ট\s*আপলোড|প্রেসক্রিপশন|অ্যালার্জি)",
        lower,
    ):
        return {
            "action": "navigate",
            "target": "medical_records",
            "params": {},
            "confidence": "high",
            "reply_en": "Opening your Medical Records vault.",
            "reply_bn": "আপনার মেডিকেল রেকর্ড পেজ খোলা হচ্ছে।",
            "requires_confirmation": False,
            "source": "local",
        }

    return None


def resolve_voice_command(
    transcript: str,
    role: str = "patient",
    language: str = "en",
    current_route: Optional[str] = None,
    llm_json_fn: Optional[Callable[..., Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """
    Resolve a free-form spoken transcript (English, Bangla, or Banglish) into a
    strictly role-validated canonical MeetDoc voice action.
    """
    clean_text = _strip_voice_punctuation(transcript)
    normalized_role = role if role in ROLE_ALLOWED_TARGETS else "public"
    allowed_targets = ROLE_ALLOWED_TARGETS[normalized_role]

    if not clean_text:
        reply_en, reply_bn = _default_bilingual_reply("unknown", None, {})
        return {
            "action": "unknown",
            "target": None,
            "params": {},
            "confidence": "low",
            "reply_en": reply_en,
            "reply_bn": reply_bn,
            "requires_confirmation": False,
            "source": "local",
        }

    # 1. Upfront emergency safety check (never wait for LLM)
    if has_emergency_voice_phrase(clean_text):
        reply_en, reply_bn = _default_bilingual_reply("emergency_alert", None, {})
        return {
            "action": "emergency_alert",
            "target": None,
            "params": {"prompt": clean_text},
            "confidence": "high",
            "reply_en": reply_en,
            "reply_bn": reply_bn,
            "requires_confirmation": True,
            "source": "local",
        }

    # 1.5 Instant deterministic conversational & task-intent check (zero LLM latency)
    deterministic = _match_deterministic_backend_intent(clean_text, normalized_role, allowed_targets)
    if deterministic is not None:
        return deterministic

    # 2. Structured fast-tier LLM classification
    if llm_json_fn is None:
        reply_en, reply_bn = _default_bilingual_reply("unknown", None, {})
        return {
            "action": "unknown",
            "target": None,
            "params": {},
            "confidence": "low",
            "reply_en": reply_en,
            "reply_bn": reply_bn,
            "requires_confirmation": False,
            "source": "local",
        }

    allowed_catalog = "\n".join(f"- {t}: {TARGET_DESCRIPTIONS.get(t, t)}" for t in sorted(allowed_targets))

    system_prompt = (
        "You are MeetDoc's friendly bilingual voice assistant and intent router. "
        "Convert the user's spoken request (English, Bangla, or Banglish) into a single JSON object. "
        "If the user describes a task (e.g. 'bring me where I update my personal information'), "
        "map it to the matching allowed page target ('profile'). "
        "If the user greets you or asks a general question about MeetDoc, use action='reply' and answer warmly. "
        "NEVER invent targets outside the allowed list for the user's role. "
        "NEVER trigger payments, cancellations, deletions, or sign-out actions. "
        "Output ONLY valid JSON."
    )

    user_prompt = (
        f"User role: {normalized_role}\n"
        f"Active UI language: {language}\n"
        f"Current route: {current_route or '/'}\n"
        f"Allowed navigation targets and what each page does:\n{allowed_catalog}\n"
        f"Canonical specialties: {CANONICAL_SPECIALTY_LIST}\n"
        f'User spoken transcript: "{clean_text}"\n\n'
        "Return JSON with exact keys:\n"
        "{\n"
        '  "action": "navigate" | "find_doctors" | "ask_ai" | "set_language" | "set_theme" | "refresh" | "reply" | "open_help" | "emergency_alert" | "unknown",\n'
        '  "target": string or null (MUST be in allowed navigation targets when action is navigate/find_doctors/ask_ai),\n'
        '  "params": {\n'
        '    "specialty": canonical specialty string or null,\n'
        '    "query": doctor name search string or null,\n'
        '    "prompt": patient symptom query string for Cura AI or null,\n'
        '    "language": "en" | "bn" | null,\n'
        '    "theme": "light" | "dark" | null\n'
        "  },\n"
        '  "confidence": "high" | "medium" | "low",\n'
        '  "reply_en": short 1-sentence helpful response in English,\n'
        '  "reply_bn": short 1-sentence helpful response in Bangla\n'
        "}\n"
        "Rules:\n"
        "- Match descriptive user goals to the right target (e.g. 'update personal info' -> target='profile', 'upload blood test' -> target='medical_records').\n"
        "- If a patient or public user describes a health need and asks for a doctor/specialist, use action='find_doctors' "
        "(target='find_doctors' for patient, 'doctors' for public) and pick the best canonical specialty.\n"
        "- If a patient describes symptoms or asks a medical question (and does NOT explicitly ask for a doctor list), "
        "use action='ask_ai', target='ai_assistant', and set params.prompt to the user's symptom description.\n"
        "- If the user greets you, thanks you, or asks a general question, use action='reply' with a friendly answer.\n"
        "- If the user asks for an admin or doctor screen not allowed for their role, return action='unknown' with a polite explanation.\n"
    )

    try:
        raw = llm_json_fn(user_prompt, system=system_prompt, max_tokens=320, tier="fast")
    except Exception as exc:
        print(f"Voice command LLM fallback error: {repr(exc)}")
        reply_en, reply_bn = _default_bilingual_reply("unknown", None, {})
        return {
            "action": "unknown",
            "target": None,
            "params": {},
            "confidence": "low",
            "reply_en": reply_en,
            "reply_bn": reply_bn,
            "requires_confirmation": False,
            "source": "ai",
        }

    if not isinstance(raw, dict):
        raw = {}

    action = str(raw.get("action") or "unknown").strip().lower()
    if action not in VALID_ACTIONS:
        action = "unknown"

    raw_target = raw.get("target")
    target = str(raw_target).strip() if isinstance(raw_target, str) and raw_target.strip() else None

    raw_params = raw.get("params") if isinstance(raw.get("params"), dict) else {}
    sanitized_params: Dict[str, Any] = {}

    if raw_params.get("specialty"):
        norm_spec = normalize_canonical_specialty(str(raw_params["specialty"]))
        if norm_spec:
            sanitized_params["specialty"] = norm_spec
    if isinstance(raw_params.get("query"), str) and raw_params["query"].strip():
        sanitized_params["query"] = raw_params["query"].strip()[:120]
    if isinstance(raw_params.get("prompt"), str) and raw_params["prompt"].strip():
        sanitized_params["prompt"] = raw_params["prompt"].strip()[:500]
    if raw_params.get("language") in {"en", "bn"}:
        sanitized_params["language"] = raw_params["language"]
    if raw_params.get("theme") in {"light", "dark"}:
        sanitized_params["theme"] = raw_params["theme"]

    # Strict RBAC validation by role
    if action == "find_doctors":
        if normalized_role == "patient":
            target = "find_doctors"
        elif normalized_role == "public":
            target = "doctors"
        else:
            # Doctors/Admins do not use patient find_doctors booking flow
            action = "unknown"
            target = None
            sanitized_params = {}
    elif action == "ask_ai":
        if normalized_role == "patient":
            target = "ai_assistant"
            sanitized_params.setdefault("prompt", clean_text)
        else:
            action = "unknown"
            target = None
            sanitized_params = {}
    elif action == "navigate":
        if not target or target not in allowed_targets:
            action = "unknown"
            target = None
            sanitized_params = {}
    elif action == "set_language":
        target = None
        if sanitized_params.get("language") not in {"en", "bn"}:
            action = "unknown"
    elif action == "set_theme":
        target = None
        if sanitized_params.get("theme") not in {"light", "dark"}:
            action = "unknown"
    elif action in {"refresh", "reply", "open_help", "emergency_alert", "unknown"}:
        target = None

    confidence = str(raw.get("confidence") or "medium").strip().lower()
    if confidence not in {"high", "medium", "low"}:
        confidence = "medium"
    if action == "unknown":
        confidence = "low"

    default_en, default_bn = _default_bilingual_reply(action, target, sanitized_params)
    reply_en = str(raw.get("reply_en") or "").strip() or default_en
    reply_bn = str(raw.get("reply_bn") or "").strip() or default_bn

    if action == "unknown" and normalized_role in {"patient", "doctor", "public"}:
        # If an unauthorized target was stripped, keep a clear safe message
        if raw_target and str(raw_target).strip() not in allowed_targets:
            reply_en = "That section is not available for your account role."
            reply_bn = "এই সেকশনটি আপনার অ্যাকাউন্ট রোলের জন্য উপলব্ধ নয়।"

    return {
        "action": action,
        "target": target,
        "params": sanitized_params,
        "confidence": confidence,
        "reply_en": reply_en,
        "reply_bn": reply_bn,
        "requires_confirmation": action == "emergency_alert",
        "source": "ai",
    }
