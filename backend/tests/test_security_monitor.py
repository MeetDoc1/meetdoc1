import pytest
from fastapi.testclient import TestClient

import main


@pytest.fixture(autouse=True)
def clean_security_state(monkeypatch, tmp_path):
    main.security_monitor._store_path = str(tmp_path / "blocked_ips.json")
    main.security_monitor.reset()
    main.rate_limit_buckets.clear()
    yield
    main.security_monitor.reset()
    main.rate_limit_buckets.clear()


@pytest.fixture
def client():
    return TestClient(main.app)


def test_security_overview_requires_admin_role(client):
    res_anon = client.get("/security/overview")
    assert res_anon.status_code == 403

    res_patient = client.get("/security/overview", headers={"X-MeetDoc-Role": "patient"})
    assert res_patient.status_code == 403

    res_admin = client.get(
        "/security/overview",
        headers={"X-MeetDoc-Role": "admin", "X-MeetDoc-User": "System Admin"},
    )
    assert res_admin.status_code == 200
    assert "summary" in res_admin.json()


def test_tracks_web_and_mobile_ips_and_blocks_immediately(client):
    # Web patient heartbeat
    r1 = client.post(
        "/api/security/heartbeat",
        headers={"X-Forwarded-For": "103.145.88.21", "X-Client-Platform": "web"},
        json={"platform": "web", "role": "patient", "user_label": "Rahim", "route": "/patient/dashboard"},
    )
    assert r1.status_code == 200

    # Mobile doctor heartbeat
    r2 = client.post(
        "/api/security/heartbeat",
        headers={"X-Forwarded-For": "45.248.151.12", "X-Client-Platform": "mobile"},
        json={"platform": "mobile", "role": "doctor", "user_label": "Dr. Karim", "route": "/doctor"},
    )
    assert r2.status_code == 200

    # Admin inspects live overview
    overview = client.get(
        "/api/security/overview",
        headers={"X-Forwarded-For": "10.0.0.1", "X-MeetDoc-Role": "admin"},
    ).json()
    assert overview["summary"]["web_ips"] >= 1
    assert overview["summary"]["mobile_ips"] >= 1
    tracked_ips = {item["ip"]: item for item in overview["ips"]}
    assert tracked_ips["103.145.88.21"]["platform"] == "web"
    assert tracked_ips["45.248.151.12"]["platform"] == "mobile"

    # Admin blocks 103.145.88.21
    blk = client.post(
        "/api/security/block",
        headers={"X-Forwarded-For": "10.0.0.1", "X-MeetDoc-Role": "admin", "X-MeetDoc-User": "Chief Admin"},
        json={"ip": "103.145.88.21", "reason": "Suspicious burst traffic", "duration_minutes": 60},
    )
    assert blk.status_code == 200
    assert blk.json()["status"] == "blocked"

    # Next request from blocked IP is immediately rejected with HTTP 403
    blocked_call = client.get("/specialties", headers={"X-Forwarded-For": "103.145.88.21"})
    assert blocked_call.status_code == 403
    assert blocked_call.json()["blocked"] is True

    # Unblock restores access immediately
    unblk = client.post(
        "/api/security/unblock",
        headers={"X-Forwarded-For": "10.0.0.1", "X-MeetDoc-Role": "admin"},
        json={"ip": "103.145.88.21"},
    )
    assert unblk.status_code == 200
    assert unblk.json()["status"] == "unblocked"

    restored_call = client.get("/specialties", headers={"X-Forwarded-For": "103.145.88.21"})
    assert restored_call.status_code == 200


def test_self_block_protection_prevents_admin_lockout(client):
    res = client.post(
        "/security/block",
        headers={"X-Forwarded-For": "10.0.0.99", "X-MeetDoc-Role": "admin"},
        json={"ip": "10.0.0.99", "reason": "Accidental self block", "duration_minutes": 60},
    )
    assert res.status_code == 400
    assert "self-block" in res.json()["detail"].lower()


def test_simulate_threat_surfaces_high_risk_alert_at_top(client):
    sim = client.post(
        "/api/security/simulate-threat",
        headers={"X-Forwarded-For": "10.0.0.1", "X-MeetDoc-Role": "admin"},
        json={"ip": "185.220.101.42", "platform": "web"},
    )
    assert sim.status_code == 200
    rec = sim.json()["record"]
    assert rec["risk_level"] == "SUSPICIOUS"
    assert rec["risk_score"] >= 65

    overview = client.get(
        "/api/security/overview",
        headers={"X-Forwarded-For": "10.0.0.1", "X-MeetDoc-Role": "admin"},
    ).json()
    assert overview["summary"]["suspicious_count"] >= 1
    assert overview["alerts"][0]["ip"] == "185.220.101.42"
