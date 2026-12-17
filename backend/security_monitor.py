"""
MeetDoc Live IP Telemetry, Automatic Suspicious-Activity Risk Scoring, and
Instant IP Blocker (7-day retention aligned, self-block protected).
"""

from __future__ import annotations

import ipaddress
import json
import os
import time
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Deque, Dict, List, Optional

MAX_TRACKED_IPS = 1000
MAX_RECENT_EVENTS_PER_IP = 12
RETENTION_SECONDS = 7 * 24 * 3600  # 7-day retention policy


def _iso_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _detect_platform(header_platform: Optional[str], user_agent: str) -> str:
    cleaned = (header_platform or "").strip().lower()
    if cleaned in {"web", "mobile", "android", "ios", "api"}:
        if cleaned in {"android", "ios"}:
            return "mobile"
        return cleaned

    ua = (user_agent or "").lower()
    if any(tok in ua for tok in ("dart/", "flutter", "android", "iphone", "ipad", "okhttp")):
        return "mobile"
    if any(tok in ua for tok in ("mozilla/", "chrome/", "safari/", "edg/", "firefox/")):
        return "web"
    return "api"


def normalize_ip(raw_ip: str) -> str:
    candidate = (raw_ip or "").strip().split(",")[0].strip()
    if not candidate:
        return "unknown"
    # Strip IPv4-mapped IPv6 prefix (::ffff:127.0.0.1 -> 127.0.0.1)
    if candidate.lower().startswith("::ffff:"):
        candidate = candidate[7:]
    try:
        return str(ipaddress.ip_address(candidate))
    except ValueError:
        return candidate[:64]


def is_valid_ip_string(raw_ip: str) -> bool:
    candidate = (raw_ip or "").strip()
    if not candidate:
        return False
    if candidate.lower().startswith("::ffff:"):
        candidate = candidate[7:]
    try:
        ipaddress.ip_address(candidate)
        return True
    except ValueError:
        return False


@dataclass
class BlockedIpEntry:
    ip: str
    reason: str
    blocked_by: str
    blocked_at: str
    expires_at: Optional[str] = None  # None => permanent
    expires_ts: Optional[float] = None
    blocked_hits: int = 0

    def is_expired(self, now_ts: float) -> bool:
        return self.expires_ts is not None and now_ts >= self.expires_ts

    def to_dict(self, now_ts: Optional[float] = None) -> Dict[str, Any]:
        ts = now_ts if now_ts is not None else time.time()
        remaining_minutes: Optional[int] = None
        if self.expires_ts is not None:
            remaining_minutes = max(0, int((self.expires_ts - ts) / 60.0 + 0.99))
        return {
            "ip": self.ip,
            "reason": self.reason,
            "blocked_by": self.blocked_by,
            "blocked_at": self.blocked_at,
            "expires_at": self.expires_at,
            "remaining_minutes": remaining_minutes,
            "permanent": self.expires_ts is None,
            "blocked_hits": self.blocked_hits,
        }


@dataclass
class IpActivityRecord:
    ip: str
    platform: str = "web"
    user_label: str = "Anonymous"
    user_role: str = "public"
    user_agent: str = ""
    first_seen: str = field(default_factory=_iso_now)
    last_seen: str = field(default_factory=_iso_now)
    last_seen_ts: float = field(default_factory=time.time)
    total_requests: int = 0
    unauthorized_count: int = 0
    rate_limit_hits: int = 0
    server_error_count: int = 0
    blocked_hits: int = 0
    recent_timestamps: Deque[float] = field(default_factory=deque)
    recent_events: Deque[Dict[str, Any]] = field(default_factory=lambda: deque(maxlen=MAX_RECENT_EVENTS_PER_IP))


class SecurityMonitor:
    """In-memory + JSON-backed real-time IP telemetry, risk scoring, and instant blocking."""

    def __init__(self, store_path: Optional[str] = None) -> None:
        self._store_path = store_path
        self._records: Dict[str, IpActivityRecord] = {}
        self._blocked: Dict[str, BlockedIpEntry] = {}
        self._total_blocked_hits: int = 0
        self._load_blocked_store()

    def _load_blocked_store(self) -> None:
        if not self._store_path or not os.path.exists(self._store_path):
            return
        try:
            with open(self._store_path, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            now_ts = time.time()
            for item in data if isinstance(data, list) else []:
                if not isinstance(item, dict) or not item.get("ip"):
                    continue
                entry = BlockedIpEntry(
                    ip=normalize_ip(str(item["ip"])),
                    reason=str(item.get("reason") or "Blocked by Admin"),
                    blocked_by=str(item.get("blocked_by") or "Admin"),
                    blocked_at=str(item.get("blocked_at") or _iso_now()),
                    expires_at=item.get("expires_at"),
                    expires_ts=item.get("expires_ts"),
                    blocked_hits=int(item.get("blocked_hits") or 0),
                )
                if not entry.is_expired(now_ts):
                    self._blocked[entry.ip] = entry
        except Exception:
            pass

    def _save_blocked_store(self) -> None:
        if not self._store_path:
            return
        try:
            payload = [
                {
                    "ip": e.ip,
                    "reason": e.reason,
                    "blocked_by": e.blocked_by,
                    "blocked_at": e.blocked_at,
                    "expires_at": e.expires_at,
                    "expires_ts": e.expires_ts,
                    "blocked_hits": e.blocked_hits,
                }
                for e in self._blocked.values()
            ]
            with open(self._store_path, "w", encoding="utf-8") as fh:
                json.dump(payload, fh, indent=2)
        except Exception:
            pass

    def reset(self) -> None:
        """Clear runtime state (used by automated tests)."""
        self._records.clear()
        self._blocked.clear()
        self._total_blocked_hits = 0

    def _prune_expired(self, now_ts: float) -> None:
        expired_blocks = [ip for ip, entry in self._blocked.items() if entry.is_expired(now_ts)]
        if expired_blocks:
            for ip in expired_blocks:
                del self._blocked[ip]
            self._save_blocked_store()

        stale_ips = [ip for ip, rec in self._records.items() if (now_ts - rec.last_seen_ts) > RETENTION_SECONDS]
        for ip in stale_ips:
            del self._records[ip]

        if len(self._records) > MAX_TRACKED_IPS:
            oldest = sorted(self._records.values(), key=lambda r: r.last_seen_ts)[
                : len(self._records) - MAX_TRACKED_IPS
            ]
            for rec in oldest:
                self._records.pop(rec.ip, None)

    def get_active_block(self, raw_ip: str) -> Optional[BlockedIpEntry]:
        ip = normalize_ip(raw_ip)
        entry = self._blocked.get(ip)
        if not entry:
            return None
        now_ts = time.time()
        if entry.is_expired(now_ts):
            del self._blocked[ip]
            self._save_blocked_store()
            return None
        return entry

    def record_blocked_attempt(self, raw_ip: str, method: str, path: str, platform: str = "web") -> None:
        ip = normalize_ip(raw_ip)
        now_ts = time.time()
        entry = self._blocked.get(ip)
        if entry:
            entry.blocked_hits += 1
        self._total_blocked_hits += 1

        rec = self._records.get(ip)
        if rec is None:
            rec = IpActivityRecord(ip=ip, platform=platform)
            self._records[ip] = rec
        rec.blocked_hits += 1
        rec.last_seen = _iso_now()
        rec.last_seen_ts = now_ts
        rec.recent_events.appendleft(
            {
                "method": method,
                "path": path,
                "status": 403,
                "time": rec.last_seen,
                "blocked": True,
            }
        )

    def record_request(
        self,
        raw_ip: str,
        method: str,
        path: str,
        status_code: int,
        header_platform: Optional[str] = None,
        user_agent: str = "",
        user_label: Optional[str] = None,
        user_role: Optional[str] = None,
    ) -> None:
        ip = normalize_ip(raw_ip)
        now_ts = time.time()
        self._prune_expired(now_ts)

        platform = _detect_platform(header_platform, user_agent)
        rec = self._records.get(ip)
        if rec is None:
            rec = IpActivityRecord(ip=ip, platform=platform, user_agent=user_agent[:140])
            self._records[ip] = rec

        rec.platform = platform
        if user_agent:
            rec.user_agent = user_agent[:140]
        if user_label and user_label.strip():
            rec.user_label = user_label.strip()[:80]
        if user_role and user_role.strip().lower() in {"public", "patient", "doctor", "admin"}:
            rec.user_role = user_role.strip().lower()

        rec.total_requests += 1
        rec.last_seen = _iso_now()
        rec.last_seen_ts = now_ts
        rec.recent_timestamps.append(now_ts)
        while rec.recent_timestamps and (now_ts - rec.recent_timestamps[0]) > 60.0:
            rec.recent_timestamps.popleft()

        if status_code in {401, 403}:
            rec.unauthorized_count += 1
        elif status_code == 429:
            rec.rate_limit_hits += 1
        elif status_code >= 500:
            rec.server_error_count += 1

        rec.recent_events.appendleft(
            {
                "method": method,
                "path": path,
                "status": status_code,
                "time": rec.last_seen,
                "blocked": False,
            }
        )

    def compute_risk(self, rec: IpActivityRecord, now_ts: float) -> Dict[str, Any]:
        while rec.recent_timestamps and (now_ts - rec.recent_timestamps[0]) > 60.0:
            rec.recent_timestamps.popleft()
        rpm = len(rec.recent_timestamps)

        score = 0
        flags: List[str] = []

        if rpm >= 25:
            score += 45
            flags.append(f"High burst traffic ({rpm} req/min)")
        elif rpm >= 15:
            score += 20
            flags.append(f"Elevated request rate ({rpm} req/min)")

        if rec.rate_limit_hits >= 1:
            score += min(45, 25 + rec.rate_limit_hits * 10)
            flags.append(f"Rate limit triggered ({rec.rate_limit_hits}x HTTP 429)")

        if rec.unauthorized_count >= 3:
            score += min(40, 20 + rec.unauthorized_count * 5)
            flags.append(f"Repeated unauthorized probes ({rec.unauthorized_count}x 401/403)")
        elif rec.unauthorized_count >= 1:
            score += 12
            flags.append(f"Unauthorized attempt ({rec.unauthorized_count}x 401/403)")

        if rec.platform == "api" and rpm >= 10:
            score += 15
            flags.append("Automated script / CLI client burst")

        is_blocked = self.get_active_block(rec.ip) is not None
        if is_blocked:
            score = max(score, 95)

        score = min(100, score)
        if is_blocked:
            level = "BLOCKED"
        elif score >= 65:
            level = "SUSPICIOUS"
        elif score >= 30:
            level = "WATCH"
        else:
            level = "SAFE"

        return {
            "requests_last_min": rpm,
            "risk_score": score,
            "risk_level": level,
            "flags": flags,
            "is_blocked": is_blocked,
        }

    def block_ip(
        self,
        raw_ip: str,
        reason: str = "Suspicious activity blocked by Admin",
        duration_minutes: Optional[int] = 60,
        blocked_by: str = "Admin",
        caller_ip: Optional[str] = None,
        force: bool = False,
    ) -> BlockedIpEntry:
        if not is_valid_ip_string(raw_ip):
            raise ValueError("Please provide a valid IPv4 or IPv6 address.")

        ip = normalize_ip(raw_ip)
        norm_caller = normalize_ip(caller_ip or "")
        if not force and norm_caller != "unknown" and ip == norm_caller:
            raise ValueError("Self-block protection: you cannot block your own active Admin IP address.")

        now_ts = time.time()
        expires_ts: Optional[float] = None
        expires_at: Optional[str] = None
        if duration_minutes is not None and duration_minutes > 0:
            expires_ts = now_ts + (duration_minutes * 60)
            expires_at = (datetime.now(timezone.utc) + timedelta(minutes=duration_minutes)).isoformat()

        entry = BlockedIpEntry(
            ip=ip,
            reason=(reason or "Suspicious activity blocked by Admin").strip()[:240],
            blocked_by=(blocked_by or "Admin").strip()[:80],
            blocked_at=_iso_now(),
            expires_at=expires_at,
            expires_ts=expires_ts,
        )
        self._blocked[ip] = entry
        if ip not in self._records:
            self._records[ip] = IpActivityRecord(ip=ip, platform="api")
        self._save_blocked_store()
        return entry

    def unblock_ip(self, raw_ip: str) -> bool:
        ip = normalize_ip(raw_ip)
        removed = self._blocked.pop(ip, None) is not None
        if removed:
            self._save_blocked_store()
        return removed

    def simulate_suspicious_activity(self, ip: str = "185.220.101.42", platform: str = "web") -> Dict[str, Any]:
        """Injects a realistic high-risk test IP so Admin can demonstrate live detection & 1-click blocking."""
        target_ip = normalize_ip(ip)
        for idx in range(26):
            status = 429 if idx >= 24 else (401 if idx % 6 == 0 else 200)
            path = "/api/draft-soap" if status == 401 else "/api/ask"
            self.record_request(
                raw_ip=target_ip,
                method="POST",
                path=path,
                status_code=status,
                header_platform=platform,
                user_agent="MeetDoc-Security-Demo-Scanner/1.0",
                user_label="Suspicious Bot (Demo)",
                user_role="public",
            )
        rec = self._records[target_ip]
        return self._serialize_record(rec, time.time(), caller_ip="")

    def _serialize_record(self, rec: IpActivityRecord, now_ts: float, caller_ip: str) -> Dict[str, Any]:
        risk = self.compute_risk(rec, now_ts)
        block_entry = self.get_active_block(rec.ip)
        return {
            "ip": rec.ip,
            "platform": rec.platform,
            "user_label": rec.user_label,
            "user_role": rec.user_role,
            "user_agent": rec.user_agent,
            "first_seen": rec.first_seen,
            "last_seen": rec.last_seen,
            "total_requests": rec.total_requests,
            "requests_last_min": risk["requests_last_min"],
            "unauthorized_count": rec.unauthorized_count,
            "rate_limit_hits": rec.rate_limit_hits,
            "blocked_hits": rec.blocked_hits,
            "risk_score": risk["risk_score"],
            "risk_level": risk["risk_level"],
            "flags": risk["flags"],
            "is_blocked": risk["is_blocked"],
            "is_self": bool(caller_ip and rec.ip == normalize_ip(caller_ip)),
            "block_info": block_entry.to_dict(now_ts) if block_entry else None,
            "recent_events": list(rec.recent_events),
        }

    def get_overview(self, caller_ip: str = "") -> Dict[str, Any]:
        now_ts = time.time()
        self._prune_expired(now_ts)

        items = [self._serialize_record(rec, now_ts, caller_ip) for rec in self._records.values()]
        # Sort top-down: SUSPICIOUS first, then WATCH, then BLOCKED, then SAFE; highest risk_score & recent first
        level_rank = {"SUSPICIOUS": 0, "WATCH": 1, "BLOCKED": 2, "SAFE": 3}
        items.sort(key=lambda x: (level_rank.get(x["risk_level"], 9), -x["risk_score"], -x["requests_last_min"]))

        active_5m = sum(1 for rec in self._records.values() if (now_ts - rec.last_seen_ts) <= 300.0)
        web_ips = sum(1 for rec in self._records.values() if rec.platform == "web")
        mobile_ips = sum(1 for rec in self._records.values() if rec.platform == "mobile")
        api_ips = sum(1 for rec in self._records.values() if rec.platform == "api")
        suspicious_items = [item for item in items if item["risk_level"] == "SUSPICIOUS"]
        blocked_list = [entry.to_dict(now_ts) for entry in self._blocked.values()]

        return {
            "summary": {
                "total_tracked_ips": len(items),
                "active_ips_5m": active_5m,
                "web_ips": web_ips,
                "mobile_ips": mobile_ips,
                "api_ips": api_ips,
                "suspicious_count": len(suspicious_items),
                "blocked_count": len(blocked_list),
                "total_blocked_hits": self._total_blocked_hits,
                "caller_ip": normalize_ip(caller_ip),
                "retention_days": 7,
            },
            "alerts": suspicious_items[:5],
            "ips": items,
            "blocked_ips": blocked_list,
        }
