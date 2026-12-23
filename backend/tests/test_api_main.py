import os
import tomllib

import pytest
from fastapi.testclient import TestClient

import main


@pytest.fixture(autouse=True)
def clear_sessions():
    main.sessions.clear()
    main.rate_limit_buckets.clear()
    yield
    main.sessions.clear()
    main.rate_limit_buckets.clear()


@pytest.fixture
def client():
    return TestClient(main.app)


def test_health_endpoint_reports_healthy(client, monkeypatch, tmp_path):
    monkeypatch.setenv("CHROMA_PATH", str(tmp_path / "missing_chroma"))
    monkeypatch.setenv("DATA_PATH", str(tmp_path / "missing_data"))
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)

    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert body["service"] == "MeetDoc Cura AI Backend"
    assert body["vector_database"]["ready"] is False
    assert body["knowledge_base"]["pdf_count"] == 0
    assert body["groq_configured"] is False
    assert body["anthropic_configured"] is False
    assert body["ai_ready"] is False
    assert body["active_sessions"] == 0


def test_specialties_endpoint_lists_all_twenty_departments(client):
    res = client.get("/specialties")
    assert res.status_code == 200
    specialties = res.json()["specialties"]
    assert len(specialties) == 20
    assert "Cardiology" in specialties
    assert "General Medicine" in specialties
    assert "Gynecology & Obstetrics" in specialties
    assert "Radiology" in specialties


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
    assert body["recommended_specialty"] == "General Medicine"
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
    assert body["recommended_specialty"] == "Cardiology"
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


def test_draft_soap_endpoint_returns_structured_notes(client, monkeypatch):
    def fake_ask_json(*args, **kwargs):
        return {
            "soap_notes": "Subjective: Dry cough x3d.\nObjective: Alert.\nAssessment: Viral URI.\nPlan: Fluids.",
            "suggested_diagnosis": "Viral Upper Respiratory Infection",
            "patient_advice": "Drink warm fluids and rest.",
            "patient_advice_bn": "পর্যাপ্ত বিশ্রাম নিন ও উষ্ণ পানি পান করুন।",
        }

    monkeypatch.setattr(main, "ask_ai_json", fake_ask_json)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-test-key")

    res = client.post(
        "/api/draft-soap",
        json={
            "patient_name": "Mahin Ahmad",
            "chief_complaint": "Dry cough",
            "chat_transcript": [{"senderRole": "patient", "text": "Coughing for 3 days"}],
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "OK"
    assert "Viral URI" in body["soap_notes"]
    assert body["suggested_diagnosis"] == "Viral Upper Respiratory Infection"
    assert body["provider"] == "anthropic"


def test_interpret_record_endpoint_validates_and_returns_bilingual_summary(client, monkeypatch):
    bad = client.post("/api/interpret-record", json={"title": "CBC"})
    assert bad.status_code == 400

    def fake_analyze(*args, **kwargs):
        return {
            "summary": "Hemoglobin is within reference range.",
            "summary_bn": "হিমোগ্লোবিন স্বাভাবিক মাত্রায় রয়েছে।",
            "findings": ["Hb 13.8 g/dL (Normal)"],
            "findings_bn": ["হিমোগ্লোবিন ১৩.৮ g/dL (স্বাভাবিক)"],
            "disclaimer": "Discuss with your physician.",
        }

    monkeypatch.setattr(main, "analyze_medical_document", fake_analyze)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-test-key")

    ok = client.post(
        "/api/interpret-record",
        json={"title": "Complete Blood Count", "record_type": "Lab Report", "text_excerpt": "Hb 13.8"},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["status"] == "OK"
    assert body["findings"] == ["Hb 13.8 g/dL (Normal)"]
    assert body["provider"] == "anthropic"


def test_ai_rate_limiter_blocks_bursts(client, monkeypatch):
    monkeypatch.setenv("AI_RATE_LIMIT_PER_MIN", "2")
    assert client.post("/ask", json={"session_id": "rl-1", "message": "Which tablet?"}).status_code == 200
    assert client.post("/ask", json={"session_id": "rl-2", "message": "Which syrup?"}).status_code == 200
    blocked = client.post("/ask", json={"session_id": "rl-3", "message": "Which capsule?"})
    assert blocked.status_code == 429


def test_security_headers_and_cors_allowlist(client):
    res = client.get("/health", headers={"Origin": "https://evil.example.com"})
    assert res.status_code == 200
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert res.headers.get("x-frame-options") == "DENY"
    assert res.headers.get("cache-control") == "no-store"
    assert res.headers.get("access-control-allow-origin") != "*"

    allowed = client.get("/health", headers={"Origin": "https://meetdoc-live.vercel.app"})
    assert allowed.headers.get("access-control-allow-origin") == "https://meetdoc-live.vercel.app"


def test_pyproject_declares_vercel_runtime_dependencies():
    pyproject_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "pyproject.toml")
    with open(pyproject_path, "rb") as fh:
        data = tomllib.load(fh)
    deps = " ".join(data["project"]["dependencies"]).lower()
    for pkg in ("fastapi", "anthropic", "groq", "pydantic", "pypdf", "python-dotenv"):
        assert pkg in deps


def test_ask_returns_medlineplus_citation_and_accurate_specialist_reason(client, monkeypatch):
    def fake_medline_pipeline(session, user_message, is_first_message):
        session.completed = True
        return {
            "status": "FINAL",
            "best_disease": "Urinary Tract Infections",
            "final_answer": "A urinary tract infection can cause burning during urination.",
            "confidence": "HIGH",
            "citation": "NIH MedlinePlus — Urinary Tract Infections (https://medlineplus.gov/urinarytractinfections.html)",
            "knowledge_source": "NIH MedlinePlus",
            "candidate_diseases": [{"disease": "Urinary Tract Infections", "ranking_score": 0.91}],
        }

    monkeypatch.setattr(main, "process_session_message", fake_medline_pipeline)

    res = client.post(
        "/api/ask",
        json={"session_id": "s-uti", "message": "I have painful burning urination"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["recommended_specialist"] == "Urologist"
    assert body["knowledge_source"] == "NIH MedlinePlus"
    assert "medlineplus.gov/urinarytractinfections.html" in body["citation"]
    assert body["specialist_reason"]


def test_ask_strips_fake_disease_when_llm_refuses_and_withholds_low_conf_lockin(client, monkeypatch):
    def fake_refusal_pipeline(session, user_message, is_first_message):
        session.update_symptom_state(["Abdominal pain", "Dark urine"], ["Fever"])
        refusal_text = (
            "I'm Kiro, a software development assistant — medical diagnosis is outside what I should be doing."
        )
        return {
            "status": "FINAL",
            "best_disease": "Typhoid Fever",
            "confidence": "MEDIUM",
            "final_answer": refusal_text,
            "present_symptoms": session.present_symptoms,
            "ruled_out_symptoms": session.ruled_out_symptoms,
        }

    monkeypatch.setattr(main, "process_session_message", fake_refusal_pipeline)
    refusal_res = client.post("/api/ask", json={"session_id": "s-kiro", "message": "Severe abdominal pain"})
    assert refusal_res.status_code == 200
    body = refusal_res.json()
    assert body["status"] == "FALLBACK"
    assert body["disease"] is None
    assert body["confidence"] is None
    assert body["recommended_specialist"] == "General Physician"
    assert "kiro" not in body["reply"].lower()
    assert body["present_symptoms"] == ["Abdominal pain", "Dark urine"]
    assert body["ruled_out_symptoms"] == ["Fever"]

    def fake_low_conf_followup(session, user_message, is_first_message):
        return {
            "status": "FOLLOWUP_REQUIRED",
            "confidence": "LOW",
            "best_disease": "Pneumonia",
            "followup_question": "Have you noticed muscle weakness or dark urine?",
            "present_symptoms": ["Abdominal pain"],
            "ruled_out_symptoms": ["Fever"],
        }

    monkeypatch.setattr(main, "process_session_message", fake_low_conf_followup)
    fu_res = client.post("/api/ask", json={"session_id": "s-low", "message": "Severe abdominal pain"})
    assert fu_res.status_code == 200
    fu_body = fu_res.json()
    assert fu_body["status"] == "FOLLOWUP_REQUIRED"
    assert fu_body["disease"] is None
    assert fu_body["recommended_specialist"] is None
    assert fu_body["present_symptoms"] == ["Abdominal pain"]


def test_ask_terminates_session_on_mid_conversation_emergency(client, monkeypatch):
    def fake_followup_then_emergency(session, user_message, is_first_message):
        if is_first_message:
            session.pending_followup_question = "Any chest pressure?"
            return {
                "status": "FOLLOWUP_REQUIRED",
                "confidence": "LOW",
                "followup_question": "Any chest pressure?",
                "present_symptoms": ["Abdominal pain"],
                "ruled_out_symptoms": [],
            }
        return {
            "status": "FOLLOWUP_REQUIRED",
            "confidence": "LOW",
            "best_disease": None,
            "followup_question": "Anything else?",
            "present_symptoms": ["Abdominal pain", "Chest pain"],
            "ruled_out_symptoms": [],
        }

    monkeypatch.setattr(main, "process_session_message", fake_followup_then_emergency)
    t1 = client.post("/api/ask", json={"session_id": "s-emg-2", "message": "Severe abdominal pain"})
    assert t1.status_code == 200
    assert main.sessions["s-emg-2"].completed is False

    t2 = client.post(
        "/api/ask",
        json={"session_id": "s-emg-2", "message": "I now have crushing chest pain"},
    )
    assert t2.status_code == 200
    b2 = t2.json()
    assert b2["is_emergency"] is True
    assert b2["status"] == "FINAL"
    assert main.sessions["s-emg-2"].completed is True


def test_webrtc_ice_servers_defaults_to_free_stun_and_openrelay_turn(client, monkeypatch):
    import webrtc_ice

    webrtc_ice.clear_ice_cache()
    for var in (
        "WEBRTC_ICE_SERVERS_JSON",
        "CLOUDFLARE_TURN_KEY_ID",
        "CLOUDFLARE_TURN_API_TOKEN",
        "METERED_TURN_DOMAIN",
        "METERED_TURN_API_KEY",
        "TURN_URLS",
        "DISABLE_PUBLIC_OPENRELAY_TURN",
    ):
        monkeypatch.delenv(var, raising=False)

    res = client.get("/api/webrtc/ice-servers")
    assert res.status_code == 200
    body = res.json()
    assert body["provider"] == "openrelay"
    assert body["hasTurn"] is True
    urls = [item.get("urls") for item in body["iceServers"]]
    assert "stun:stun.l.google.com:19302" in urls
    assert "turn:openrelay.metered.ca:443?transport=tcp" in urls

    res_alias = client.get("/webrtc/ice-servers")
    assert res_alias.status_code == 200
    assert res_alias.json()["hasTurn"] is True


def test_webrtc_ice_servers_supports_cloudflare_turn_and_disable_openrelay(client, monkeypatch):
    import webrtc_ice

    webrtc_ice.clear_ice_cache()
    monkeypatch.setenv("CLOUDFLARE_TURN_KEY_ID", "cf-key-1")
    monkeypatch.setenv("CLOUDFLARE_TURN_API_TOKEN", "cf-secret-token")
    monkeypatch.setattr(
        webrtc_ice,
        "_fetch_cloudflare_turn",
        lambda key_id, token: (
            [
                {
                    "urls": [
                        "turn:turn.cloudflare.com:3478?transport=udp",
                        "turns:turn.cloudflare.com:5349?transport=tcp",
                    ],
                    "username": "ephemeral-user",
                    "credential": "ephemeral-cred",
                }
            ],
            3600,
        ),
    )

    res = client.get("/api/webrtc/ice-servers")
    assert res.status_code == 200
    cf_body = res.json()
    assert cf_body["provider"] == "cloudflare"
    assert cf_body["hasTurn"] is True
    assert any(
        isinstance(s.get("urls"), list) and any("turn.cloudflare.com" in u for u in s["urls"])
        for s in cf_body["iceServers"]
    )

    webrtc_ice.clear_ice_cache()
    monkeypatch.delenv("CLOUDFLARE_TURN_KEY_ID")
    monkeypatch.delenv("CLOUDFLARE_TURN_API_TOKEN")
    monkeypatch.setenv("DISABLE_PUBLIC_OPENRELAY_TURN", "true")

    res_stun = client.get("/api/webrtc/ice-servers")
    assert res_stun.status_code == 200
    stun_body = res_stun.json()
    assert stun_body["provider"] == "stun_only"
    assert stun_body["hasTurn"] is False
