import pytest

from disease_specialties import (
    SPECIALTIES,
    get_specialist_for_disease,
    get_specialty_for_disease,
    is_emergency_disease,
)
from llm import groq_client
from medical.medical_detector import MEDICAL_TERMS, is_medical_question
from retrieval import chroma_search
from retrieval.confidence import (
    calculate_disease_scores,
    confidence_level,
    get_top_disease,
    group_by_disease,
    is_clear_winner,
)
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
