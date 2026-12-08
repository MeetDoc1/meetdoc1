import json

import pytest

from disease_specialties import (
    SPECIALTIES,
    get_specialist_for_disease,
    get_specialty_for_disease,
    is_emergency_disease,
)
from llm import groq_client, triage_orchestrator
from llm.specialist_router import recommend_doctor_specialist
from llm.triage_orchestrator import (
    INTERNAL_MED_FALLBACK_SPECIALIST,
    extract_symptom_state_deterministic,
    run_synchronized_triage,
)
from medical.medical_detector import MEDICAL_TERMS, is_medical_question
from retrieval import chroma_search
from retrieval.confidence import (
    calculate_disease_scores,
    confidence_level,
    get_top_disease,
    group_by_disease,
    is_clear_winner,
)
from retrieval.medline_client import parse_medlineplus_xml
from retrieval.rare_disease_detector import is_rare_disease_source
from session.session_manager import MedicalSession


def test_medical_detector_cancer_and_dizzy_regression():
    assert "cancerdizzy" not in MEDICAL_TERMS
    assert "cancer" in MEDICAL_TERMS
    assert "dizzy" in MEDICAL_TERMS
    assert is_medical_question("I am worried about cancer screening") is True
    assert is_medical_question("I feel dizzy when standing up") is True
    assert is_medical_question("How do I deploy a Docker container?") is False


def test_disease_specialty_and_emergency_mappings():
    assert get_specialty_for_disease("Asthma") == SPECIALTIES["FAMILY_MEDICINE"]
    assert get_specialist_for_disease("Asthma") == "Pulmonologist"
    assert get_specialty_for_disease("Heart Attack") == SPECIALTIES["CARDIOLOGY"]
    assert get_specialist_for_disease("Heart Attack") == "Cardiologist"
    assert get_specialty_for_disease(None) == SPECIALTIES["FAMILY_MEDICINE"]
    assert get_specialist_for_disease("Unknown Condition") == "General Physician"
    assert is_emergency_disease("Heart Attack") is True
    assert is_emergency_disease("Asthma") is False
    assert is_emergency_disease(None) is False


def test_medical_session_lifecycle():
    session = MedicalSession("Fever and chills")
    assert session.can_continue() is True
    for i in range(MedicalSession.MAX_FOLLOWUPS):
        session.add_followup(f"Q{i}?", f"A{i}")
    assert session.can_continue() is False
    query_text = session.build_search_query()
    assert "Fever and chills" in query_text
    assert "Follow-up question: Q0?" in query_text

    session.reset("Migraine")
    assert session.original_question == "Migraine"
    assert session.followup_count == 0
    assert session.history == []
    assert session.completed is False


def test_confidence_scoring_and_rare_disease_detection():
    results = [
        {"metadata": {"source": "/kb/Asthma.pdf"}, "distance": 0.25},
        {"metadata": {"source": "/kb/Asthma.pdf"}, "distance": 0.35},
        {"metadata": {"source": "/kb/Bronchitis.pdf"}, "distance": 0.90},
    ]
    grouped = group_by_disease(results)
    scores = calculate_disease_scores(grouped)
    assert get_top_disease(scores) == "Asthma"
    assert is_clear_winner(scores) is True
    assert confidence_level(scores) == "HIGH"

    assert is_rare_disease_source("/kb/Rare Diseases Big List.pdf") is True
    assert is_rare_disease_source("/kb/Asthma.pdf") is False
    assert is_rare_disease_source(None) is False


def test_groq_client_requires_valid_api_key(monkeypatch):
    monkeypatch.setattr(groq_client, "_client", None)
    monkeypatch.setenv("GROQ_API_KEY", "your_groq_api_key_here")
    with pytest.raises(ValueError, match="GROQ_API_KEY"):
        groq_client.get_client()


def test_anthropic_client_routing_and_validation(monkeypatch):
    monkeypatch.setattr(groq_client, "_anthropic_client", None)
    monkeypatch.setenv("LLM_PROVIDER", "auto")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "your_anthropic_api_key_here")
    monkeypatch.setenv("GROQ_API_KEY", "gsk_valid_key")
    assert groq_client.is_anthropic_configured() is False
    assert groq_client.resolve_llm_provider() == "groq"

    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-api03-example")
    assert groq_client.is_anthropic_configured() is True
    assert groq_client.resolve_llm_provider() == "anthropic"

    monkeypatch.setenv("ANTHROPIC_API_KEY", "your_anthropic_api_key_here")
    with pytest.raises(ValueError, match="ANTHROPIC_API_KEY"):
        groq_client.get_anthropic_client()

    assert groq_client.normalize_anthropic_base_url("https://api.mwapi.dev/v1") == "https://api.mwapi.dev"
    assert groq_client.normalize_anthropic_base_url("https://api.mwapi.dev/v1/") == "https://api.mwapi.dev"
    assert groq_client.normalize_anthropic_base_url("https://api.mwapi.dev") == "https://api.mwapi.dev"


def test_chroma_search_falls_back_to_pdf_keyword_retrieval(monkeypatch):
    monkeypatch.setenv("CHROMA_PATH", "./nonexistent_chroma_dir")
    results = chroma_search.search_chroma("wheezing shortness of breath asthma cough", top_k=5)
    assert len(results) > 0
    top_sources = [r["metadata"]["source"].lower() for r in results]
    assert any("asthma.pdf" in src for src in top_sources)
    assert all(0.0 <= r["distance"] <= 1.2 for r in results)


def test_medlineplus_xml_parser_extracts_verified_nih_chunks():
    sample_xml = b"""<?xml version="1.0" encoding="UTF-8"?>
    <nlmSearchResult>
      <list>
        <document url="https://medlineplus.gov/urinarytractinfections.html">
          <content name="title">&lt;span class="qt0"&gt;Urinary Tract Infections&lt;/span&gt;</content>
          <content name="FullSummary">
            &lt;p&gt;A UTI is an infection in any part of your urinary system.&lt;/p&gt;
          </content>
        </document>
      </list>
    </nlmSearchResult>
    """
    chunks = parse_medlineplus_xml(sample_xml, max_results=3)
    assert len(chunks) == 1
    assert chunks[0]["metadata"]["disease"] == "Urinary Tract Infections"
    assert chunks[0]["metadata"]["url"] == "https://medlineplus.gov/urinarytractinfections.html"
    assert chunks[0]["metadata"]["provider"] == "NIH MedlinePlus"
    assert "A UTI is an infection" in chunks[0]["content"]


def test_specialist_router_matches_non_pdf_conditions_accurately():
    uti = recommend_doctor_specialist(
        "burning painful urination for 2 days", "Urinary Tract Infections", use_llm_fallback=False
    )
    assert uti["recommended_specialist"] == "Urologist"

    obgyn = recommend_doctor_specialist("irregular periods and pelvic cramps", None, use_llm_fallback=False)
    assert obgyn["recommended_specialist"] == "Gynecologist"
    assert obgyn["recommended_specialty"] == "Women's Health & OB-GYN"

    eye = recommend_doctor_specialist("blurred vision and eye pain", None, use_llm_fallback=False)
    assert eye["recommended_specialist"] == "Ophthalmologist"

    cardio = recommend_doctor_specialist("crushing chest pain", "Heart Attack", use_llm_fallback=False)
    assert cardio["recommended_specialist"] == "Cardiologist"
    assert cardio["recommended_specialty"] == "Cardiology & Heart Health"


def test_negation_symptom_state_and_rag_filtering():
    session = MedicalSession("Severe abdominal pain, dark reddish-brown urine, and confusion")
    pos1, neg1 = extract_symptom_state_deterministic(session.original_question)
    session.update_symptom_state(pos1, neg1)

    pos2, neg2 = extract_symptom_state_deterministic(
        "no, I don't have a fever and it's not typhoid",
        pending_followup_question="Do you have a fever or chills?",
    )
    session.update_symptom_state(pos2, neg2)

    assert "Fever" in session.ruled_out_symptoms
    assert any("typhoid" in s.lower() for s in session.ruled_out_symptoms)
    assert all("fever" not in s.lower() for s in session.present_symptoms)
    assert all(s.lower() != "no" for s in session.present_symptoms)

    query = session.build_positive_symptom_query().lower()
    assert "abdominal pain" in query
    assert "typhoid" not in query
    assert "fever" not in query

    sample_chunks = [
        {
            "metadata": {"disease": "Typhoid Fever", "source": "/kb/Typhoid Fever.pdf"},
            "content": "Fever",
            "distance": 0.45,
        },
        {
            "metadata": {"disease": "Pneumonia", "source": "/kb/Pneumonia.pdf"},
            "content": "High fever cough",
            "distance": 0.65,
        },
        {
            "metadata": {"disease": "Kidney Stones", "source": "/kb/Kidney Stones.pdf"},
            "content": "Abdominal pain dark urine",
            "distance": 0.72,
        },
    ]
    filtered = chroma_search.filter_and_penalize_results(sample_chunks, session.ruled_out_symptoms, max_distance=0.98)
    diseases_remaining = [c["metadata"]["disease"] for c in filtered]
    assert "Typhoid Fever" not in diseases_remaining
    assert "Pneumonia" not in diseases_remaining
    assert diseases_remaining == ["Kidney Stones"]


def test_out_of_kb_turn_cap_and_kiro_refusal_guard(monkeypatch):
    monkeypatch.setattr(groq_client, "is_groq_configured", lambda: False)
    assert groq_client.is_llm_refusal(
        "I'm Kiro, a software development assistant — medical diagnosis is outside what I should be doing."
    )

    fallback = run_synchronized_triage(
        original_question="Severe abdominal pain, dark reddish-brown urine, muscle weakness, confusion",
        latest_user_message="no fever",
        present_symptoms=["Abdominal pain", "Dark urine", "Muscle weakness", "Confusion"],
        ruled_out_symptoms=["Fever"],
        candidate_diseases=[],
        retrieved_chunks=[],
        retrieval_confidence="LOW",
        clear_winner=False,
        followup_count=4,
        max_followups=4,
        conversation_history=[],
        out_of_kb=True,
    )
    assert fallback["possible_condition"] is None
    assert fallback["needs_followup"] is False
    assert fallback["recommended_specialist"] == INTERNAL_MED_FALLBACK_SPECIALIST
    assert "Internal Medicine" in fallback["clinical_overview"]


def test_compound_negation_clause_boundaries_and_cramps_detection():
    p1, r1 = extract_symptom_state_deterministic("no fever but severe abdominal pain and dark reddish-brown urine")
    assert "Fever" in r1
    assert "Abdominal pain" in p1
    assert "Dark urine" in p1
    assert "Abdominal pain" not in r1

    p2, r2 = extract_symptom_state_deterministic("I do not have a fever and my muscles feel very weak")
    assert "Fever" in r2
    assert "Muscle weakness" in p2

    assert is_medical_question("severe abdominal cramps and bloating") is True


def test_symptom_dedupe_subsumption_and_json_decode_fallback(monkeypatch):
    session = MedicalSession("Severe abdominal pain")
    session.update_symptom_state(
        ["Abdominal pain", "Severe abdominal pain", "Dark urine", "Dark reddish-brown urine"],
        [],
    )
    assert session.present_symptoms == ["Severe abdominal pain", "Dark reddish-brown urine"]

    def bad_json_llm(*args, **kwargs):
        raise json.JSONDecodeError("Expecting value", "Not valid JSON", 0)

    monkeypatch.setattr(triage_orchestrator, "ask_ai_json", bad_json_llm)
    res = run_synchronized_triage(
        original_question="Severe abdominal pain",
        latest_user_message="Dark reddish-brown urine",
        present_symptoms=session.present_symptoms,
        ruled_out_symptoms=[],
        candidate_diseases=[{"disease": "Kidney Stones", "average_distance": 0.65, "chunk_count": 2}],
        retrieved_chunks=[{"metadata": {"disease": "Kidney Stones"}, "content": "Abdominal pain"}],
        retrieval_confidence="MEDIUM",
        clear_winner=False,
        followup_count=0,
        max_followups=4,
        conversation_history=[],
        out_of_kb=False,
    )
    assert res["possible_condition"] is None
    assert res["needs_followup"] is False
    assert res["recommended_specialist"] == INTERNAL_MED_FALLBACK_SPECIALIST
    assert res["llm_refused"] is False
