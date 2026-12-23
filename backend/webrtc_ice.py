"""Free cross-network WebRTC ICE (STUN + TURN) server resolution for MeetDoc.

Supports zero-config free STUN + public OpenRelay fallback as well as free-tier
dedicated TURN providers (Cloudflare Realtime TURN 1 TB/mo, Metered 20 GB/mo,
or custom coturn JSON config) without exposing API secrets to browser clients.
"""

from __future__ import annotations

import json
import logging
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

DEFAULT_STUN_SERVERS: List[Dict[str, Any]] = [
    {"urls": "stun:stun.l.google.com:19302"},
    {"urls": "stun:stun1.l.google.com:19302"},
    {"urls": "stun:stun2.l.google.com:19302"},
    {"urls": "stun:stun3.l.google.com:19302"},
    {"urls": "stun:stun4.l.google.com:19302"},
    {"urls": "stun:stun.cloudflare.com:3478"},
    {"urls": "stun:stun.relay.metered.ca:80"},
]

# Official Metered Open Relay free community TURN endpoints (ports 80 & 443
# UDP/TCP/TLS traverse carrier-grade NATs and symmetric mobile firewalls).
PUBLIC_OPENRELAY_TURN_SERVERS: List[Dict[str, Any]] = [
    {
        "urls": "turns:openrelay.metered.ca:443?transport=tcp",
        "username": "openrelayproject",
        "credential": "openrelayproject",
    },
    {
        "urls": "turn:openrelay.metered.ca:443?transport=tcp",
        "username": "openrelayproject",
        "credential": "openrelayproject",
    },
    {
        "urls": "turn:openrelay.metered.ca:443",
        "username": "openrelayproject",
        "credential": "openrelayproject",
    },
    {
        "urls": "turn:openrelay.metered.ca:80",
        "username": "openrelayproject",
        "credential": "openrelayproject",
    },
]

_CACHE_LOCK = threading.Lock()
_ICE_CACHE: Dict[str, Any] = {
    "signature": "",
    "expires_at": 0.0,
    "payload": None,
}


def clear_ice_cache() -> None:
    """Clear the in-memory ICE credential cache (mainly for tests)."""
    with _CACHE_LOCK:
        _ICE_CACHE["signature"] = ""
        _ICE_CACHE["expires_at"] = 0.0
        _ICE_CACHE["payload"] = None


def _is_truthy(val: Optional[str]) -> bool:
    return (val or "").strip().lower() in {"1", "true", "yes", "on"}


def _has_turn_entry(servers: List[Dict[str, Any]]) -> bool:
    for entry in servers:
        urls = entry.get("urls")
        url_list = urls if isinstance(urls, list) else ([urls] if isinstance(urls, str) else [])
        for url in url_list:
            lower = str(url).strip().lower()
            if lower.startswith("turn:") or lower.startswith("turns:"):
                return True
    return False


def _merge_with_stun(servers: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    merged: List[Dict[str, Any]] = []
    seen = set()

    for entry in [*DEFAULT_STUN_SERVERS, *servers]:
        if not isinstance(entry, dict) or not entry.get("urls"):
            continue
        key = json.dumps(entry, sort_keys=True)
        if key in seen:
            continue
        seen.add(key)
        merged.append(entry)
    return merged


def _parse_custom_ice_json(raw_json: str) -> Optional[List[Dict[str, Any]]]:
    try:
        parsed = json.loads(raw_json)
    except Exception:
        return None
    if isinstance(parsed, dict) and isinstance(parsed.get("iceServers"), list):
        return [item for item in parsed["iceServers"] if isinstance(item, dict) and item.get("urls")]
    if isinstance(parsed, list):
        return [item for item in parsed if isinstance(item, dict) and item.get("urls")]
    return None


def _fetch_cloudflare_turn(key_id: str, api_token: str, ttl: int = 3600) -> Tuple[List[Dict[str, Any]], int]:
    quoted_key = urllib.parse.quote(key_id, safe="")
    endpoint = f"https://rtc.live.cloudflare.com/v1/turn/keys/{quoted_key}/credentials/generate-ice-servers"
    body = json.dumps({"ttl": ttl}).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {api_token}",
            "Content-Type": "application/json",
            "User-Agent": "MeetDoc-WebRTC/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=5.0) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    raw_servers = data.get("iceServers")
    if isinstance(raw_servers, dict):
        raw_servers = [raw_servers]
    if not isinstance(raw_servers, list):
        raise ValueError("Cloudflare TURN response missing iceServers list")
    cleaned = [item for item in raw_servers if isinstance(item, dict) and item.get("urls")]
    return cleaned, ttl


def _fetch_metered_turn(domain: str, api_key: str) -> Tuple[List[Dict[str, Any]], int]:
    clean_domain = domain.strip().removeprefix("https://").removeprefix("http://").rstrip("/")
    query = urllib.parse.urlencode({"apiKey": api_key})
    endpoint = f"https://{clean_domain}/api/v1/turn/credentials?{query}"
    req = urllib.request.Request(
        endpoint,
        method="GET",
        headers={"User-Agent": "MeetDoc-WebRTC/1.0"},
    )
    with urllib.request.urlopen(req, timeout=5.0) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    if not isinstance(data, list):
        raise ValueError("Metered TURN response is not a list")
    cleaned = [item for item in data if isinstance(item, dict) and item.get("urls")]
    return cleaned, 900


def _build_static_turn_servers() -> Optional[List[Dict[str, Any]]]:
    raw_urls = (os.getenv("TURN_URLS") or "").strip()
    if not raw_urls:
        return None
    urls = [u.strip() for u in raw_urls.split(",") if u.strip()]
    if not urls:
        return None
    entry: Dict[str, Any] = {"urls": urls}
    username = (os.getenv("TURN_USERNAME") or "").strip()
    credential = (os.getenv("TURN_CREDENTIAL") or "").strip()
    if username:
        entry["username"] = username
    if credential:
        entry["credential"] = credential
    return [entry]


def get_ice_configuration() -> Dict[str, Any]:
    """Return WebRTC iceServers plus metadata using free-tier TURN providers or fallback."""
    custom_json = (os.getenv("WEBRTC_ICE_SERVERS_JSON") or "").strip()
    cf_key_id = (os.getenv("CLOUDFLARE_TURN_KEY_ID") or "").strip()
    cf_token = (os.getenv("CLOUDFLARE_TURN_API_TOKEN") or "").strip()
    metered_domain = (os.getenv("METERED_TURN_DOMAIN") or "").strip()
    metered_key = (os.getenv("METERED_TURN_API_KEY") or "").strip()
    static_turn_urls = (os.getenv("TURN_URLS") or "").strip()
    disable_openrelay = _is_truthy(os.getenv("DISABLE_PUBLIC_OPENRELAY_TURN"))

    signature = "|".join(
        [
            custom_json,
            cf_key_id,
            "1" if cf_token else "0",
            metered_domain,
            "1" if metered_key else "0",
            static_turn_urls,
            "1" if disable_openrelay else "0",
        ]
    )

    now = time.monotonic()
    with _CACHE_LOCK:
        if (
            _ICE_CACHE["payload"] is not None
            and _ICE_CACHE["signature"] == signature
            and now < float(_ICE_CACHE["expires_at"])
        ):
            return _ICE_CACHE["payload"]

    servers: List[Dict[str, Any]] = []
    provider = "stun_only"
    ttl_seconds = 3600

    # 1. Explicit JSON override
    if custom_json:
        parsed_custom = _parse_custom_ice_json(custom_json)
        if parsed_custom:
            servers = parsed_custom
            provider = "custom"

    # 2. Cloudflare Realtime TURN (1 TB/month free tier)
    if not servers and cf_key_id and cf_token:
        try:
            servers, ttl_seconds = _fetch_cloudflare_turn(cf_key_id, cf_token)
            provider = "cloudflare"
        except (urllib.error.URLError, TimeoutError, ValueError, Exception) as exc:
            logger.warning("Cloudflare TURN credential fetch failed, falling back: %s", exc)

    # 3. Metered.ca dedicated TURN (20 GB/month free plan)
    if not servers and metered_domain and metered_key:
        try:
            servers, ttl_seconds = _fetch_metered_turn(metered_domain, metered_key)
            provider = "metered"
        except (urllib.error.URLError, TimeoutError, ValueError, Exception) as exc:
            logger.warning("Metered TURN credential fetch failed, falling back: %s", exc)

    # 4. Static TURN URLs (e.g. self-hosted coturn)
    if not servers:
        static_servers = _build_static_turn_servers()
        if static_servers:
            servers = static_servers
            provider = "coturn"

    # 5. Zero-config free Metered Open Relay TURN fallback so cross-Wi-Fi calls work immediately
    if not _has_turn_entry(servers) and not disable_openrelay:
        servers = [*servers, *PUBLIC_OPENRELAY_TURN_SERVERS]
        provider = "openrelay"

    merged = _merge_with_stun(servers)
    payload = {
        "iceServers": merged,
        "provider": provider,
        "hasTurn": _has_turn_entry(merged),
        "ttlSeconds": ttl_seconds,
    }

    cache_ttl = max(30, min(ttl_seconds - 120, 3000))
    with _CACHE_LOCK:
        _ICE_CACHE["signature"] = signature
        _ICE_CACHE["expires_at"] = time.monotonic() + cache_ttl
        _ICE_CACHE["payload"] = payload

    return payload
