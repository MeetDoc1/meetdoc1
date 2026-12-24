"""White-box testing (Basis Path Testing & Live CFG Coverage) for the whole MeetDoc project.

Follows CSE 327 Lecture 12 (Unit Testing - White Box Testing):
  1. Model each unit as a single-entry, single-exit Control Flow Graph (CFG)
     - Featured CFG diagram: backend/tests/whitebox_cfg.jpg (get_specialty_for_disease, CC = 6)
  2. Verify structural invariants (N <= 20, E - N + 2 == P + 1 == CC, Slide 23 arc rules)
  3. Derive the Basic Path Set (<= CC realizable independent paths)
  4. Trace real runtime execution with `sys.settrace` to verify 100% node & feasible edge coverage

Whole-Project Subsystems Covered (14 units across 7 subsystems):
  [Live Python Production Units — 10 suites]
    WB-1  disease_specialties.py       :: get_specialty_for_disease()    [N=12, E=16, P=5, CC=6]
    WB-2  retrieval/confidence.py      :: confidence_level()             [N=15, E=22, P=8, CC=9]
    WB-3  retrieval/confidence.py      :: is_clear_winner()              [N=14, E=19, P=6, CC=7]
    WB-4  retrieval/confidence.py      :: needs_followup()               [N=6,  E=7,  P=2, CC=3]
    WB-5  medical/medical_detector.py  :: is_medical_question()          [N=6,  E=7,  P=2, CC=3]
    WB-6  security_monitor.py          :: _detect_platform()             [N=12, E=15, P=4, CC=5]
    WB-7  security_monitor.py          :: normalize_ip()                 [N=9,  E=11, P=3, CC=4]
    WB-8  webrtc_ice.py                :: _has_turn_entry()              [N=12, E=17, P=6, CC=7]
    WB-9  webrtc_ice.py                :: _parse_custom_ice_json()       [N=9,  E=12, P=4, CC=5]
    WB-10 webrtc_ice.py                :: _merge_with_stun()             [N=9,  E=12, P=4, CC=5]

  [Postgres RPC Rule Mirror Units — 4 suites, mirroring supabase/migrations/02_functions.sql
   and supabase/migrations/12_payment_hold_30_minutes.sql because those RPCs run in PL/pgSQL]
    WB-11 02_functions.sql + 12_*.sql  :: evaluate_booking_slot()        [N=15, E=20, P=6, CC=7]
    WB-12 12_payment_hold_30_min.sql   :: evaluate_reschedule_rule()     [N=15, E=20, P=6, CC=7]
    WB-13 02_functions.sql             :: evaluate_patient_cancellation()[N=11, E=14, P=4, CC=5]
    WB-14 12_payment_hold_30_min.sql   :: evaluate_payment_hold_expiry() [N=10, E=13, P=4, CC=5]

Run directly for slide-style console report with aggregate coverage:
    python backend/tests/test_whitebox_testing.py

Or run with pytest:
    pytest backend/tests/test_whitebox_testing.py -v
"""

from __future__ import annotations

import ipaddress
import os
import sys
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

# Allow running directly from repo root (`python backend/tests/test_whitebox_testing.py`)
_BACKEND_DIR = str(Path(__file__).resolve().parent.parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from disease_specialties import (  # noqa: E402
    DISEASE_TO_SPECIALTY,
    SPECIALTIES,
    get_specialty_for_disease,
)
from medical.medical_detector import (  # noqa: E402
    MEDICAL_TERMS,
    is_medical_question,
)
from retrieval.confidence import (  # noqa: E402
    confidence_level,
    is_clear_winner,
    needs_followup,
)
from security_monitor import (  # noqa: E402
    _detect_platform,
    normalize_ip,
)
from webrtc_ice import (  # noqa: E402
    DEFAULT_STUN_SERVERS,
    _has_turn_entry,
    _merge_with_stun,
    _parse_custom_ice_json,
)

# ---------------------------------------------------------------------------
# SQL RPC Business Rule Mirror Functions
# Exact Python equivalents of PL/pgSQL logic in:
#   - supabase/migrations/02_functions.sql
#   - supabase/migrations/12_payment_hold_30_minutes.sql
# ---------------------------------------------------------------------------


def evaluate_booking_slot(
    authenticated: bool,
    days_ahead: int,
    doctor_active_verified: bool,
    is_blackout_date: bool,
    within_schedule_interval: bool,
    consultation_fee: int,
    payment_reference: Optional[str],
) -> Dict[str, Any]:
    """Mirror of public.book_appointment_slot() in 02_functions.sql & 12_payment_hold_30_minutes.sql."""
    if not authenticated:  # line 99 -> N1 [P1]
        return {"status": "REJECT_AUTH"}  # N2
    if days_ahead < 0 or days_ahead > 7:  # N3 [P2]
        return {"status": "REJECT_WINDOW"}  # N4
    if not doctor_active_verified:  # N5 [P3]
        return {"status": "REJECT_DOCTOR"}  # N6
    if is_blackout_date:  # N7 [P4]
        return {"status": "REJECT_BLACKOUT"}  # N8
    if not within_schedule_interval:  # N9 [P5]
        return {"status": "REJECT_INTERVAL"}  # N10
    platform_fee = round(consultation_fee * 0.25)  # N11
    doctor_share = consultation_fee - platform_fee
    if payment_reference and payment_reference.strip():  # N12 [P6]
        return {
            "status": "BOOKED_PAID",
            "platform_fee": platform_fee,
            "doctor_share": doctor_share,
            "hold_min": 0,
        }  # N13
    return {
        "status": "BOOKED_PENDING",
        "platform_fee": platform_fee,
        "doctor_share": doctor_share,
        "hold_min": 30,
    }  # N14


def evaluate_reschedule_rule(
    authorized: bool,
    current_status: str,
    days_until_current: int,
    new_days_ahead: int,
    slot_valid_and_open: bool,
    has_pending_reschedule_fee: bool,
) -> Dict[str, Any]:
    """Mirror of public.reschedule_appointment() in 12_payment_hold_30_minutes.sql."""
    if not authorized:  # N1 [P1]
        return {"status": "REJECT_AUTH"}  # N2
    if current_status in {"CANCELLED", "COMPLETED", "NO_SHOW"}:  # N3 [P2]
        return {"status": "REJECT_STATUS"}  # N4
    if days_until_current <= 0:  # N5 [P3]
        return {"status": "REJECT_NOTICE"}  # N6
    if new_days_ahead < 0 or new_days_ahead > 7:  # N7 [P4]
        return {"status": "REJECT_WINDOW"}  # N8
    if not slot_valid_and_open:  # N9 [P5]
        return {"status": "REJECT_SLOT"}  # N10
    reschedule_fee = 300  # N11
    if has_pending_reschedule_fee:  # N12 [P6]
        return {"status": "RESCHEDULED_EXISTING_HOLD", "fee_added": 0, "hold_min": 30}  # N13
    return {
        "status": "RESCHEDULED_NEW_HOLD",
        "fee_added": reschedule_fee,
        "doctor_share": 150,
        "platform_fee": 150,
        "hold_min": 30,
    }  # N14


def evaluate_patient_cancellation(
    authorized: bool,
    current_status: str,
    hours_remaining: float,
    consultation_fee: int,
) -> Dict[str, Any]:
    """Mirror of public.cancel_appointment_patient() in 02_functions.sql."""
    if not authorized:  # N1 [P1]
        return {"status": "REJECT_AUTH"}  # N2
    if current_status == "CANCELLED":  # N3 [P2]
        return {"status": "REJECT_ALREADY_CANCELLED"}  # N4
    if hours_remaining >= 24.0:  # N5 [P3]
        refund_type = "partial"  # N6
        refund_amount = round(consultation_fee * 0.80)
    else:
        refund_type = "forfeited"  # N7
        refund_amount = 0
    if refund_amount > 0:  # N8 [P4]
        return {
            "status": "CANCELLED",
            "payment_status": "REFUNDED",
            "refund_type": refund_type,
            "refund_amount": refund_amount,
        }  # N9
    return {"status": "CANCELLED", "payment_status": "UNCHANGED", "refund_type": refund_type, "refund_amount": 0}  # N10


def evaluate_payment_hold_expiry(
    minutes_elapsed: float,
    payment_status: str,
    has_pending_reschedule_fee: bool,
    can_revert_prev_slot: bool,
) -> Dict[str, Any]:
    """Mirror of public.expire_unpaid_appointments() in 12_payment_hold_30_minutes.sql."""
    if minutes_elapsed < 30.0:  # N1 [P1]
        return {"action": "KEEP_HOLD"}  # N2
    if payment_status == "PENDING":  # N3 [P2]
        return {"action": "EXPIRE_CANCEL_BOOKING"}  # N4
    if has_pending_reschedule_fee:  # N5 [P3]
        if can_revert_prev_slot:  # N6 [P4]
            return {"action": "REVERT_PREV_SLOT"}  # N7
        return {"action": "CLEAR_HOLD_KEEP_SLOT"}  # N8
    return {"action": "CLEAR_STALE_TIMESTAMP"}  # N9


# ---------------------------------------------------------------------------
# Tracing & Structural Invariant Utilities
# ---------------------------------------------------------------------------
_THIS_FILE = __file__
_DISEASE_FILE = os.path.join(_BACKEND_DIR, "disease_specialties.py")
_CONFIDENCE_FILE = os.path.join(_BACKEND_DIR, "retrieval", "confidence.py")
_DETECTOR_FILE = os.path.join(_BACKEND_DIR, "medical", "medical_detector.py")
_SECURITY_FILE = os.path.join(_BACKEND_DIR, "security_monitor.py")
_WEBRTC_FILE = os.path.join(_BACKEND_DIR, "webrtc_ice.py")


def _norm_path(path: str) -> str:
    return os.path.normcase(os.path.abspath(path))


def _dedupe_consecutive(nodes: List[int]) -> List[int]:
    out: List[int] = []
    for n in nodes:
        if not out or out[-1] != n:
            out.append(n)
    return out


def _trace_call(
    func: Callable[..., Any],
    args: Tuple[Any, ...],
    source_file: str,
    target_func_name: str,
    line_handler: Callable[[int, Dict[str, Any], List[int]], None],
    exit_node: int,
) -> Tuple[Any, List[int], List[Tuple[int, int]]]:
    """Execute a function and capture traversed CFG nodes/edges via sys.settrace."""
    target_path = _norm_path(source_file)
    visited: List[int] = []

    def _tracer(frame: Any, event: str, arg: Any) -> Any:
        if event == "line" and frame.f_code.co_name == target_func_name:
            if _norm_path(frame.f_code.co_filename) == target_path:
                line_handler(frame.f_lineno, frame.f_locals, visited)
        return _tracer

    prev = sys.gettrace()
    sys.settrace(_tracer)
    try:
        result = func(*args)
    finally:
        sys.settrace(prev)

    visited.append(exit_node)
    visited = _dedupe_consecutive(visited)
    edges = [(visited[i], visited[i + 1]) for i in range(len(visited) - 1)]
    return result, visited, edges


def _compress_path(nodes: List[int], loop_pattern: Tuple[int, ...] | None = None) -> str:
    if loop_pattern is None or len(nodes) <= 10:
        return " - ".join(str(n) for n in nodes)

    plen = len(loop_pattern)
    pat_list = list(loop_pattern)
    out: List[str] = []
    i = 0
    while i < len(nodes):
        if nodes[i : i + plen] == pat_list:
            reps = 0
            while nodes[i : i + plen + 1] == pat_list + [pat_list[0]]:
                reps += 1
                i += plen
            if reps > 0:
                label = " - ".join(str(x) for x in pat_list)
                out.append(f"({label})x{reps}")
                continue
        out.append(str(nodes[i]))
        i += 1
    return " - ".join(out)


def _check_structural_invariants(suite: Dict[str, Any]) -> None:
    nodes: Set[int] = suite["nodes"]
    edges: Set[Tuple[int, int]] = suite["edges"]
    predicates: Set[int] = suite["predicates"]
    entry_node: int = suite["entry_node"]
    exit_node: int = suite["exit_node"]
    expected_cc: int = suite["expected_cc"]

    assert len(nodes) <= 20, f"{suite['id']}: node count {len(nodes)} exceeds 20"
    assert len(edges) - len(nodes) + 2 == expected_cc, (
        f"{suite['id']}: E-N+2 = {len(edges) - len(nodes) + 2}, expected {expected_cc}"
    )
    assert len(predicates) + 1 == expected_cc, f"{suite['id']}: P+1 = {len(predicates) + 1}, expected {expected_cc}"

    # Lecture 12 Slide 23: every node has >= 1 entry arc and >= 1 exit arc
    for n in nodes:
        in_deg = sum(1 for _, dst in edges if dst == n) + (1 if n == entry_node else 0)
        out_deg = sum(1 for src, _ in edges if src == n) + (1 if n == exit_node else 0)
        assert in_deg >= 1, f"{suite['id']}: node {n} has no entry arc"
        assert out_deg >= 1, f"{suite['id']}: node {n} has no exit arc"
        if n in predicates:
            assert out_deg == 2, f"{suite['id']}: predicate node {n} out_deg={out_deg}"
        else:
            assert out_deg == 1, f"{suite['id']}: non-predicate node {n} out_deg={out_deg}"


# ---------------------------------------------------------------------------
# Line-to-Node Handlers (Live Python Production Units)
# ---------------------------------------------------------------------------
def _handle_specialty_line(lineno: int, loc: Dict[str, Any], visited: List[int]) -> None:
    mapping = {210: 1, 211: 2, 213: 3, 216: 4, 217: 5, 220: 6, 221: 7, 223: 10, 225: 11}
    if lineno in mapping:
        visited.append(mapping[lineno])
    elif lineno == 222:
        visited.append(8)
        if loc.get("known_disease", "").lower() not in loc.get("clean_lower", ""):
            visited.append(9)


def _handle_confidence_line(lineno: int, loc: Dict[str, Any], visited: List[int]) -> None:
    if lineno == 168:
        visited.append(1)
    elif lineno == 169:
        visited.append(2)
    elif lineno == 171:
        visited.append(3)
    elif lineno == 177:
        visited.append(4)
        if loc["best_distance"] <= 0.80:
            visited.append(5)
            if loc["chunk_count"] >= 2:
                visited.append(6)
    elif lineno == 181:
        visited.append(7)
    elif lineno == 184:
        visited.append(8)
        if loc["best_distance"] <= 0.85:
            visited.append(9)
            if loc["chunk_count"] < 2:
                visited.append(10)
    elif lineno == 187:
        visited.append(11)
    elif lineno == 189:
        visited.append(12)
    elif lineno == 190:
        visited.append(13)
    elif lineno == 192:
        visited.append(14)


def _handle_clear_winner_line(lineno: int, loc: Dict[str, Any], visited: List[int]) -> None:
    if lineno == 138:
        visited.append(1)
    elif lineno == 139:
        visited.append(2)
    elif lineno == 141:
        visited.append(3)
    elif lineno == 142:
        visited.append(4)
    elif lineno == 143:
        visited.append(5)
    elif lineno == 145:
        visited.append(6)
    elif lineno == 146:
        visited.append(7)
    elif lineno == 148:
        visited.append(8)
    elif lineno == 150:
        visited.append(9)
        best = loc["best"]
        if best["chunk_count"] >= 2:
            visited.append(10)
            if best["average_distance"] <= 0.85:
                visited.append(11)
    elif lineno == 154:
        visited.append(12)
    elif lineno == 156:
        visited.append(13)


def _handle_followup_line(lineno: int, loc: Dict[str, Any], visited: List[int]) -> None:
    mapping = {200: 1, 205: 2, 207: 3, 208: 4, 210: 5}
    if lineno in mapping:
        visited.append(mapping[lineno])


def _handle_medical_line(lineno: int, loc: Dict[str, Any], visited: List[int]) -> None:
    mapping = {92: 1, 95: 2, 97: 3, 98: 4, 101: 5}
    if lineno in mapping:
        visited.append(mapping[lineno])


def _handle_platform_line(lineno: int, loc: Dict[str, Any], visited: List[int]) -> None:
    mapping = {27: 1, 28: 2, 29: 3, 30: 4, 31: 5, 33: 6, 34: 7, 35: 8, 36: 9, 37: 10, 38: 11}
    if lineno in mapping:
        visited.append(mapping[lineno])


def _handle_ip_line(lineno: int, loc: Dict[str, Any], visited: List[int]) -> None:
    if lineno == 42:
        visited.append(1)
    elif lineno == 43:
        visited.append(2)
    elif lineno == 44:
        visited.append(3)
    elif lineno == 46:
        visited.append(4)
    elif lineno == 47:
        visited.append(5)
    elif lineno == 49:
        visited.append(6)
        try:
            ipaddress.ip_address(loc["candidate"])
            visited.append(7)
        except ValueError:
            pass
    elif lineno == 51:
        visited.append(8)


def _handle_has_turn_line(lineno: int, loc: Dict[str, Any], visited: List[int]) -> None:
    if lineno == 78:
        visited.append(1)
    elif lineno == 79:
        visited.append(2)
    elif lineno == 80:
        urls = loc.get("urls")
        visited.append(3)  # isinstance(urls, list)
        if not isinstance(urls, list):
            visited.append(4)  # isinstance(urls, str)
            if isinstance(urls, str):
                visited.append(5)  # url_list = [urls]
    elif lineno == 81:
        visited.append(6)
    elif lineno == 82:
        visited.append(7)
    elif lineno == 83:
        visited.append(8)  # lower.startswith("turn:")
        if not loc.get("lower", "").startswith("turn:"):
            visited.append(9)  # lower.startswith("turns:")
    elif lineno == 84:
        visited.append(10)
    elif lineno == 85:
        visited.append(11)


def _handle_parse_ice_line(lineno: int, loc: Dict[str, Any], visited: List[int]) -> None:
    if lineno == 105:
        visited.append(1)
    elif lineno == 107:
        visited.append(2)
    elif lineno == 108:
        parsed = loc.get("parsed")
        visited.append(3)  # isinstance(parsed, dict)
        if isinstance(parsed, dict):
            visited.append(4)  # isinstance(parsed.get("iceServers"), list)
    elif lineno == 109:
        visited.append(5)
    elif lineno == 110:
        visited.append(6)
    elif lineno == 111:
        visited.append(7)
    elif lineno == 112:
        visited.append(8)


def _handle_merge_stun_line(lineno: int, loc: Dict[str, Any], visited: List[int]) -> None:
    if lineno == 89:
        visited.append(1)
    elif lineno == 92:
        visited.append(2)
    elif lineno == 93:
        entry = loc.get("entry")
        visited.append(3)  # not isinstance(entry, dict)
        if isinstance(entry, dict):
            visited.append(4)  # not entry.get("urls")
    elif lineno == 95:
        visited.append(5)
    elif lineno == 96:
        visited.append(6)
    elif lineno == 98:
        visited.append(7)
    elif lineno == 100:
        visited.append(8)


# ---------------------------------------------------------------------------
# Line-to-Node Handlers (SQL RPC Rule Mirror Units — dynamic offset lookup)
# ---------------------------------------------------------------------------
def _make_func_line_handler(
    func: Callable[..., Any], offset_to_node: Dict[int, int]
) -> Callable[[int, Dict[str, Any], List[int]], None]:
    start_line = func.__code__.co_firstlineno

    def _handler(lineno: int, loc: Dict[str, Any], visited: List[int]) -> None:
        rel = lineno - start_line
        if rel in offset_to_node:
            visited.append(offset_to_node[rel])

    return _handler


def _offset_map(func: Callable[..., Any], snippet_to_node: List[Tuple[str, int]]) -> Dict[int, int]:
    """Compute relative line offsets directly from the function source in this file."""
    import inspect

    lines, start_line = inspect.getsourcelines(func)
    mapping: Dict[int, int] = {}
    for idx, line in enumerate(lines):
        stripped = line.strip()
        for snippet, node_id in snippet_to_node:
            if stripped.startswith(snippet):
                mapping[idx] = node_id
                break
    return mapping


_handle_booking_line = _make_func_line_handler(
    evaluate_booking_slot,
    _offset_map(
        evaluate_booking_slot,
        [
            ("if not authenticated:", 1),
            ('return {"status": "REJECT_AUTH"}', 2),
            ("if days_ahead < 0 or days_ahead > 7:", 3),
            ('return {"status": "REJECT_WINDOW"}', 4),
            ("if not doctor_active_verified:", 5),
            ('return {"status": "REJECT_DOCTOR"}', 6),
            ("if is_blackout_date:", 7),
            ('return {"status": "REJECT_BLACKOUT"}', 8),
            ("if not within_schedule_interval:", 9),
            ('return {"status": "REJECT_INTERVAL"}', 10),
            ("platform_fee = round(", 11),
            ("if payment_reference and payment_reference.strip():", 12),
            ('"status": "BOOKED_PAID"', 13),
            ('"status": "BOOKED_PENDING"', 14),
        ],
    ),
)

_handle_reschedule_line = _make_func_line_handler(
    evaluate_reschedule_rule,
    _offset_map(
        evaluate_reschedule_rule,
        [
            ("if not authorized:", 1),
            ('return {"status": "REJECT_AUTH"}', 2),
            ("if current_status in {", 3),
            ('return {"status": "REJECT_STATUS"}', 4),
            ("if days_until_current <= 0:", 5),
            ('return {"status": "REJECT_NOTICE"}', 6),
            ("if new_days_ahead < 0 or new_days_ahead > 7:", 7),
            ('return {"status": "REJECT_WINDOW"}', 8),
            ("if not slot_valid_and_open:", 9),
            ('return {"status": "REJECT_SLOT"}', 10),
            ("reschedule_fee = 300", 11),
            ("if has_pending_reschedule_fee:", 12),
            ('return {"status": "RESCHEDULED_EXISTING_HOLD"', 13),
            ('"status": "RESCHEDULED_NEW_HOLD"', 14),
        ],
    ),
)

_handle_cancellation_line = _make_func_line_handler(
    evaluate_patient_cancellation,
    _offset_map(
        evaluate_patient_cancellation,
        [
            ("if not authorized:", 1),
            ('return {"status": "REJECT_AUTH"}', 2),
            ('if current_status == "CANCELLED":', 3),
            ('return {"status": "REJECT_ALREADY_CANCELLED"}', 4),
            ("if hours_remaining >= 24.0:", 5),
            ('refund_type = "partial"', 6),
            ('refund_type = "forfeited"', 7),
            ("if refund_amount > 0:", 8),
            ('"payment_status": "REFUNDED"', 9),
            ('return {"status": "CANCELLED", "payment_status": "UNCHANGED"', 10),
        ],
    ),
)

_handle_hold_expiry_line = _make_func_line_handler(
    evaluate_payment_hold_expiry,
    _offset_map(
        evaluate_payment_hold_expiry,
        [
            ("if minutes_elapsed < 30.0:", 1),
            ('return {"action": "KEEP_HOLD"}', 2),
            ('if payment_status == "PENDING":', 3),
            ('return {"action": "EXPIRE_CANCEL_BOOKING"}', 4),
            ("if has_pending_reschedule_fee:", 5),
            ("if can_revert_prev_slot:", 6),
            ('return {"action": "REVERT_PREV_SLOT"}', 7),
            ('return {"action": "CLEAR_HOLD_KEEP_SLOT"}', 8),
            ('return {"action": "CLEAR_STALE_TIMESTAMP"}', 9),
        ],
    ),
)


# ---------------------------------------------------------------------------
# Helper factory for confidence score dicts
# ---------------------------------------------------------------------------
def _score(avg_dist: float, best_dist: float, chunk_count: int, rank_score: float) -> Dict[str, Any]:
    return {
        "disease": "Sample",
        "average_distance": avg_dist,
        "best_distance": best_dist,
        "chunk_count": chunk_count,
        "ranking_score": rank_score,
    }


# ---------------------------------------------------------------------------
# Complete Whole-Project White-Box Test Suites Registry (14 suites)
# ---------------------------------------------------------------------------
WHITEBOX_SUITES: List[Dict[str, Any]] = [
    # --- A. Live Python Production Units ---
    {
        "id": "WB-1",
        "kind": "Python",
        "name": "get_specialty_for_disease()",
        "module": "disease_specialties.py",
        "subsystem": "Specialty Routing",
        "func": get_specialty_for_disease,
        "source_file": _DISEASE_FILE,
        "target_name": "get_specialty_for_disease",
        "line_handler": _handle_specialty_line,
        "entry_node": 1,
        "exit_node": 12,
        "nodes": set(range(1, 13)),
        "predicates": {1, 4, 7, 8, 9},
        "edges": {
            (1, 2),
            (1, 3),
            (2, 12),
            (3, 4),
            (4, 5),
            (4, 6),
            (5, 12),
            (6, 7),
            (7, 8),
            (7, 11),
            (8, 10),
            (8, 9),
            (9, 10),
            (9, 7),
            (10, 12),
            (11, 12),
        },
        "infeasible_edges": set(),
        "expected_cc": 6,
        "loop_pattern": (7, 8, 9),
        "notes": [
            f"0-iteration path [1-3-4-6-7-11-12] is not realizable ({len(DISEASE_TO_SPECIALTY)} entries in map).",
            (
                "Whitespace fault: input '   ' bypasses Node 1, strips to '', "
                f"returns {get_specialty_for_disease('   ')!r}."
            ),
        ],
        "cases": [
            ("BP1", "Null input", (None,), SPECIALTIES["GENERAL_MEDICINE"], {(1, 2), (2, 12)}),
            ("BP2", "Exact dict match", ("Asthma",), SPECIALTIES["PULMONOLOGY"], {(1, 3), (3, 4), (4, 5), (5, 12)}),
            (
                "BP3",
                "Unknown scans all entries",
                ("UnknownConditionXYZ",),
                SPECIALTIES["GENERAL_MEDICINE"],
                {(4, 6), (6, 7), (7, 8), (8, 9), (9, 7), (7, 11), (11, 12)},
            ),
            ("BP4", "P4 True: known in input", ("severe asthma",), SPECIALTIES["PULMONOLOGY"], {(8, 10), (10, 12)}),
            ("BP5", "P4 False, P5 True: input in known", ("migr",), SPECIALTIES["NEUROLOGY"], {(9, 10)}),
        ],
    },
    {
        "id": "WB-2",
        "kind": "Python",
        "name": "confidence_level()",
        "module": "retrieval/confidence.py",
        "subsystem": "RAG Confidence Grading",
        "func": confidence_level,
        "source_file": _CONFIDENCE_FILE,
        "target_name": "confidence_level",
        "line_handler": _handle_confidence_line,
        "entry_node": 1,
        "exit_node": 15,
        "nodes": set(range(1, 16)),
        "predicates": {1, 4, 5, 6, 8, 9, 10, 12},
        "edges": {
            (1, 2),
            (1, 3),
            (2, 15),
            (3, 4),
            (4, 5),
            (4, 8),
            (5, 6),
            (5, 8),
            (6, 7),
            (6, 8),
            (7, 15),
            (8, 9),
            (8, 12),
            (9, 11),
            (9, 10),
            (10, 11),
            (10, 12),
            (11, 15),
            (12, 13),
            (12, 14),
            (13, 15),
            (14, 15),
        },
        "infeasible_edges": set(),
        "expected_cc": 9,
        "loop_pattern": None,
        "notes": [],
        "cases": [
            ("BP1", "Empty scores -> REJECT", ([],), "REJECT", {(1, 2), (2, 15)}),
            (
                "BP2",
                "Strong match -> HIGH",
                ([_score(0.50, 0.40, 2, 0.85), _score(0.90, 0.80, 1, 0.60)],),
                "HIGH",
                {(1, 3), (3, 4), (4, 5), (5, 6), (6, 7), (7, 15)},
            ),
            (
                "BP3",
                "Small gap -> MEDIUM (via P6)",
                ([_score(0.50, 0.45, 2, 0.70), _score(0.55, 0.50, 2, 0.65)],),
                "MEDIUM",
                {(6, 8), (8, 9), (9, 11), (11, 15)},
            ),
            (
                "BP4",
                "Single chunk, strong best -> MEDIUM (via P7)",
                ([_score(0.50, 0.50, 1, 0.80), _score(0.90, 0.80, 1, 0.60)],),
                "MEDIUM",
                {(5, 8), (9, 10), (10, 11)},
            ),
            (
                "BP5",
                "Single chunk, weak best -> LOW",
                ([_score(0.50, 0.70, 1, 0.80), _score(0.90, 0.80, 1, 0.60)],),
                "LOW",
                {(10, 12), (12, 13), (13, 15)},
            ),
            ("BP6", "Moderate distance -> LOW", ([_score(0.95, 0.90, 1, 0.50)],), "LOW", {(4, 8), (8, 12)}),
            ("BP7", "Too far -> REJECT", ([_score(1.20, 1.10, 1, 0.30)],), "REJECT", {(12, 14), (14, 15)}),
        ],
    },
    {
        "id": "WB-3",
        "kind": "Python",
        "name": "is_clear_winner()",
        "module": "retrieval/confidence.py",
        "subsystem": "RAG Confidence Grading",
        "func": is_clear_winner,
        "source_file": _CONFIDENCE_FILE,
        "target_name": "is_clear_winner",
        "line_handler": _handle_clear_winner_line,
        "entry_node": 1,
        "exit_node": 14,
        "nodes": set(range(1, 15)),
        "predicates": {1, 4, 6, 9, 10, 11},
        "edges": {
            (1, 2),
            (1, 3),
            (2, 14),
            (3, 4),
            (4, 5),
            (4, 6),
            (5, 14),
            (6, 7),
            (6, 8),
            (7, 14),
            (8, 9),
            (9, 10),
            (9, 13),
            (10, 11),
            (10, 13),
            (11, 12),
            (11, 13),
            (12, 14),
            (13, 14),
        },
        "infeasible_edges": {(10, 13)},
        "expected_cc": 7,
        "loop_pattern": None,
        "notes": [
            (
                "Dead branch uncovered: line 151 (avg <= 0.85) is always True after "
                "line 142 (avg > 0.85); edge (10,13) infeasible."
            ),
        ],
        "cases": [
            ("BP1", "Empty scores -> False", ([],), False, {(1, 2), (2, 14)}),
            (
                "BP2",
                "Distance > 0.85 -> False",
                ([_score(0.95, 0.90, 2, 0.80)],),
                False,
                {(1, 3), (3, 4), (4, 5), (5, 14)},
            ),
            (
                "BP3",
                "Single candidate <= 0.80 -> True",
                ([_score(0.60, 0.55, 1, 0.80)],),
                True,
                {(4, 6), (6, 7), (7, 14)},
            ),
            (
                "BP4",
                "Multi-candidate, chunk_count < 2 -> False",
                ([_score(0.60, 0.55, 1, 0.80), _score(0.80, 0.75, 1, 0.50)],),
                False,
                {(6, 8), (8, 9), (9, 13), (13, 14)},
            ),
            (
                "BP5",
                "Multi-candidate, strong gap -> True",
                ([_score(0.60, 0.50, 2, 0.90), _score(0.80, 0.75, 1, 0.50)],),
                True,
                {(9, 10), (10, 11), (11, 12), (12, 14)},
            ),
            (
                "BP6",
                "Multi-candidate, weak gap -> False",
                ([_score(0.60, 0.50, 2, 0.55), _score(0.62, 0.55, 2, 0.50)],),
                False,
                {(11, 13)},
            ),
        ],
    },
    {
        "id": "WB-4",
        "kind": "Python",
        "name": "needs_followup()",
        "module": "retrieval/confidence.py",
        "subsystem": "RAG Follow-Up Gate",
        "func": needs_followup,
        "source_file": _CONFIDENCE_FILE,
        "target_name": "needs_followup",
        "line_handler": _handle_followup_line,
        "entry_node": 1,
        "exit_node": 6,
        "nodes": set(range(1, 7)),
        "predicates": {1, 3},
        "edges": {(1, 2), (1, 3), (2, 6), (3, 4), (3, 5), (4, 6), (5, 6)},
        "infeasible_edges": set(),
        "expected_cc": 3,
        "loop_pattern": None,
        "notes": [],
        "cases": [
            ("BP1", "HIGH/REJECT skips follow-up", ("HIGH", [_score(0.5, 0.4, 2, 0.9)]), False, {(1, 2), (2, 6)}),
            ("BP2", "MEDIUM with no scores -> False", ("MEDIUM", []), False, {(1, 3), (3, 4), (4, 6)}),
            ("BP3", "MEDIUM with candidates -> True", ("MEDIUM", [_score(0.7, 0.6, 2, 0.6)]), True, {(3, 5), (5, 6)}),
        ],
    },
    {
        "id": "WB-5",
        "kind": "Python",
        "name": "is_medical_question()",
        "module": "medical/medical_detector.py",
        "subsystem": "Medical Query Gatekeeper",
        "func": is_medical_question,
        "source_file": _DETECTOR_FILE,
        "target_name": "is_medical_question",
        "line_handler": _handle_medical_line,
        "entry_node": 1,
        "exit_node": 6,
        "nodes": set(range(1, 7)),
        "predicates": {2, 3},
        "edges": {(1, 2), (2, 3), (2, 5), (3, 4), (3, 2), (4, 6), (5, 6)},
        "infeasible_edges": set(),
        "expected_cc": 3,
        "loop_pattern": (2, 3),
        "notes": [f"0-iteration path [1-2-5-6] is not realizable ({len(MEDICAL_TERMS)} terms in MEDICAL_TERMS)."],
        "cases": [
            (
                "BP1",
                "Matches medical keyword -> True",
                ("I have a severe headache and fever",),
                True,
                {(1, 2), (2, 3), (3, 4), (4, 6)},
            ),
            (
                "BP2",
                "Non-medical scans all terms -> False",
                ("How do I deploy a Docker container?",),
                False,
                {(3, 2), (2, 5), (5, 6)},
            ),
        ],
    },
    {
        "id": "WB-6",
        "kind": "Python",
        "name": "_detect_platform()",
        "module": "security_monitor.py",
        "subsystem": "Security Telemetry",
        "func": _detect_platform,
        "source_file": _SECURITY_FILE,
        "target_name": "_detect_platform",
        "line_handler": _handle_platform_line,
        "entry_node": 1,
        "exit_node": 12,
        "nodes": set(range(1, 13)),
        "predicates": {2, 3, 7, 9},
        "edges": {
            (1, 2),
            (2, 3),
            (2, 6),
            (3, 4),
            (3, 5),
            (4, 12),
            (5, 12),
            (6, 7),
            (7, 8),
            (7, 9),
            (8, 12),
            (9, 10),
            (9, 11),
            (10, 12),
            (11, 12),
        },
        "infeasible_edges": set(),
        "expected_cc": 5,
        "loop_pattern": None,
        "notes": [],
        "cases": [
            ("BP1", "Header 'android' -> mobile", ("android", ""), "mobile", {(1, 2), (2, 3), (3, 4), (4, 12)}),
            ("BP2", "Header 'web' -> web", ("web", ""), "web", {(3, 5), (5, 12)}),
            (
                "BP3",
                "Mobile user-agent -> mobile",
                (None, "Dart/3.2 (Flutter Android)"),
                "mobile",
                {(2, 6), (6, 7), (7, 8), (8, 12)},
            ),
            (
                "BP4",
                "Browser user-agent -> web",
                (None, "Mozilla/5.0 Chrome/120.0"),
                "web",
                {(7, 9), (9, 10), (10, 12)},
            ),
            ("BP5", "Fallback CLI client -> api", (None, "curl/8.0"), "api", {(9, 11), (11, 12)}),
        ],
    },
    {
        "id": "WB-7",
        "kind": "Python",
        "name": "normalize_ip()",
        "module": "security_monitor.py",
        "subsystem": "Security Telemetry",
        "func": normalize_ip,
        "source_file": _SECURITY_FILE,
        "target_name": "normalize_ip",
        "line_handler": _handle_ip_line,
        "entry_node": 1,
        "exit_node": 9,
        "nodes": set(range(1, 10)),
        "predicates": {2, 4, 6},
        "edges": {(1, 2), (2, 3), (2, 4), (3, 9), (4, 5), (4, 6), (5, 6), (6, 7), (6, 8), (7, 9), (8, 9)},
        "infeasible_edges": set(),
        "expected_cc": 4,
        "loop_pattern": None,
        "notes": [],
        "cases": [
            ("BP1", "Blank IP -> unknown", ("   ",), "unknown", {(1, 2), (2, 3), (3, 9)}),
            (
                "BP2",
                "IPv4-mapped IPv6 stripped",
                ("::ffff:127.0.0.1",),
                "127.0.0.1",
                {(2, 4), (4, 5), (5, 6), (6, 7), (7, 9)},
            ),
            ("BP3", "Standard IPv4 forwarded list", ("203.0.113.5, 10.0.0.1",), "203.0.113.5", {(4, 6)}),
            ("BP4", "Invalid IP truncated", ("not-an-ip-address",), "not-an-ip-address", {(6, 8), (8, 9)}),
        ],
    },
    {
        "id": "WB-8",
        "kind": "Python",
        "name": "_has_turn_entry()",
        "module": "webrtc_ice.py",
        "subsystem": "Video Connection (WebRTC)",
        "func": _has_turn_entry,
        "source_file": _WEBRTC_FILE,
        "target_name": "_has_turn_entry",
        "line_handler": _handle_has_turn_line,
        "entry_node": 1,
        "exit_node": 12,
        "nodes": set(range(1, 13)),
        "predicates": {1, 3, 4, 6, 8, 9},
        "edges": {
            (1, 2),
            (1, 11),
            (2, 3),
            (3, 6),
            (3, 4),
            (4, 5),
            (4, 6),
            (5, 6),
            (6, 7),
            (6, 1),
            (7, 8),
            (8, 10),
            (8, 9),
            (9, 10),
            (9, 6),
            (10, 12),
            (11, 12),
        },
        "infeasible_edges": set(),
        "expected_cc": 7,
        "loop_pattern": None,
        "notes": [],
        "cases": [
            ("BP1", "Empty server list -> False", ([],), False, {(1, 11), (11, 12)}),
            (
                "BP2",
                "Non-string/non-list urls skipped",
                ([{"urls": 123}],),
                False,
                {(1, 2), (2, 3), (3, 4), (4, 6), (6, 1)},
            ),
            (
                "BP3",
                "String STUN url -> False",
                ([{"urls": "stun:stun.l.google.com:19302"}],),
                False,
                {(4, 5), (5, 6), (6, 7), (7, 8), (8, 9), (9, 6)},
            ),
            (
                "BP4",
                "List with turn: url -> True",
                ([{"urls": ["turn:relay.example.com:3478"]}],),
                True,
                {(3, 6), (8, 10), (10, 12)},
            ),
            ("BP5", "String turns: url -> True", ([{"urls": "turns:openrelay.metered.ca:443"}],), True, {(9, 10)}),
        ],
    },
    {
        "id": "WB-9",
        "kind": "Python",
        "name": "_parse_custom_ice_json()",
        "module": "webrtc_ice.py",
        "subsystem": "Video Connection (WebRTC)",
        "func": _parse_custom_ice_json,
        "source_file": _WEBRTC_FILE,
        "target_name": "_parse_custom_ice_json",
        "line_handler": _handle_parse_ice_line,
        "entry_node": 1,
        "exit_node": 9,
        "nodes": set(range(1, 10)),
        "predicates": {1, 3, 4, 6},
        "edges": {(1, 2), (1, 3), (2, 9), (3, 4), (3, 6), (4, 5), (4, 6), (5, 9), (6, 7), (6, 8), (7, 9), (8, 9)},
        "infeasible_edges": set(),
        "expected_cc": 5,
        "loop_pattern": None,
        "notes": [],
        "cases": [
            ("BP1", "Malformed JSON -> None", ("{bad-json",), None, {(1, 2), (2, 9)}),
            (
                "BP2",
                "Dict with iceServers list",
                ('{"iceServers":[{"urls":"stun:a.example"}]}',),
                [{"urls": "stun:a.example"}],
                {(1, 3), (3, 4), (4, 5), (5, 9)},
            ),
            ("BP3", "Dict without iceServers -> None", ('{"other":1}',), None, {(4, 6), (6, 8), (8, 9)}),
            (
                "BP4",
                "Raw list of ICE dicts",
                ('[{"urls":"turn:b.example"}]',),
                [{"urls": "turn:b.example"}],
                {(3, 6), (6, 7), (7, 9)},
            ),
        ],
    },
    {
        "id": "WB-10",
        "kind": "Python",
        "name": "_merge_with_stun()",
        "module": "webrtc_ice.py",
        "subsystem": "Video Connection (WebRTC)",
        "func": _merge_with_stun,
        "source_file": _WEBRTC_FILE,
        "target_name": "_merge_with_stun",
        "line_handler": _handle_merge_stun_line,
        "entry_node": 1,
        "exit_node": 9,
        "nodes": set(range(1, 10)),
        "predicates": {2, 3, 4, 6},
        "edges": {(1, 2), (2, 3), (2, 8), (3, 2), (3, 4), (4, 2), (4, 5), (5, 6), (6, 2), (6, 7), (7, 2), (8, 9)},
        "infeasible_edges": set(),
        "expected_cc": 5,
        "loop_pattern": None,
        "notes": [f"0-iteration path [1-2-8-9] is not realizable ({len(DEFAULT_STUN_SERVERS)} default STUN servers)."],
        "cases": [
            (
                "BP1",
                "Invalid non-dict entry skipped",
                (["not-a-dict"],),
                DEFAULT_STUN_SERVERS,
                {(1, 2), (2, 3), (3, 2), (3, 4), (4, 5), (5, 6), (6, 7), (7, 2), (2, 8), (8, 9)},
            ),
            ("BP2", "Dict missing urls skipped", ([{"username": "x"}],), DEFAULT_STUN_SERVERS, {(4, 2)}),
            ("BP3", "Duplicate STUN entry deduplicated", ([DEFAULT_STUN_SERVERS[0]],), DEFAULT_STUN_SERVERS, {(6, 2)}),
        ],
    },
    # --- B. Postgres RPC Business Rule Mirrors (Booking, Reschedule, Cancellation, Hold Expiry) ---
    {
        "id": "WB-11",
        "kind": "SQL-Mirror",
        "name": "evaluate_booking_slot()",
        "module": "02_functions.sql + 12_*.sql",
        "subsystem": "Slot Booking & Fee Split",
        "func": evaluate_booking_slot,
        "source_file": _THIS_FILE,
        "target_name": "evaluate_booking_slot",
        "line_handler": _handle_booking_line,
        "entry_node": 1,
        "exit_node": 15,
        "nodes": set(range(1, 16)),
        "predicates": {1, 3, 5, 7, 9, 12},
        "edges": {
            (1, 2),
            (1, 3),
            (2, 15),
            (3, 4),
            (3, 5),
            (4, 15),
            (5, 6),
            (5, 7),
            (6, 15),
            (7, 8),
            (7, 9),
            (8, 15),
            (9, 10),
            (9, 11),
            (10, 15),
            (11, 12),
            (12, 13),
            (12, 14),
            (13, 15),
            (14, 15),
        },
        "infeasible_edges": set(),
        "expected_cc": 7,
        "loop_pattern": None,
        "notes": ["Mirrors public.book_appointment_slot() (0..7d window, 75/25 fee split, 30-min pending hold)."],
        "cases": [
            (
                "BP1",
                "Unauthenticated caller rejected",
                (False, 2, True, False, True, 1000, "TRX1"),
                {"status": "REJECT_AUTH"},
                {(1, 2), (2, 15)},
            ),
            (
                "BP2",
                "Out-of-window date rejected",
                (True, 10, True, False, True, 1000, "TRX1"),
                {"status": "REJECT_WINDOW"},
                {(1, 3), (3, 4), (4, 15)},
            ),
            (
                "BP3",
                "Unverified/inactive doctor rejected",
                (True, 2, False, False, True, 1000, "TRX1"),
                {"status": "REJECT_DOCTOR"},
                {(3, 5), (5, 6), (6, 15)},
            ),
            (
                "BP4",
                "Doctor blackout leave rejected",
                (True, 2, True, True, True, 1000, "TRX1"),
                {"status": "REJECT_BLACKOUT"},
                {(5, 7), (7, 8), (8, 15)},
            ),
            (
                "BP5",
                "Outside schedule interval rejected",
                (True, 2, True, False, False, 1000, "TRX1"),
                {"status": "REJECT_INTERVAL"},
                {(7, 9), (9, 10), (10, 15)},
            ),
            (
                "BP6",
                "Paid booking (25/75 split, 0m hold)",
                (True, 2, True, False, True, 1000, "BKASH99"),
                {"status": "BOOKED_PAID", "platform_fee": 250, "doctor_share": 750, "hold_min": 0},
                {(9, 11), (11, 12), (12, 13), (13, 15)},
            ),
            (
                "BP7",
                "Unpaid booking gets 30-min hold",
                (True, 2, True, False, True, 1000, None),
                {"status": "BOOKED_PENDING", "platform_fee": 250, "doctor_share": 750, "hold_min": 30},
                {(12, 14), (14, 15)},
            ),
        ],
    },
    {
        "id": "WB-12",
        "kind": "SQL-Mirror",
        "name": "evaluate_reschedule_rule()",
        "module": "12_payment_hold_30_minutes.sql",
        "subsystem": "Appointment Rescheduling",
        "func": evaluate_reschedule_rule,
        "source_file": _THIS_FILE,
        "target_name": "evaluate_reschedule_rule",
        "line_handler": _handle_reschedule_line,
        "entry_node": 1,
        "exit_node": 15,
        "nodes": set(range(1, 16)),
        "predicates": {1, 3, 5, 7, 9, 12},
        "edges": {
            (1, 2),
            (1, 3),
            (2, 15),
            (3, 4),
            (3, 5),
            (4, 15),
            (5, 6),
            (5, 7),
            (6, 15),
            (7, 8),
            (7, 9),
            (8, 15),
            (9, 10),
            (9, 11),
            (10, 15),
            (11, 12),
            (12, 13),
            (12, 14),
            (13, 15),
            (14, 15),
        },
        "infeasible_edges": set(),
        "expected_cc": 7,
        "loop_pattern": None,
        "notes": [
            "Mirrors public.reschedule_appointment() (>=1 day notice, 300 BDT fee split 150/150, no double-charge)."
        ],
        "cases": [
            (
                "BP1",
                "Unauthorized caller rejected",
                (False, "UPCOMING", 2, 3, True, False),
                {"status": "REJECT_AUTH"},
                {(1, 2), (2, 15)},
            ),
            (
                "BP2",
                "Cancelled/completed rejected",
                (True, "COMPLETED", 2, 3, True, False),
                {"status": "REJECT_STATUS"},
                {(1, 3), (3, 4), (4, 15)},
            ),
            (
                "BP3",
                "Same-day reschedule rejected",
                (True, "UPCOMING", 0, 3, True, False),
                {"status": "REJECT_NOTICE"},
                {(3, 5), (5, 6), (6, 15)},
            ),
            (
                "BP4",
                "Replacement date > 7d rejected",
                (True, "UPCOMING", 2, 9, True, False),
                {"status": "REJECT_WINDOW"},
                {(5, 7), (7, 8), (8, 15)},
            ),
            (
                "BP5",
                "Occupied/blackout slot rejected",
                (True, "UPCOMING", 2, 4, False, False),
                {"status": "REJECT_SLOT"},
                {(7, 9), (9, 10), (10, 15)},
            ),
            (
                "BP6",
                "Re-reschedule avoids double fee",
                (True, "RESCHEDULED", 2, 4, True, True),
                {"status": "RESCHEDULED_EXISTING_HOLD", "fee_added": 0, "hold_min": 30},
                {(9, 11), (11, 12), (12, 13), (13, 15)},
            ),
            (
                "BP7",
                "New reschedule adds 300 BDT fee",
                (True, "UPCOMING", 2, 4, True, False),
                {
                    "status": "RESCHEDULED_NEW_HOLD",
                    "fee_added": 300,
                    "doctor_share": 150,
                    "platform_fee": 150,
                    "hold_min": 30,
                },
                {(12, 14), (14, 15)},
            ),
        ],
    },
    {
        "id": "WB-13",
        "kind": "SQL-Mirror",
        "name": "evaluate_patient_cancellation()",
        "module": "02_functions.sql",
        "subsystem": "Cancellation & Refund Policy",
        "func": evaluate_patient_cancellation,
        "source_file": _THIS_FILE,
        "target_name": "evaluate_patient_cancellation",
        "line_handler": _handle_cancellation_line,
        "entry_node": 1,
        "exit_node": 11,
        "nodes": set(range(1, 12)),
        "predicates": {1, 3, 5, 8},
        "edges": {
            (1, 2),
            (1, 3),
            (2, 11),
            (3, 4),
            (3, 5),
            (4, 11),
            (5, 6),
            (5, 7),
            (6, 8),
            (7, 8),
            (8, 9),
            (8, 10),
            (9, 11),
            (10, 11),
        },
        "infeasible_edges": set(),
        "expected_cc": 5,
        "loop_pattern": None,
        "notes": ["Mirrors public.cancel_appointment_patient() (>=24h: 80% refund, <24h: forfeited)."],
        "cases": [
            (
                "BP1",
                "Unauthorized caller rejected",
                (False, "UPCOMING", 30.0, 1000),
                {"status": "REJECT_AUTH"},
                {(1, 2), (2, 11)},
            ),
            (
                "BP2",
                "Already cancelled rejected",
                (True, "CANCELLED", 30.0, 1000),
                {"status": "REJECT_ALREADY_CANCELLED"},
                {(1, 3), (3, 4), (4, 11)},
            ),
            (
                "BP3",
                "Early cancel (>=24h) -> 80% refund",
                (True, "UPCOMING", 24.0, 1000),
                {"status": "CANCELLED", "payment_status": "REFUNDED", "refund_type": "partial", "refund_amount": 800},
                {(3, 5), (5, 6), (6, 8), (8, 9), (9, 11)},
            ),
            (
                "BP4",
                "Late cancel (<24h) -> forfeited",
                (True, "UPCOMING", 12.0, 1000),
                {"status": "CANCELLED", "payment_status": "UNCHANGED", "refund_type": "forfeited", "refund_amount": 0},
                {(5, 7), (7, 8), (8, 10), (10, 11)},
            ),
        ],
    },
    {
        "id": "WB-14",
        "kind": "SQL-Mirror",
        "name": "evaluate_payment_hold_expiry()",
        "module": "12_payment_hold_30_minutes.sql",
        "subsystem": "30-Min Payment Hold Expiry",
        "func": evaluate_payment_hold_expiry,
        "source_file": _THIS_FILE,
        "target_name": "evaluate_payment_hold_expiry",
        "line_handler": _handle_hold_expiry_line,
        "entry_node": 1,
        "exit_node": 10,
        "nodes": set(range(1, 11)),
        "predicates": {1, 3, 5, 6},
        "edges": {
            (1, 2),
            (1, 3),
            (2, 10),
            (3, 4),
            (3, 5),
            (4, 10),
            (5, 6),
            (5, 9),
            (6, 7),
            (6, 8),
            (7, 10),
            (8, 10),
            (9, 10),
        },
        "infeasible_edges": set(),
        "expected_cc": 5,
        "loop_pattern": None,
        "notes": ["Mirrors public.expire_unpaid_appointments() (30-min expiration & reschedule rollback)."],
        "cases": [
            (
                "BP1",
                "Hold < 30m stays active",
                (15.0, "PENDING", False, False),
                {"action": "KEEP_HOLD"},
                {(1, 2), (2, 10)},
            ),
            (
                "BP2",
                "Unpaid booking >= 30m cancels",
                (30.0, "PENDING", False, False),
                {"action": "EXPIRE_CANCEL_BOOKING"},
                {(1, 3), (3, 4), (4, 10)},
            ),
            (
                "BP3",
                "Unpaid reschedule reverts slot",
                (35.0, "PAID", True, True),
                {"action": "REVERT_PREV_SLOT"},
                {(3, 5), (5, 6), (6, 7), (7, 10)},
            ),
            (
                "BP4",
                "Unpaid reschedule conflict clears hold",
                (35.0, "PAID", True, False),
                {"action": "CLEAR_HOLD_KEEP_SLOT"},
                {(6, 8), (8, 10)},
            ),
            (
                "BP5",
                "Stale hold on settled row cleared",
                (40.0, "PAID", False, False),
                {"action": "CLEAR_STALE_TIMESTAMP"},
                {(5, 9), (9, 10)},
            ),
        ],
    },
]


# ---------------------------------------------------------------------------
# Pytest test suite (verifies invariants + full feasible coverage for all 14)
# ---------------------------------------------------------------------------
def test_all_cfg_structural_invariants():
    for suite in WHITEBOX_SUITES:
        _check_structural_invariants(suite)


def test_all_basis_path_suites_and_coverage():
    for suite in WHITEBOX_SUITES:
        feasible_edges = suite["edges"] - suite["infeasible_edges"]
        assert len(suite["cases"]) <= suite["expected_cc"], f"{suite['id']}: exceeded CC bound"

        covered_nodes: Set[int] = set()
        covered_edges: Set[Tuple[int, int]] = set()

        for path_id, desc, args, expected, required_edges in suite["cases"]:
            actual, nodes, edges = _trace_call(
                suite["func"],
                args,
                suite["source_file"],
                suite["target_name"],
                suite["line_handler"],
                suite["exit_node"],
            )
            assert actual == expected, f"{suite['id']} {path_id} FAIL ({desc}): expected {expected!r}, got {actual!r}"
            edge_set = set(edges)
            assert edge_set.issubset(suite["edges"]), (
                f"{suite['id']} {path_id}: unexpected edges {edge_set - suite['edges']}"
            )
            assert required_edges.issubset(edge_set), (
                f"{suite['id']} {path_id}: missing required edges {required_edges - edge_set}"
            )
            covered_nodes.update(nodes)
            covered_edges.update(edge_set)

        assert covered_nodes == suite["nodes"], f"{suite['id']}: uncovered nodes {suite['nodes'] - covered_nodes}"
        assert covered_edges == feasible_edges, (
            f"{suite['id']}: uncovered feasible edges {feasible_edges - covered_edges}"
        )


def test_extra_edge_case_empty_string_specialty():
    actual, nodes, _ = _trace_call(
        get_specialty_for_disease, ("",), _DISEASE_FILE, "get_specialty_for_disease", _handle_specialty_line, 12
    )
    assert actual == SPECIALTIES["GENERAL_MEDICINE"]
    assert nodes == [1, 2, 12]


# ---------------------------------------------------------------------------
# Standalone console runner (per-function + aggregate summary)
# ---------------------------------------------------------------------------
def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    print("\n=== MeetDoc Whole-Project White-Box Testing Suite ===")

    total_nodes = 0
    total_cov_nodes = 0
    total_edges = 0
    total_feasible_edges = 0
    total_cov_edges = 0
    total_predicates = 0
    total_cc = 0
    total_cases = 0
    total_passed = 0
    python_units = 0
    sql_units = 0

    for suite in WHITEBOX_SUITES:
        _check_structural_invariants(suite)
        feasible_edges = suite["edges"] - suite["infeasible_edges"]
        if suite["kind"] == "Python":
            python_units += 1
        else:
            sql_units += 1

        print(
            f"\n--- [{suite['id']} | {suite['kind']}] {suite['module']} :: {suite['name']} ({suite['subsystem']}) ---"
        )
        e_minus_n_plus_2 = len(suite["edges"]) - len(suite["nodes"]) + 2
        p_plus_1 = len(suite["predicates"]) + 1
        print(
            f"    N={len(suite['nodes'])} | E={len(suite['edges'])} | P={len(suite['predicates'])} | "
            f"CC={suite['expected_cc']} (E-N+2={e_minus_n_plus_2}, P+1={p_plus_1})"
        )

        suite_nodes: Set[int] = set()
        suite_edges: Set[Tuple[int, int]] = set()
        suite_passed = 0

        for path_id, desc, args, expected, required_edges in suite["cases"]:
            actual, nodes, edges = _trace_call(
                suite["func"],
                args,
                suite["source_file"],
                suite["target_name"],
                suite["line_handler"],
                suite["exit_node"],
            )
            edge_set = set(edges)
            ok = actual == expected and required_edges.issubset(edge_set) and edge_set.issubset(suite["edges"])
            if ok:
                suite_passed += 1
            suite_nodes.update(nodes)
            suite_edges.update(edge_set)
            mark = "\u2713" if ok else "\u2717"
            status = "PASS" if ok else "FAIL"
            path_str = _compress_path(nodes, suite["loop_pattern"])
            print(f"    {mark} {status}  [{path_id}] {desc:<44} | [{path_str}]")

        n_pct = len(suite_nodes) * 100.0 / len(suite["nodes"])
        fe_pct = len(suite_edges) * 100.0 / len(feasible_edges)
        e_pct = len(suite_edges) * 100.0 / len(suite["edges"])
        infeas = len(suite["infeasible_edges"])
        edge_note = (
            f"{len(suite_edges)}/{len(suite['edges'])} ({e_pct:.0f}% syntactic | {fe_pct:.0f}% feasible, {infeas} dead)"
            if infeas
            else f"{len(suite_edges)}/{len(suite['edges'])} ({e_pct:.0f}%)"
        )
        print(
            f"    Coverage: Paths {suite_passed}/{len(suite['cases'])} (CC<={suite['expected_cc']}) | "
            f"Nodes {len(suite_nodes)}/{len(suite['nodes'])} ({n_pct:.0f}%) | Edges {edge_note}"
        )
        for note in suite["notes"]:
            print(f"    Note: {note}")

        total_nodes += len(suite["nodes"])
        total_cov_nodes += len(suite_nodes)
        total_edges += len(suite["edges"])
        total_feasible_edges += len(feasible_edges)
        total_cov_edges += len(suite_edges)
        total_predicates += len(suite["predicates"])
        total_cc += suite["expected_cc"]
        total_cases += len(suite["cases"])
        total_passed += suite_passed

    print("\n=== Aggregate Whole-Project White-Box Summary ===")
    print(
        f"Functions Tested        : {len(WHITEBOX_SUITES)} units "
        f"({python_units} live Python + {sql_units} SQL RPC mirrors)"
    )
    print(f"Total Basis Paths       : {total_passed}/{total_cases} PASSED (sum of CC upper bounds = {total_cc})")
    print(f"Total Nodes Covered     : {total_cov_nodes}/{total_nodes} ({total_cov_nodes * 100.0 / total_nodes:.1f}%)")
    print(
        f"Total Feasible Edges    : {total_cov_edges}/{total_feasible_edges} "
        f"({total_cov_edges * 100.0 / total_feasible_edges:.1f}%)"
    )
    print(
        f"Total Syntactic Edges   : {total_cov_edges}/{total_edges} "
        f"({total_cov_edges * 100.0 / total_edges:.1f}% — 1 dead branch in is_clear_winner)"
    )
    print(f"Total Predicates Tested : {total_predicates}")
    print("Key Findings Discovered : 1) get_specialty_for_disease('   ') returns 'Cardiology' (whitespace bug)")
    print("                          2) is_clear_winner() line 151 (avg <= 0.85) is a redundant/dead branch")
    print("                          3) 0-loop paths in WB-1, WB-5 & WB-10 are unrealizable (non-empty constants)")

    ok_all = total_passed == total_cases and total_cov_nodes == total_nodes and total_cov_edges == total_feasible_edges
    return 0 if ok_all else 1


if __name__ == "__main__":
    raise SystemExit(main())
