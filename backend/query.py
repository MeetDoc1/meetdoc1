from disease_specialties import SPECIALTIES
from llm.knowledge_relevance import check_knowledge_relevance
from llm.medical_answer_generator import get_winning_citation
from llm.medical_classifier import classify_medical_question
from llm.triage_orchestrator import (
    INTERNAL_MED_FALLBACK_SPECIALIST,
    LLM_REFUSAL_FALLBACK_MESSAGE,
    OUT_OF_KB_FALLBACK_MESSAGE,
    extract_turn_symptoms,
    run_synchronized_triage,
)
from retrieval.chroma_search import filter_and_penalize_results, search_chroma
from retrieval.confidence import (
    calculate_disease_scores,
    confidence_level,
    group_by_disease,
    is_clear_winner,
    is_out_of_kb_match,
)
from retrieval.medline_client import search_medline_plus
from retrieval.rare_disease_detector import is_rare_disease_source
from session.session_manager import MedicalSession

MAX_FOLLOWUPS = 4


def build_search_query(original_question, conversation_history):
    query = original_question
    if conversation_history:
        query += "\nAdditional information:"
        for item in conversation_history:
            question = item.get("question", "")
            answer = item.get("answer", "")
            query += "\n" + question + " " + answer
    return query


def is_medication_request(text):
    return any(
        k in text.lower().strip()
        for k in [
            "medicine",
            "medication",
            "drug",
            "drugs",
            "tablet",
            "tablets",
            "pill",
            "pills",
            "capsule",
            "capsules",
            "syrup",
            "prescription",
            "prescribe",
            "dosage",
            "dose",
            "what medicine",
            "which medicine",
            "what drug",
            "which drug",
            "what tablet",
            "which tablet",
            "what pill",
            "which pill",
            "what should i take",
            "what can i take",
            "what to take",
        ]
    )


def is_informational_question(text):

    text = text.lower().strip()

    informational_patterns = [
        "what is ",
        "what are ",
        "tell me about ",
        "how is ",
        "how are ",
        "what causes ",
        "what are the symptoms of ",
        "what is the treatment for ",
        "how is it treated",
    ]

    return any(text.startswith(pattern) for pattern in informational_patterns)


def process_session_message(session, user_message, is_first_message=False):
    # INITIALIZE / UPDATE CONVERSATION STATE AND STRUCTURED SYMPTOMS
    pending_q = session.pending_followup_question
    if is_first_message:
        session.original_question = user_message
    else:
        if pending_q:
            session.add_followup(pending_q, user_message)
            session.pending_followup_question = None

    new_present, new_ruled_out = extract_turn_symptoms(
        user_message=user_message,
        pending_followup_question=pending_q,
        existing_present=session.present_symptoms,
        existing_ruled_out=session.ruled_out_symptoms,
    )
    session.update_symptom_state(new_present, new_ruled_out)

    original_question = session.original_question
    conversation_history = session.get_history()
    followup_count = session.followup_count

    # STEP 1: MEDICAL QUESTION CHECK
    if is_first_message:
        medical_status = classify_medical_question(original_question)
        print("MEDICAL CLASSIFICATION:", medical_status)
        if medical_status == "NOT_MEDICAL":
            session.completed = True
            return {
                "status": "REJECT",
                "reason": "Non-medical question",
                "present_symptoms": session.present_symptoms,
                "ruled_out_symptoms": session.ruled_out_symptoms,
            }

    # BUILD POSITIVE-ONLY SEARCH QUERY (never includes ruled-out symptoms or raw negations)
    positive_query = session.build_positive_symptom_query()
    print("POSITIVE SYMPTOM QUERY:", positive_query, "| RULED OUT:", session.ruled_out_symptoms)

    # STEP 2: VECTOR / KEYWORD RETRIEVAL + NEGATION FILTERING
    raw_results = search_chroma(positive_query, top_k=12) or []
    filtered_results = [
        r
        for r in raw_results
        if not is_rare_disease_source((r.get("metadata") or {}).get("source", ""))
    ]
    retrieved_results = filter_and_penalize_results(
        filtered_results,
        session.ruled_out_symptoms,
        max_distance=0.98,
    )

    used_live_medline = False
    if not retrieved_results:
        medline_hits = search_medline_plus(positive_query, top_k=5)
        retrieved_results = filter_and_penalize_results(
            medline_hits,
            session.ruled_out_symptoms,
            max_distance=0.95,
        )
        used_live_medline = bool(retrieved_results)

    # STEP 3: KNOWLEDGE RELEVANCE & MEDLINEPLUS FALLBACK
    relevance = "NOT_RELEVANT"
    if retrieved_results:
        relevance = check_knowledge_relevance(positive_query, retrieved_results)

    if relevance == "NOT_RELEVANT" and not used_live_medline:
        medline_hits = filter_and_penalize_results(
            search_medline_plus(positive_query, top_k=5),
            session.ruled_out_symptoms,
            max_distance=0.95,
        )
        if medline_hits and check_knowledge_relevance(positive_query, medline_hits) == "RELEVANT":
            retrieved_results = medline_hits
            relevance = "RELEVANT"
            used_live_medline = True

    if relevance == "NOT_RELEVANT":
        retrieved_results = []

    # STEP 4: DISEASE SCORING, SIMILARITY THRESHOLD & SYNCHRONIZED TRIAGE CALL
    grouped_results = group_by_disease(retrieved_results) if retrieved_results else {}
    disease_scores = calculate_disease_scores(grouped_results) if grouped_results else []
    retrieval_conf = confidence_level(disease_scores) if disease_scores else "LOW"
    clear_winner = is_clear_winner(disease_scores)
    out_of_kb = (not disease_scores) or is_out_of_kb_match(disease_scores)

    triage = run_synchronized_triage(
        original_question=original_question,
        latest_user_message=user_message,
        present_symptoms=session.present_symptoms,
        ruled_out_symptoms=session.ruled_out_symptoms,
        candidate_diseases=disease_scores[:3],
        retrieved_chunks=retrieved_results,
        retrieval_confidence=retrieval_conf,
        clear_winner=clear_winner,
        followup_count=followup_count,
        max_followups=MAX_FOLLOWUPS,
        conversation_history=conversation_history,
        out_of_kb=out_of_kb,
        is_informational=is_informational_question(original_question),
    )

    # Keep session symptom state cleanly aligned without raw sentences or unconfirmed diseases
    if triage.get("present_symptoms") or triage.get("ruled_out_symptoms"):
        session.update_symptom_state(
            triage.get("present_symptoms", []),
            triage.get("ruled_out_symptoms", []),
        )

    if triage.get("llm_refused"):
        session.completed = True
        return {
            "status": "FALLBACK",
            "best_disease": None,
            "confidence": None,
            "clear_winner": False,
            "followup_count": followup_count,
            "max_followups": MAX_FOLLOWUPS,
            "recommended_specialist": triage.get("recommended_specialist") or "General Physician",
            "recommended_specialty": triage.get("recommended_specialty") or SPECIALTIES["FAMILY_MEDICINE"],
            "specialist_reason": triage.get("rationale"),
            "final_answer": triage.get("clinical_overview") or LLM_REFUSAL_FALLBACK_MESSAGE,
            "present_symptoms": session.present_symptoms,
            "ruled_out_symptoms": session.ruled_out_symptoms,
            "llm_refused": True,
            "citation": None,
            "knowledge_source": None,
        }

    if triage.get("needs_followup") and triage.get("followup_question"):
        followup_question = triage["followup_question"]
        session.pending_followup_question = followup_question
        session.asked_questions.append(followup_question)
        conf = triage.get("confidence") or "LOW"
        return {
            "status": "FOLLOWUP_REQUIRED",
            "followup_question": followup_question,
            "followup_count": followup_count,
            "max_followups": MAX_FOLLOWUPS,
            "best_disease": None if conf == "LOW" else triage.get("possible_condition"),
            "confidence": conf,
            "clear_winner": clear_winner,
            "recommended_specialist": None if conf == "LOW" else triage.get("recommended_specialist"),
            "recommended_specialty": triage.get("recommended_specialty") or SPECIALTIES["FAMILY_MEDICINE"],
            "specialist_reason": None if conf == "LOW" else triage.get("rationale"),
            "candidate_diseases": None if conf == "LOW" else disease_scores[:3],
            "present_symptoms": session.present_symptoms,
            "ruled_out_symptoms": session.ruled_out_symptoms,
        }

    # Terminal outcome: either matched condition (FINAL) or clean out-of-KB fallback (FALLBACK)
    session.completed = True
    possible_condition = triage.get("possible_condition")
    if triage.get("is_out_of_kb") or not possible_condition:
        return {
            "status": "FALLBACK",
            "best_disease": None,
            "confidence": triage.get("confidence") or "LOW",
            "clear_winner": False,
            "followup_count": followup_count,
            "max_followups": MAX_FOLLOWUPS,
            "recommended_specialist": triage.get("recommended_specialist") or INTERNAL_MED_FALLBACK_SPECIALIST,
            "recommended_specialty": triage.get("recommended_specialty") or SPECIALTIES["FAMILY_MEDICINE"],
            "specialist_reason": triage.get("rationale"),
            "final_answer": triage.get("clinical_overview") or OUT_OF_KB_FALLBACK_MESSAGE,
            "present_symptoms": session.present_symptoms,
            "ruled_out_symptoms": session.ruled_out_symptoms,
            "citation": None,
            "knowledge_source": None,
        }

    best_disease_chunks = grouped_results.get(possible_condition, []) or [
        c
        for c in retrieved_results
        if possible_condition.lower() in str((c.get("metadata") or {}).get("source", "")).lower()
        or possible_condition.lower() == str((c.get("metadata") or {}).get("disease", "")).lower()
    ]
    citation = get_winning_citation(possible_condition, best_disease_chunks)
    knowledge_source = (
        "NIH MedlinePlus"
        if any((c.get("metadata") or {}).get("provider") == "NIH MedlinePlus" for c in best_disease_chunks)
        else ("MeetDoc Clinical KB" if best_disease_chunks else None)
    )

    return {
        "status": "FINAL",
        "best_disease": possible_condition,
        "confidence": triage.get("confidence") or retrieval_conf,
        "clear_winner": clear_winner,
        "followup_count": followup_count,
        "max_followups": MAX_FOLLOWUPS,
        "conversation_history": conversation_history,
        "known_symptoms": session.known_information,
        "current_search_query": positive_query,
        "disease_scores": disease_scores,
        "retrieved_results": retrieved_results,
        "best_disease_chunks": best_disease_chunks,
        "final_answer": triage.get("clinical_overview"),
        "recommended_specialist": triage.get("recommended_specialist"),
        "recommended_specialty": triage.get("recommended_specialty") or SPECIALTIES["FAMILY_MEDICINE"],
        "specialist_reason": triage.get("rationale"),
        "citation": citation or None,
        "knowledge_source": knowledge_source,
        "candidate_diseases": disease_scores[:3],
        "present_symptoms": session.present_symptoms,
        "ruled_out_symptoms": session.ruled_out_symptoms,
    }


def process_query(user_question):
    """CLI runner built directly on the synchronized session triage pipeline."""
    session = MedicalSession(user_question)
    result = process_session_message(session, user_question, is_first_message=True)
    while result.get("status") == "FOLLOWUP_REQUIRED":
        print("\nFollow-up Question:", result.get("followup_question"))
        answer = input("\nYour answer: ")
        result = process_session_message(session, answer, is_first_message=False)
    return result


if __name__ == "__main__":
    question = input("\nAsk a medical question: ")
    cli_result = process_query(question)
    print("\nFinal Status:", cli_result.get("status"))
