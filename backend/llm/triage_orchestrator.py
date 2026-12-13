import json
import re
from typing import Any, Dict, List, Optional, Tuple

from disease_specialties import SPECIALTIES, get_specialist_for_disease, get_specialty_for_disease
from llm.groq_client import (
    LLMRefusalError,
    ask_ai_json,
    is_anthropic_configured,
    is_groq_configured,
    is_llm_refusal,
)
from llm.specialist_router import (
    ALLOWED_SPECIALISTS,
    SPECIALIST_TO_DEPARTMENT,
    recommend_doctor_specialist,
)

INTERNAL_MED_FALLBACK_SPECIALIST = "Internal Medicine / General Physician"

OUT_OF_KB_FALLBACK_MESSAGE = (
    "Unusual or complex symptom combination — these symptoms do not closely match a single standard condition "
    "in our triage reference. Please consult an Internal Medicine specialist or General Physician on MeetDoc "
    "for a thorough clinical workup (or seek Emergency Care / call 999 immediately if symptoms become severe)."
)

LLM_REFUSAL_FALLBACK_MESSAGE = (
    "I'm unable to complete an automated triage summary for this combination right now. "
    "Please consult a General Physician or Internal Medicine specialist on MeetDoc for personalized evaluation "
    "(or seek Emergency Care / call 999 immediately if symptoms are severe)."
)

_TRIAGE_SYSTEM_PROMPT = (
    "You are CuraAI, the MeetDoc telehealth symptom-intake and specialist-routing coordinator. "
    "Your ONLY job is to organize confirmed positive symptoms vs ruled-out symptoms, evaluate retrieved educational clinical notes, "
    "ask concise discriminating follow-up questions if uncertainty remains, and recommend which type of physician to consult. "
    "NEVER claim to provide a definitive medical diagnosis, NEVER prescribe drugs, and NEVER identify as a coding or software assistant. "
    "Always respond with valid JSON matching the requested schema."
)

# Canonical symptom vocabulary for deterministic extraction & negation parsing
_CANONICAL_SYMPTOMS: Tuple[Tuple[Tuple[str, ...], str], ...] = (
    (("severe abdominal pain", "abdominal pain", "abdominal cramps", "stomach pain", "stomach cramps", "belly pain", "cramps"), "Abdominal pain"),
    (("dark reddish-brown urine", "reddish-brown urine", "dark urine", "tea-colored urine", "red urine"), "Dark urine"),
    (("muscle weakness", "weakness in limbs", "weak muscles", "muscles feel weak", "muscles feel very weak", "limb weakness", "weakness"), "Muscle weakness"),
    (("confusion", "confused", "disoriented", "delirium", "hallucinations", "mental confusion"), "Confusion"),
    (("high fever", "fever", "feverish", "chills"), "Fever"),
    (("burning urination", "painful urination", "dysuria"), "Burning urination"),
    (("chest pain", "chest pressure", "chest tightness"), "Chest pain"),
    (("shortness of breath", "difficulty breathing", "breathlessness", "dyspnea"), "Shortness of breath"),
    (("persistent cough", "dry cough", "coughing", "cough"), "Cough"),
    (("throbbing headache", "headache", "migraine"), "Headache"),
    (("nausea", "vomiting", "throwing up"), "Nausea / Vomiting"),
    (("diarrhea", "loose stool", "watery stool"), "Diarrhea"),
    (("constipation",), "Constipation"),
    (("skin rash", "itchy rash", "red patches", "rash", "hives"), "Skin rash"),
    (("dizziness", "lightheaded", "vertigo", "fainting"), "Dizziness"),
    (("numbness", "tingling", "pins and needles"), "Numbness / Tingling"),
    (("seizure", "seizures", "convulsion", "convulsions"), "Seizures"),
    (("jaundice", "yellow skin", "yellow eyes"), "Jaundice"),
    (("joint pain", "body ache", "muscle pain"), "Joint / Muscle pain"),
    (("sore throat", "throat pain"), "Sore throat"),
    (("palpitations", "racing heart", "fast heart rate"), "Palpitations"),
    (("sweating", "night sweats"), "Sweating"),
    (("fatigue", "tiredness", "exhaustion"), "Fatigue"),
    (("typhoid", "typhoid fever"), "Typhoid Fever"),
    (("pneumonia",), "Pneumonia"),
    (("polio",), "Polio"),
    (("malaria",), "Malaria"),
    (("dengue",), "Dengue"),
)

_NEGATION_PREFIX = re.compile(
    r"\b(?:i\s+)?(?:do\s+not|don't|dont|didn't|did\s+not|never|no|not|without|denies?|denied|negative\s+for|ruled\s+out)\s+([^.,;!?]+)",
    re.IGNORECASE,
)

_AFFIRMATION_WORDS = {"yes", "yeah", "yep", "yup", "definitely", "i do", "correct", "right"}
_DENIAL_WORDS = {"no", "nope", "nah", "none", "not really", "never", "neither"}


def _clean_phrase(raw: str) -> str:
    cleaned = re.sub(r"\s+", " ", (raw or "").strip(" .,:;!?-"))
    if not cleaned:
        return ""
    return cleaned[:1].upper() + cleaned[1:]


def _match_canonical_terms(text: str) -> List[str]:
    lower = (text or "").lower()
    matched: List[str] = []
    seen = set()
    for aliases, label in _CANONICAL_SYMPTOMS:
        if label.lower() in seen:
            continue
        for alias in aliases:
            if re.search(r"\b" + re.escape(alias) + r"\b", lower):
                seen.add(label.lower())
                matched.append(label)
                break
    return matched


_CLAUSE_SPLIT_PATTERN = re.compile(
    r"[.,;!?]+|\b(?:but|however|although|though|except|yet)\b|\band\s+(?=(?:i\b|i'm\b|i've\b|my\b|there\s+is\b|it\s+is\b|it's\b|also\b|only\b|have\b|having\b|feel\b|feeling\b))",
    re.IGNORECASE,
)


def extract_symptom_state_deterministic(
    user_message: str,
    pending_followup_question: Optional[str] = None,
) -> Tuple[List[str], List[str]]:
    """
    Deterministically extract confirmed positive symptoms and explicitly denied items
    from a patient message (plus optional pending question context for yes/no answers).
    Splits compound contrast clauses cleanly so negations never spill across "but" / "and my".
    """
    msg = (user_message or "").strip()
    if not msg:
        return [], []

    lower = msg.lower().strip(" .!?")
    present: List[str] = []
    ruled_out: List[str] = []

    # 1. Handle concise yes/no responses to the prior follow-up question
    if pending_followup_question:
        q_terms = _match_canonical_terms(pending_followup_question)
        if lower in _DENIAL_WORDS or lower.startswith(("no,", "no ", "not ")):
            if q_terms and len(lower.split()) <= 5:
                ruled_out.extend(q_terms)
        elif lower in _AFFIRMATION_WORDS or lower.startswith(("yes,", "yes ", "yeah")):
            if q_terms and len(lower.split()) <= 5:
                present.extend(q_terms)

    # 2. Split into independent semantic clauses and extract negated vs positive segments
    positive_segments: List[str] = []
    for clause in _CLAUSE_SPLIT_PATTERN.split(msg):
        clause = clause.strip()
        if not clause:
            continue

        remaining = clause
        for match in _NEGATION_PREFIX.finditer(clause):
            neg_clause = match.group(1)
            clause_terms = _match_canonical_terms(neg_clause)
            if clause_terms:
                ruled_out.extend(clause_terms)
            else:
                for sub in re.split(r"\b(?:or|and|nor)\b|,", neg_clause, flags=re.IGNORECASE):
                    sub_clean = re.sub(r"^(?:a|an|the|any|some)\s+", "", sub.strip(), flags=re.IGNORECASE)
                    words = [w for w in re.findall(r"[a-zA-Z0-9'-]+", sub_clean) if len(w) > 2]
                    if 1 <= len(words) <= 4:
                        ruled_out.append(_clean_phrase(" ".join(words)))
            remaining = remaining.replace(match.group(0), " ")
        if remaining.strip():
            positive_segments.append(remaining.strip())

    # 3. Extract confirmed symptoms from the remaining positive portions ONLY
    non_negated_text = " , ".join(positive_segments)
    pos_terms = _match_canonical_terms(non_negated_text)
    ruled_lower = {r.lower() for r in ruled_out}
    for term in pos_terms:
        if term.lower() not in ruled_lower:
            present.append(term)

    # 4. Fallback noun-phrase extraction for unmatched freeform clauses
    if not present and not ruled_out and lower not in _DENIAL_WORDS and lower not in _AFFIRMATION_WORDS:
        for clause in re.split(r",|\band\b|\bwith\b", non_negated_text, flags=re.IGNORECASE):
            cleaned = re.sub(
                r"^(?:i\s+(?:have|am\s+having|feel|noticed|got)|i've\s+been\s+having|experiencing|having|also)\s+",
                "",
                clause.strip(),
                flags=re.IGNORECASE,
            ).strip(" .,:;!?-")
            words = re.findall(r"[a-zA-Z0-9'-]+", cleaned)
            if 1 <= len(words) <= 6 and cleaned.lower() not in _DENIAL_WORDS:
                present.append(_clean_phrase(cleaned))

    return present, ruled_out


def extract_turn_symptoms(
    user_message: str,
    pending_followup_question: Optional[str],
    existing_present: List[str],
    existing_ruled_out: List[str],
) -> Tuple[List[str], List[str]]:
    """
    Combine structured LLM symptom extraction (when configured) with deterministic
    negation parsing so denied items are strictly isolated from present_symptoms.
    """
    det_present, det_ruled_out = extract_symptom_state_deterministic(
        user_message, pending_followup_question
    )

    llm_present: List[str] = []
    llm_ruled_out: List[str] = []

    if is_anthropic_configured() or is_groq_configured():
        prompt = f"""
Extract ONLY confirmed positive clinical symptoms and explicitly denied symptoms/conditions from the latest patient turn.

Pending assistant question (if any): {pending_followup_question or "None"}
Previously confirmed symptoms: {", ".join(existing_present) or "None"}
Previously ruled-out symptoms/conditions: {", ".join(existing_ruled_out) or "None"}
Latest patient message: {user_message}

Rules:
- Keep phrases short and clinical (2-4 words, e.g. "Severe abdominal pain", "Dark urine", "Confusion").
- If the patient says "no fever", "not typhoid", "I don't have X", or "no" to a question about X, put X ONLY in ruled_out_symptoms.
- NEVER put raw words like "no", "yes", or full conversational sentences in either array.
- NEVER include suspected disease names that the user did not report as a symptom or denial.

Return ONLY valid JSON:
{{
  "present_symptoms": ["..."],
  "ruled_out_symptoms": ["..."]
}}
"""
        try:
            parsed = ask_ai_json(prompt, system=_TRIAGE_SYSTEM_PROMPT, max_tokens=260, tier="fast")
            if isinstance(parsed.get("present_symptoms"), list):
                llm_present = [
                    _clean_phrase(str(s))
                    for s in parsed["present_symptoms"]
                    if isinstance(s, str) and s.strip() and s.strip().lower() not in _DENIAL_WORDS
                ]
            if isinstance(parsed.get("ruled_out_symptoms"), list):
                llm_ruled_out = [
                    _clean_phrase(str(s))
                    for s in parsed["ruled_out_symptoms"]
                    if isinstance(s, str) and s.strip()
                ]
        except Exception:
            # Fall back seamlessly to deterministic extraction
            pass

    return det_present + llm_present, det_ruled_out + llm_ruled_out


def run_synchronized_triage(
    *,
    original_question: str,
    latest_user_message: str,
    present_symptoms: List[str],
    ruled_out_symptoms: List[str],
    candidate_diseases: List[Dict[str, Any]],
    retrieved_chunks: List[Dict[str, Any]],
    retrieval_confidence: str,
    clear_winner: bool,
    followup_count: int,
    max_followups: int,
    conversation_history: List[Dict[str, str]],
    out_of_kb: bool,
    is_informational: bool = False,
) -> Dict[str, Any]:
    """
    Execute a SINGLE synchronized LLM call returning symptom state, confidence,
    follow-up question, possible condition, specialist recommendation, rationale,
    and clinical overview from the same current-turn RAG context.
    """
    best_disease = candidate_diseases[0]["disease"] if candidate_diseases else None

    # Enforce hard turn cap OR out-of-KB weak-match cutoff upfront when appropriate
    if (followup_count >= max_followups and retrieval_confidence != "HIGH" and not clear_winner) or (
        out_of_kb and (followup_count >= 1 or not candidate_diseases)
    ):
        return {
            "present_symptoms": present_symptoms,
            "ruled_out_symptoms": ruled_out_symptoms,
            "confidence": "LOW",
            "needs_followup": False,
            "followup_question": None,
            "possible_condition": None,
            "recommended_specialist": INTERNAL_MED_FALLBACK_SPECIALIST,
            "recommended_specialty": SPECIALTIES["GENERAL_MEDICINE"],
            "rationale": (
                "An Internal Medicine specialist or General Physician can perform a comprehensive physical exam "
                "and targeted lab testing for this complex or multi-system symptom pattern."
            ),
            "clinical_overview": OUT_OF_KB_FALLBACK_MESSAGE,
            "is_out_of_kb": True,
            "llm_refused": False,
        }

    # Prepare concise RAG evidence context for the synchronized LLM call
    cand_lines = "\n".join(
        f"- {c['disease']} (avg_distance={c.get('average_distance', 1.0):.2f}, chunks={c.get('chunk_count', 1)})"
        for c in candidate_diseases[:3]
    ) or "None (no strong RAG match)"

    evidence_lines: List[str] = []
    for idx, chunk in enumerate(retrieved_chunks[:6], start=1):
        meta = chunk.get("metadata") or {}
        src = meta.get("disease") or meta.get("source") or "Clinical Reference"
        evidence_lines.append(f"[{idx}] {src}: {str(chunk.get('content') or '')[:420]}")
    evidence_block = "\n".join(evidence_lines) or "No close knowledge-base matches found."

    history_block = "\n".join(
        f"Q: {h.get('question', '')}\nA: {h.get('answer', '')}" for h in conversation_history[-4:]
    ) or "First turn"

    prompt = f"""
Analyze the current patient triage state and RAG evidence, then return a single synchronized JSON object.

Confirmed positive symptoms: {", ".join(present_symptoms) or original_question}
Ruled-out symptoms/conditions (DO NOT suggest these): {", ".join(ruled_out_symptoms) or "None"}
Original patient message: {original_question}
Latest patient message: {latest_user_message}
Prior Q&A turns:
{history_block}

Follow-up turn count: {followup_count} / {max_followups}
RAG Retrieval Confidence: {retrieval_confidence} | Out-of-KB weak similarity flag: {out_of_kb} | Informational query: {is_informational}
Top RAG Candidates:
{cand_lines}

Retrieved Medical Knowledge Extracts:
{evidence_block}

Allowed Specialist Titles:
{", ".join(ALLOWED_SPECIALISTS + [INTERNAL_MED_FALLBACK_SPECIALIST])}

CRITICAL SYNCHRONIZATION RULES:
1. Base EVERYTHING on the SAME current-turn evidence above. Never recommend a specialist for one condition while asking a follow-up for an unrelated condition.
2. If the symptom cluster (e.g. severe abdominal pain + dark urine + neurological signs/confusion) is NOT well explained by the top RAG candidates OR is out-of-KB: set confidence="LOW", possible_condition=null; if followup_count < {max_followups} and another clarifying question helps, set needs_followup=true and keep recommended_specialist=null. Otherwise set needs_followup=false and recommended_specialist="{INTERNAL_MED_FALLBACK_SPECIALIST}".
3. Whenever confidence="LOW" and needs_followup=true: set possible_condition=null and recommended_specialist=null so nothing premature is locked in.
4. When needs_followup=false and a strong candidate clearly aligns with present_symptoms (and does NOT depend on any ruled_out_symptoms): set needs_followup=false, possible_condition to that condition, recommended_specialist from Allowed Specialist Titles, rationale (1 concise sentence explaining why that specialist fits these exact symptoms), and clinical_overview (2-3 educational sentences, NO prescriptions or drug names, NO definitive diagnosis claims).

Return ONLY valid JSON:
{{
  "present_symptoms": {present_symptoms!r},
  "ruled_out_symptoms": {ruled_out_symptoms!r},
  "confidence": "LOW | MEDIUM | HIGH",
  "needs_followup": true,
  "followup_question": "One concise clarifying medical question ending in ? (or null if needs_followup is false)",
  "possible_condition": "Condition name or null",
  "recommended_specialist": "Specialist title or null",
  "rationale": "1 concise sentence (or null when needs_followup is true and confidence is LOW)",
  "clinical_overview": "2-3 sentences if needs_followup is false, otherwise null"
}}
"""

    try:
        parsed = ask_ai_json(prompt, system=_TRIAGE_SYSTEM_PROMPT, max_tokens=650, tier="smart")
    except LLMRefusalError:
        return {
            "present_symptoms": present_symptoms,
            "ruled_out_symptoms": ruled_out_symptoms,
            "confidence": None,
            "needs_followup": False,
            "followup_question": None,
            "possible_condition": None,
            "recommended_specialist": "General Physician",
            "recommended_specialty": SPECIALTIES["GENERAL_MEDICINE"],
            "rationale": "A General Physician can evaluate your symptoms safely in person or via video.",
            "clinical_overview": LLM_REFUSAL_FALLBACK_MESSAGE,
            "is_out_of_kb": True,
            "llm_refused": True,
        }
    except json.JSONDecodeError:
        # Upstream returned malformed/non-JSON output — degrade cleanly without erroring the UI
        return {
            "present_symptoms": present_symptoms,
            "ruled_out_symptoms": ruled_out_symptoms,
            "confidence": "LOW",
            "needs_followup": False,
            "followup_question": None,
            "possible_condition": None,
            "recommended_specialist": INTERNAL_MED_FALLBACK_SPECIALIST,
            "recommended_specialty": SPECIALTIES["GENERAL_MEDICINE"],
            "rationale": "An Internal Medicine specialist or General Physician can review these symptoms cleanly.",
            "clinical_overview": OUT_OF_KB_FALLBACK_MESSAGE,
            "is_out_of_kb": True,
            "llm_refused": False,
        }
    except Exception:
        # Preserve ValueError for explicit missing API key configuration while letting other errors bubble
        raise

    raw_overview = str(parsed.get("clinical_overview") or "")
    raw_followup = str(parsed.get("followup_question") or "")
    if is_llm_refusal(raw_overview) or is_llm_refusal(raw_followup):
        return {
            "present_symptoms": present_symptoms,
            "ruled_out_symptoms": ruled_out_symptoms,
            "confidence": None,
            "needs_followup": False,
            "followup_question": None,
            "possible_condition": None,
            "recommended_specialist": "General Physician",
            "recommended_specialty": SPECIALTIES["GENERAL_MEDICINE"],
            "rationale": "A General Physician can evaluate your symptoms safely in person or via video.",
            "clinical_overview": LLM_REFUSAL_FALLBACK_MESSAGE,
            "is_out_of_kb": True,
            "llm_refused": True,
        }

    # Normalize & sanitize LLM JSON fields
    conf = str(parsed.get("confidence") or retrieval_confidence or "LOW").strip().upper()
    if conf not in {"LOW", "MEDIUM", "HIGH"}:
        conf = "LOW"

    needs_fu = bool(parsed.get("needs_followup")) and followup_count < max_followups and not is_informational
    possible_cond = parsed.get("possible_condition")
    if isinstance(possible_cond, str):
        possible_cond = possible_cond.strip() or None
        if possible_cond and possible_cond.lower() in {"null", "none", "unknown", "n/a"}:
            possible_cond = None

    # Never allow a condition that the user ruled out
    ruled_lower = {r.lower() for r in ruled_out_symptoms}
    if possible_cond and any(r in possible_cond.lower() or possible_cond.lower() in r for r in ruled_lower if len(r) >= 4):
        possible_cond = None

    raw_spec = parsed.get("recommended_specialist")
    spec = str(raw_spec).strip() if raw_spec else None
    if spec and spec.lower() in {"null", "none", "n/a"}:
        spec = None

    # Prevent premature lock-in when follow-up has low confidence or hasn't picked a synchronized specialist
    if (conf == "LOW" and needs_fu) or (needs_fu and not possible_cond and not spec):
        possible_cond = None
        spec = None
        specialty = SPECIALTIES["GENERAL_MEDICINE"]
        rationale = None
    else:
        if not needs_fu and not possible_cond and conf == "LOW":
            # Out-of-KB fallback cleanly routes to Internal Medicine / General Physician
            spec = INTERNAL_MED_FALLBACK_SPECIALIST
            specialty = SPECIALTIES["GENERAL_MEDICINE"]
            rationale = (
                str(parsed.get("rationale") or "").strip()
                or "An Internal Medicine specialist or General Physician can perform targeted diagnostic testing."
            )
            overview = OUT_OF_KB_FALLBACK_MESSAGE
            return {
                "present_symptoms": present_symptoms,
                "ruled_out_symptoms": ruled_out_symptoms,
                "confidence": "LOW",
                "needs_followup": False,
                "followup_question": None,
                "possible_condition": None,
                "recommended_specialist": spec,
                "recommended_specialty": specialty,
                "rationale": rationale,
                "clinical_overview": overview,
                "is_out_of_kb": True,
                "llm_refused": False,
            }

        if not spec:
            routed = recommend_doctor_specialist(
                user_query=", ".join(present_symptoms) or original_question,
                condition_name=possible_cond or best_disease,
                clinical_summary=raw_overview,
                use_llm_fallback=False,
            )
            spec = routed["recommended_specialist"]
            specialty = routed["recommended_specialty"]
            rationale = str(parsed.get("rationale") or "").strip() or routed["specialist_reason"]
        else:
            specialty = SPECIALIST_TO_DEPARTMENT.get(
                spec,
                get_specialty_for_disease(possible_cond or best_disease)
                if (possible_cond or best_disease)
                else SPECIALTIES["GENERAL_MEDICINE"],
            )
            rationale = (
                str(parsed.get("rationale") or "").strip()
                or f"{spec} is matched to your reported symptoms."
            )

    followup_q = None
    if needs_fu:
        followup_q = re.sub(r"\s+", " ", raw_followup).strip(" \"'")
        if not followup_q:
            needs_fu = False
        elif not followup_q.endswith("?"):
            followup_q += "?"

    overview = raw_overview.strip() if not needs_fu else ""
    if not needs_fu and not overview:
        overview = OUT_OF_KB_FALLBACK_MESSAGE

    return {
        "present_symptoms": present_symptoms,
        "ruled_out_symptoms": ruled_out_symptoms,
        "confidence": conf,
        "needs_followup": needs_fu,
        "followup_question": followup_q,
        "possible_condition": possible_cond,
        "recommended_specialist": spec,
        "recommended_specialty": specialty,
        "rationale": rationale,
        "clinical_overview": overview,
        "is_out_of_kb": possible_cond is None and not needs_fu,
        "llm_refused": False,
    }
