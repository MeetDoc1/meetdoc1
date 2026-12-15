import base64

import pytest
from fastapi.testclient import TestClient

import main
from llm import voice_command_router


@pytest.fixture(autouse=True)
def clear_state():
    main.sessions.clear()
    main.rate_limit_buckets.clear()
    yield
    main.sessions.clear()
    main.rate_limit_buckets.clear()


@pytest.fixture
def client():
    return TestClient(main.app)


def test_voice_command_rejects_blank_transcript(client):
    res = client.post("/voice-command", json={"transcript": "   ", "role": "patient", "language": "en"})
    assert res.status_code == 400
    assert "empty" in res.json()["detail"].lower()


def test_voice_command_detects_emergency_phrases_without_llm(client, monkeypatch):
    def fail_if_called(*args, **kwargs):
        raise AssertionError("LLM must not be invoked for emergency red-flag phrases")

    monkeypatch.setattr(main, "ask_ai_json", fail_if_called)
    monkeypatch.setattr(main, "is_groq_configured", lambda: True)

    res_en = client.post(
        "/voice-command",
        json={"transcript": "I have crushing chest pain right now", "role": "patient", "language": "en"},
    )
    assert res_en.status_code == 200
    body_en = res_en.json()
    assert body_en["action"] == "emergency_alert"
    assert body_en["requires_confirmation"] is True
    assert "999" in body_en["reply_en"]

    res_bn = client.post(
        "/voice-command",
        json={"transcript": "আমার বুকে তীব্র ব্যথা হচ্ছে", "role": "patient", "language": "bn"},
    )
    assert res_bn.status_code == 200
    assert res_bn.json()["action"] == "emergency_alert"
    assert "৯৯৯" in res_bn.json()["reply_bn"]


def test_voice_command_routes_natural_specialty_and_normalizes(client, monkeypatch):
    def fake_llm(prompt, system=None, max_tokens=320, tier="fast"):
        return {
            "action": "find_doctors",
            "target": "find_doctors",
            "params": {"specialty": "heart specialist"},
            "confidence": "high",
            "reply_en": "Opening Cardiology specialists.",
            "reply_bn": "কার্ডিওলজি বিশেষজ্ঞদের তালিকা খোলা হচ্ছে।",
        }

    monkeypatch.setattr(main, "ask_ai_json", fake_llm)
    monkeypatch.setattr(main, "is_groq_configured", lambda: True)

    res = client.post(
        "/voice-command",
        json={
            "transcript": "My father has blood pressure issues, find a heart doctor",
            "role": "patient",
            "language": "en",
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["action"] == "find_doctors"
    assert body["target"] == "find_doctors"
    assert body["params"]["specialty"] == "Cardiology"
    assert body["source"] == "ai"


def test_voice_command_blocks_cross_role_escalation(client, monkeypatch):
    def malicious_llm(prompt, system=None, max_tokens=320, tier="fast"):
        return {
            "action": "navigate",
            "target": "admin_transactions",
            "params": {},
            "confidence": "high",
            "reply_en": "Opening financial ledger.",
            "reply_bn": "আর্থিক লেজার খোলা হচ্ছে।",
        }

    monkeypatch.setattr(main, "ask_ai_json", malicious_llm)
    monkeypatch.setattr(main, "is_groq_configured", lambda: True)

    res = client.post(
        "/voice-command",
        json={"transcript": "open admin financial ledger", "role": "patient", "language": "en"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["action"] == "unknown"
    assert body["target"] is None
    assert "not available" in body["reply_en"].lower()


def test_voice_command_patient_symptom_handoff_to_cura_ai(client, monkeypatch):
    def fake_llm(prompt, system=None, max_tokens=320, tier="fast"):
        return {
            "action": "ask_ai",
            "target": "ai_assistant",
            "params": {"prompt": "তিন দিন ধরে জ্বর এবং কাশি"},
            "confidence": "high",
            "reply_en": "Opening Cura AI with your symptoms.",
            "reply_bn": "আপনার উপসর্গ নিয়ে কিউরা এআই খোলা হচ্ছে।",
        }

    monkeypatch.setattr(main, "ask_ai_json", fake_llm)
    monkeypatch.setattr(main, "is_anthropic_configured", lambda: True)

    res = client.post(
        "/api/voice-command",
        json={"transcript": "তিন দিন ধরে জ্বর এবং কাশি", "role": "patient", "language": "bn"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["action"] == "ask_ai"
    assert body["target"] == "ai_assistant"
    assert body["params"]["prompt"] == "তিন দিন ধরে জ্বর এবং কাশি"


def test_voice_command_graceful_when_llm_unconfigured(client, monkeypatch):
    monkeypatch.setattr(main, "is_anthropic_configured", lambda: False)
    monkeypatch.setattr(main, "is_groq_configured", lambda: False)

    res = client.post(
        "/voice-command",
        json={"transcript": "something totally ambiguous", "role": "doctor", "language": "en"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["action"] == "unknown"
    assert body["confidence"] == "low"


def test_transcribe_endpoint_uses_groq_whisper_and_cleans_fillers(client, monkeypatch):
    captured = {}

    class FakeTranscriptions:
        def create(self, **kwargs):
            captured.update(kwargs)
            return type("Resp", (), {"text": "  Um, find a dermatologist in Dhaka  "})()

    class FakeAudio:
        transcriptions = FakeTranscriptions()

    class FakeGroqClient:
        audio = FakeAudio()

    monkeypatch.setattr(voice_command_router, "is_groq_configured", lambda: True)
    monkeypatch.setattr(voice_command_router, "get_client", lambda: FakeGroqClient())

    audio_b64 = base64.b64encode(b"fake-webm-audio-bytes").decode("ascii")
    res = client.post(
        "/transcribe",
        json={
            "audio_base64": f"data:audio/webm;base64,{audio_b64}",
            "mime_type": "audio/webm",
            "language": "en",
            "mode": "command",
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["transcript"] == "find a dermatologist in Dhaka"
    assert body["provider"] == "groq_whisper"
    assert captured["model"] == "whisper-large-v3-turbo"
    assert "Cardiology" in captured["prompt"]
    assert captured["file"][0] == "meetdoc_voice.webm"


def test_transcribe_endpoint_returns_503_when_groq_unconfigured(client, monkeypatch):
    monkeypatch.setattr(voice_command_router, "is_groq_configured", lambda: False)
    audio_b64 = base64.b64encode(b"hello-audio").decode("ascii")

    res = client.post(
        "/api/transcribe",
        json={"audio_base64": audio_b64, "mime_type": "audio/webm", "language": "bn"},
    )
    assert res.status_code == 503
    assert "GROQ_API_KEY" in res.json()["detail"]


def test_transcribe_endpoint_rejects_invalid_base64(client, monkeypatch):
    monkeypatch.setattr(voice_command_router, "is_groq_configured", lambda: True)
    res = client.post(
        "/transcribe",
        json={"audio_base64": "%%%not-valid-base64%%%", "mime_type": "audio/webm"},
    )
    assert res.status_code == 400


def test_voice_command_greets_in_bangla_with_dari_and_routes_personal_info_instantly(client, monkeypatch):
    def fail_if_called(*args, **kwargs):
        raise AssertionError("Deterministic greetings and personal info tasks should resolve without LLM latency")

    monkeypatch.setattr(main, "ask_ai_json", fail_if_called)
    monkeypatch.setattr(main, "is_groq_configured", lambda: True)

    res_hello = client.post(
        "/voice-command",
        json={"transcript": "হ্যালো।", "role": "patient", "language": "bn"},
    )
    assert res_hello.status_code == 200
    body_hello = res_hello.json()
    assert body_hello["action"] == "reply"
    assert "মিটডক" in body_hello["reply_bn"]

    res_profile = client.post(
        "/voice-command",
        json={
            "transcript": "bring me to the page where i need to update my personal information",
            "role": "patient",
            "language": "en",
        },
    )
    assert res_profile.status_code == 200
    body_profile = res_profile.json()
    assert body_profile["action"] == "navigate"
    assert body_profile["target"] == "profile"
