import pytest
from fastapi.testclient import TestClient

import main


@pytest.fixture(autouse=True)
def clear_sessions():
    main.sessions.clear()
    yield
    main.sessions.clear()


@pytest.fixture
def client():
    return TestClient(main.app)


def test_health_endpoint_reports_healthy(client, monkeypatch, tmp_path):
    monkeypatch.setenv("CHROMA_PATH", str(tmp_path / "missing_chroma"))
    monkeypatch.setenv("DATA_PATH", str(tmp_path / "missing_data"))
    monkeypatch.delenv("GROQ_API_KEY", raising=False)

    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert body["service"] == "MeetDoc Cura AI Backend"
    assert body["vector_database"]["ready"] is False
    assert body["knowledge_base"]["pdf_count"] == 0
    assert body["groq_configured"] is False
    assert body["active_sessions"] == 0


def test_specialties_endpoint_lists_all_eight_departments(client):
    res = client.get("/specialties")
    assert res.status_code == 200
    specialties = res.json()["specialties"]
    assert len(specialties) == 8
    assert "Cardiology & Heart Health" in specialties
    assert "Family Medicine & Primary Care" in specialties


def test_ask_rejects_blank_message(client):
    res = client.post("/ask", json={"session_id": "s-blank", "message": "   "})
    assert res.status_code == 400
    assert res.json()["detail"] == "User message cannot be empty."


def test_ask_rejects_medication_requests_without_calling_llm(client, monkeypatch):
    def fail_if_called(*args, **kwargs):
        raise AssertionError("process_session_message must not be called for medication requests")

    monkeypatch.setattr(main, "process_session_message", fail_if_called)

    res = client.post(
        "/ask",
        json={"session_id": "s-med", "message": "Which tablet should I take for fever?"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "REJECT"
    assert body["confidence"] == "REJECT"
    assert body["recommended_specialty"] == "Family Medicine & Primary Care"
    assert main.sessions["s-med"].completed is True


def test_ask_flags_emergency_keywords_and_maps_response(client, monkeypatch):
    def fake_pipeline(session, user_message, is_first_message):
        session.completed = True
        return {
            "status": "FINAL",
            "best_disease": "Heart Attack",
            "final_answer": "Seek emergency evaluation.\n\nSource: WHO Emergency Care",
            "confidence": "HIGH",
            "candidate_diseases": [{"disease": "Heart Attack", "ranking_score": 0.95}],
        }

    monkeypatch.setattr(main, "process_session_message", fake_pipeline)

    res = client.post(
        "/ask",
        json={"session_id": "s-emerg", "message": "I have crushing chest pain"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["is_emergency"] is True
    assert "CRITICAL EMERGENCY WARNING" in body["reply"]
    assert body["disease"] == "Heart Attack"
    assert body["recommended_specialty"] == "Cardiology & Heart Health"
    assert body["recommended_specialist"] == "Cardiologist"
    assert body["citation"] == "WHO Emergency Care"
    assert body["candidate_diseases"] == [{"disease": "Heart Attack", "ranking_score": 0.95}]


def test_ask_handles_missing_api_key_gracefully(client, monkeypatch):
    def raise_missing_key(session, user_message, is_first_message):
        raise ValueError("GROQ_API_KEY is not configured.")

    monkeypatch.setattr(main, "process_session_message", raise_missing_key)

    res = client.post("/ask", json={"session_id": "s-err", "message": "Persistent cough"})
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ERROR"
    assert "GROQ_API_KEY" in body["reply"]


def test_reset_session_clears_existing_and_reports_missing(client, monkeypatch):
    def fake_pipeline(session, user_message, is_first_message):
        return {
            "status": "FOLLOWUP_REQUIRED",
            "followup_question": "How long have you had these symptoms?",
            "followup_count": 1,
        }

    monkeypatch.setattr(main, "process_session_message", fake_pipeline)

    missing = client.post("/reset-session", json={"session_id": "unknown"})
    assert missing.status_code == 200
    assert missing.json()["status"] == "NOT_FOUND"

    ask_res = client.post("/ask", json={"session_id": "s-reset", "message": "Wheezing at night"})
    assert ask_res.status_code == 200
    assert "s-reset" in main.sessions

    reset_res = client.post("/reset-session", json={"session_id": "s-reset"})
    assert reset_res.status_code == 200
    assert reset_res.json() == {"session_id": "s-reset", "status": "RESET"}
    assert "s-reset" not in main.sessions


def test_api_prefixed_routes_match_vercel_service_rewrites(client, monkeypatch, tmp_path):
    monkeypatch.setenv("CHROMA_PATH", str(tmp_path / "missing_chroma"))
    monkeypatch.setenv("DATA_PATH", str(tmp_path / "missing_data"))
    monkeypatch.delenv("GROQ_API_KEY", raising=False)

    health_res = client.get("/api/health")
    assert health_res.status_code == 200
    assert health_res.json()["status"] == "healthy"

    ask_res = client.post(
        "/api/ask",
        json={"session_id": "s-api-med", "message": "Which tablet should I take for fever?"},
    )
    assert ask_res.status_code == 200
    assert ask_res.json()["status"] == "REJECT"
