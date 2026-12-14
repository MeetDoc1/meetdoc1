from typing import Dict, Optional, Tuple

from disease_specialties import (
    SPECIALTIES,
    get_specialist_for_disease,
    get_specialty_for_disease,
)
from llm.groq_client import ask_ai_json, is_anthropic_configured, is_groq_configured

ALLOWED_SPECIALISTS = [
    "Cardiologist",
    "Dermatologist",
    "Urologist",
    "Neurologist",
    "Orthopedic Specialist",
    "Gynecologist",
    "Pediatrician",
    "Ophthalmologist",
    "ENT Specialist",
    "Gastroenterologist",
    "Endocrinologist",
    "Nephrologist",
    "Pulmonologist",
    "Psychiatrist",
    "Oncologist",
    "Dentist",
    "General Physician",
    "General Surgeon",
    "Rheumatologist",
    "Radiologist",
    "Internal Medicine / General Physician",
]

SPECIALIST_TO_DEPARTMENT: Dict[str, str] = {
    "Cardiologist": SPECIALTIES["CARDIOLOGY"],
    "Dermatologist": SPECIALTIES["DERMATOLOGY"],
    "Urologist": SPECIALTIES["UROLOGY"],
    "Neurologist": SPECIALTIES["NEUROLOGY"],
    "Orthopedic Specialist": SPECIALTIES["ORTHOPEDICS"],
    "Gynecologist": SPECIALTIES["GYNECOLOGY_OBSTETRICS"],
    "Obstetrician": SPECIALTIES["GYNECOLOGY_OBSTETRICS"],
    "Pediatrician": SPECIALTIES["PEDIATRICS"],
    "Ophthalmologist": SPECIALTIES["OPHTHALMOLOGY"],
    "ENT Specialist": SPECIALTIES["ENT"],
    "Gastroenterologist": SPECIALTIES["GASTROENTEROLOGY"],
    "Endocrinologist": SPECIALTIES["ENDOCRINOLOGY"],
    "Nephrologist": SPECIALTIES["NEPHROLOGY"],
    "Pulmonologist": SPECIALTIES["PULMONOLOGY"],
    "Psychiatrist": SPECIALTIES["PSYCHIATRY"],
    "Clinical Psychologist": SPECIALTIES["PSYCHIATRY"],
    "Educational Psychologist": SPECIALTIES["PSYCHIATRY"],
    "Oncologist": SPECIALTIES["ONCOLOGY"],
    "Dentist": SPECIALTIES["DENTISTRY"],
    "General Physician": SPECIALTIES["GENERAL_MEDICINE"],
    "Internal Medicine Specialist": SPECIALTIES["GENERAL_MEDICINE"],
    "Internal Medicine / General Physician": SPECIALTIES["GENERAL_MEDICINE"],
    "Infectious Disease Specialist": SPECIALTIES["GENERAL_MEDICINE"],
    "Urgent Care Physician": SPECIALTIES["GENERAL_MEDICINE"],
    "Emergency Care Physician": SPECIALTIES["GENERAL_MEDICINE"],
    "Hematologist": SPECIALTIES["GENERAL_MEDICINE"],
    "General Surgeon": SPECIALTIES["GENERAL_SURGERY"],
    "Emergency Care Surgeon": SPECIALTIES["GENERAL_SURGERY"],
    "Rheumatologist": SPECIALTIES["RHEUMATOLOGY"],
    "Radiologist": SPECIALTIES["RADIOLOGY"],
}

# Fast deterministic symptom/condition hints for common non-PDF topics (MedlinePlus, general triage)
_KEYWORD_SPECIALIST_RULES: Tuple[Tuple[Tuple[str, ...], str], ...] = (
    (("chest pain", "palpitation", "blood pressure", "hypertension", "arrhythmia", "heart", "angina"), "Cardiologist"),
    (
        ("rash", "eczema", "acne", "psoriasis", "itching", "hives", "fungal", "skin", "ringworm", "hair loss"),
        "Dermatologist",
    ),
    (
        ("migraine", "seizure", "headache", "numbness", "tingling", "stroke", "vertigo", "dizziness", "tremor"),
        "Neurologist",
    ),
    (("anxiety", "depression", "panic attack", "insomnia", "suicidal", "stress", "bipolar", "ocd"), "Psychiatrist"),
    (("child", "baby", "infant", "toddler", "pediatric", "newborn", "barking cough"), "Pediatrician"),
    (
        ("pregnant", "pregnancy", "period", "menstrual", "pcos", "pelvic", "vaginal", "ovarian", "fibroid"),
        "Gynecologist",
    ),
    (
        (
            "acid reflux",
            "heartburn",
            "stomach",
            "gastritis",
            "ulcer",
            "constipation",
            "diarrhea",
            "liver",
            "bloating",
            "jaundice",
            "gallstone",
        ),
        "Gastroenterologist",
    ),
    (
        ("asthma", "wheezing", "bronchitis", "shortness of breath", "pneumonia", "chronic cough", "copd"),
        "Pulmonologist",
    ),
    (
        ("eye pain", "blurred vision", "red eye", "pink eye", "conjunctivitis", "cataract", "vision loss"),
        "Ophthalmologist",
    ),
    (
        ("ear pain", "earache", "sinus", "sore throat", "tonsil", "hearing loss", "tinnitus", "nosebleed", "nasal"),
        "ENT Specialist",
    ),
    (
        (
            "urinary tract",
            "uti",
            "burning urination",
            "painful urination",
            "kidney stone",
            "blood in urine",
            "prostate",
        ),
        "Urologist",
    ),
    (("diabetes", "thyroid", "blood sugar", "insulin", "hypothyroid", "hyperthyroid"), "Endocrinologist"),
    (("joint pain", "arthritis", "back pain", "knee pain", "fracture", "sprain", "sciatica"), "Orthopedic Specialist"),
    (("toothache", "tooth pain", "gum", "dental", "cavity"), "Dentist"),
    (
        ("dengue", "malaria", "typhoid", "covid", "infection", "chikungunya", "hepatitis", "tuberculosis"),
        "Infectious Disease Specialist",
    ),
)


def _rule_based_specialist(text: str) -> Optional[str]:
    lower = text.lower()
    for keywords, specialist in _KEYWORD_SPECIALIST_RULES:
        if any(k in lower for k in keywords):
            return specialist
    return None


def recommend_doctor_specialist(
    user_query: str,
    condition_name: Optional[str] = None,
    clinical_summary: Optional[str] = None,
    use_llm_fallback: bool = True,
) -> Dict[str, str]:
    """
    Accurately resolve which clinical specialist & MeetDoc department the patient should consult.
    Priority:
      1. Exact 124-disease curated map when condition matches cleanly.
      2. Deterministic symptom/condition organ-system keyword routing.
      3. Structured Claude reasoning across condition + user symptoms (when LLM key configured).
    """
    # 1. Exact curated mapping from backend/disease_specialties.py
    if condition_name:
        mapped_specialist = get_specialist_for_disease(condition_name)
        mapped_department = get_specialty_for_disease(condition_name)
        if mapped_specialist != "General Physician":
            return {
                "recommended_specialist": mapped_specialist,
                "recommended_specialty": mapped_department,
                "specialist_reason": f"{mapped_specialist} specializes in evaluating {condition_name}.",
            }

    # 2. Check combined text against deterministic organ/symptom rules
    combined_text = " ".join(p for p in (condition_name, user_query, clinical_summary) if p).strip()
    rule_specialist = _rule_based_specialist(combined_text)
    if rule_specialist:
        return {
            "recommended_specialist": rule_specialist,
            "recommended_specialty": SPECIALIST_TO_DEPARTMENT.get(rule_specialist, SPECIALTIES["GENERAL_MEDICINE"]),
            "specialist_reason": f"{rule_specialist} is matched to your reported symptoms.",
        }

    # 3. Claude structured routing for nuanced or general conditions when an LLM key is active
    if use_llm_fallback and (is_anthropic_configured() or is_groq_configured()) and combined_text:
        prompt = f"""
Select the single most appropriate medical specialist from this exact allowed list:
{", ".join(ALLOWED_SPECIALISTS)}

Patient query / symptoms: {user_query}
Possible condition: {condition_name or "Not yet determined"}
Clinical extract: {(clinical_summary or "")[:400]}

Return ONLY JSON:
{{
  "specialist": "<exact title from allowed list>",
  "reason": "<1 short patient-friendly sentence explaining why this specialist fits>"
}}
"""
        try:
            parsed = ask_ai_json(prompt, max_tokens=180, tier="fast")
            chosen = str(parsed.get("specialist") or "").strip()
            # Match exact allowed label case-insensitively
            matched = next(
                (s for s in ALLOWED_SPECIALISTS if s.lower() == chosen.lower()),
                None,
            )
            if matched:
                return {
                    "recommended_specialist": matched,
                    "recommended_specialty": SPECIALIST_TO_DEPARTMENT.get(matched, SPECIALTIES["GENERAL_MEDICINE"]),
                    "specialist_reason": str(parsed.get("reason") or "").strip()
                    or f"{matched} can evaluate these symptoms accurately.",
                }
        except Exception:
            pass

    return {
        "recommended_specialist": "General Physician",
        "recommended_specialty": SPECIALTIES["GENERAL_MEDICINE"],
        "specialist_reason": (
            "A General Physician can perform an initial clinical evaluation and coordinate specialist care if needed."
        ),
    }
