"""Black-box testing (Equivalence Partitioning & Boundary Value Analysis) for key MeetDoc constraints.

Run directly for slide-style console output:
    python backend/tests/test_blackbox_constraints.py

Or run with pytest:
    pytest backend/tests/test_blackbox_constraints.py

Each constraint function mirrors a real rule enforced in the MeetDoc codebase:
1. Appointment advance booking window   -> supabase/migrations/02_functions.sql (0..7 days ahead)
2. Patient cancellation refund policy   -> supabase/migrations/02_functions.sql (>=24h: 80% refund, <24h: forfeited)
3. Consultation fee positivity & split  -> supabase/migrations/01_schema.sql & 02_functions.sql (fee > 0)
4. Patient review rating                -> supabase/migrations/01_schema.sql (integer 1..5)
5. AI triage chat message length        -> backend/schemas.py & backend/main.py (1..2000 trimmed chars)
6. Unpaid booking payment hold window   -> supabase/migrations/12_payment_hold_30_minutes.sql (30 min hold)
"""

from __future__ import annotations

import sys

# ---------------------------------------------------------------------------
# System-under-test constraint rules (black-box specifications)
# ---------------------------------------------------------------------------


def check_booking_window(days_ahead: int) -> str:
    """Appointments may be booked from today (0) up to 7 days in advance."""
    if days_ahead < 0:
        return "Rejected: Past Date"
    if days_ahead > 7:
        return "Rejected: Exceeds 7 Days"
    return "Allowed"


def check_cancellation_refund(hours_remaining: float, fee: int) -> tuple[str, int]:
    """Cancel >= 24h before slot -> 80% refund; < 24h -> forfeited (0 refund)."""
    if hours_remaining >= 24.0:
        return ("Partial Refund", round(fee * 0.80))
    return ("Forfeited", 0)


def check_consultation_fee(fee: int) -> str:
    """Consultation fee must be strictly positive (fee > 0)."""
    if isinstance(fee, bool) or not isinstance(fee, int):
        return "Invalid"
    if fee <= 0:
        return "Invalid"
    return "Valid"


def check_review_rating(rating: int) -> str:
    """Patient review rating must be an integer between 1 and 5 inclusive."""
    if isinstance(rating, bool) or not isinstance(rating, int):
        return "Invalid"
    if 1 <= rating <= 5:
        return "Valid"
    return "Invalid"


def check_chat_message(message: str) -> str:
    """AI triage message must be 1..2000 characters after trimming whitespace."""
    length = len(message.strip())
    if length < 1:
        return "Rejected: Empty"
    if length > 2000:
        return "Rejected: Too Long"
    return "Accepted"


def check_payment_hold(minutes_elapsed: float) -> str:
    """Unpaid booking/reschedule hold stays active for < 30 min, expires at >= 30 min."""
    if minutes_elapsed < 0:
        return "Invalid"
    if minutes_elapsed < 30.0:
        return "Active Hold"
    return "Expired"


# ---------------------------------------------------------------------------
# Equivalence Partitioning (EP) test cases
# Format: (label, partition, fn, args, expected)
# ---------------------------------------------------------------------------
EP_TESTS = [
    # 1. Appointment advance booking window (0..7 days)
    ("Booking Window", "Invalid Past (-3d)", check_booking_window, (-3,), "Rejected: Past Date"),
    ("Booking Window", "Valid Window (3d)", check_booking_window, (3,), "Allowed"),
    ("Booking Window", "Invalid Too Far (14d)", check_booking_window, (14,), "Rejected: Exceeds 7 Days"),
    # 2. Cancellation refund policy (fee=1000 BDT)
    ("Cancellation Refund", "Late <24h (10h)", check_cancellation_refund, (10.0, 1000), ("Forfeited", 0)),
    ("Cancellation Refund", "Early >=24h (48h)", check_cancellation_refund, (48.0, 1000), ("Partial Refund", 800)),
    ("Cancellation Refund", "Past Slot (-2h)", check_cancellation_refund, (-2.0, 1000), ("Forfeited", 0)),
    # 3. Consultation fee (> 0)
    ("Consultation Fee", "Invalid Negative (-500)", check_consultation_fee, (-500,), "Invalid"),
    ("Consultation Fee", "Invalid Zero (0)", check_consultation_fee, (0,), "Invalid"),
    ("Consultation Fee", "Valid Fee (800)", check_consultation_fee, (800,), "Valid"),
    # 4. Review rating (1..5)
    ("Review Rating", "Invalid Low (0)", check_review_rating, (0,), "Invalid"),
    ("Review Rating", "Valid Rating (4)", check_review_rating, (4,), "Valid"),
    ("Review Rating", "Invalid High (6)", check_review_rating, (6,), "Invalid"),
    # 5. AI chat message length (1..2000)
    ("Chat Message", "Invalid Blank ('   ')", check_chat_message, ("   ",), "Rejected: Empty"),
    ("Chat Message", "Valid Query", check_chat_message, ("I have fever and cough",), "Accepted"),
    ("Chat Message", "Invalid Too Long (2500)", check_chat_message, ("a" * 2500,), "Rejected: Too Long"),
    # 6. Payment hold window (30 minutes)
    ("Payment Hold", "Invalid Negative (-5m)", check_payment_hold, (-5.0,), "Invalid"),
    ("Payment Hold", "Active Hold (12m)", check_payment_hold, (12.0,), "Active Hold"),
    ("Payment Hold", "Expired Hold (45m)", check_payment_hold, (45.0,), "Expired"),
]


# ---------------------------------------------------------------------------
# Boundary Value Analysis (BVA) test cases
# Format: (label, boundary, fn, args, expected)
# ---------------------------------------------------------------------------
BVA_TESTS = [
    # 1. Appointment advance booking window (min=0, max=7)
    ("Booking Window", "min-1 (-1d)", check_booking_window, (-1,), "Rejected: Past Date"),
    ("Booking Window", "min (0d)", check_booking_window, (0,), "Allowed"),
    ("Booking Window", "min+1 (1d)", check_booking_window, (1,), "Allowed"),
    ("Booking Window", "max-1 (6d)", check_booking_window, (6,), "Allowed"),
    ("Booking Window", "max (7d)", check_booking_window, (7,), "Allowed"),
    ("Booking Window", "max+1 (8d)", check_booking_window, (8,), "Rejected: Exceeds 7 Days"),
    # 2. Cancellation refund threshold (24.0h, fee=1000 BDT)
    ("Cancellation Refund", "24h-0.1 (23.9h)", check_cancellation_refund, (23.9, 1000), ("Forfeited", 0)),
    ("Cancellation Refund", "exact (24.0h)", check_cancellation_refund, (24.0, 1000), ("Partial Refund", 800)),
    ("Cancellation Refund", "24h+0.1 (24.1h)", check_cancellation_refund, (24.1, 1000), ("Partial Refund", 800)),
    # 3. Consultation fee (> 0)
    ("Consultation Fee", "min-1 (0)", check_consultation_fee, (0,), "Invalid"),
    ("Consultation Fee", "min (1)", check_consultation_fee, (1,), "Valid"),
    # 4. Review rating (min=1, max=5)
    ("Review Rating", "min-1 (0)", check_review_rating, (0,), "Invalid"),
    ("Review Rating", "min (1)", check_review_rating, (1,), "Valid"),
    ("Review Rating", "min+1 (2)", check_review_rating, (2,), "Valid"),
    ("Review Rating", "max-1 (4)", check_review_rating, (4,), "Valid"),
    ("Review Rating", "max (5)", check_review_rating, (5,), "Valid"),
    ("Review Rating", "max+1 (6)", check_review_rating, (6,), "Invalid"),
    # 5. AI chat message length (min=1, max=2000)
    ("Chat Message", "min-1 (0 chars)", check_chat_message, ("",), "Rejected: Empty"),
    ("Chat Message", "min (1 char)", check_chat_message, ("a",), "Accepted"),
    ("Chat Message", "max (2000 chars)", check_chat_message, ("a" * 2000,), "Accepted"),
    ("Chat Message", "max+1 (2001 chars)", check_chat_message, ("a" * 2001,), "Rejected: Too Long"),
    # 6. Payment hold window (cutoff=30.0 min)
    ("Payment Hold", "min-1 (-0.1m)", check_payment_hold, (-0.1,), "Invalid"),
    ("Payment Hold", "min (0.0m)", check_payment_hold, (0.0,), "Active Hold"),
    ("Payment Hold", "cutoff-0.1 (29.9m)", check_payment_hold, (29.9,), "Active Hold"),
    ("Payment Hold", "cutoff (30.0m)", check_payment_hold, (30.0,), "Expired"),
    ("Payment Hold", "cutoff+0.1 (30.1m)", check_payment_hold, (30.1,), "Expired"),
]


# ---------------------------------------------------------------------------
# Pytest compatibility
# ---------------------------------------------------------------------------
def test_equivalence_partitioning():
    for label, partition, fn, args, expected in EP_TESTS:
        actual = fn(*args)
        assert actual == expected, f"EP FAIL [{label} - {partition}]: expected {expected!r}, got {actual!r}"


def test_boundary_value_analysis():
    for label, boundary, fn, args, expected in BVA_TESTS:
        actual = fn(*args)
        assert actual == expected, f"BVA FAIL [{label} - {boundary}]: expected {expected!r}, got {actual!r}"


# ---------------------------------------------------------------------------
# Standalone console runner (matches presentation slide output)
# ---------------------------------------------------------------------------
def _run_suite(title: str, cases: list[tuple]) -> tuple[int, int]:
    print(f"\n=== {title} ===")
    passed = 0
    for label, case_name, fn, args, expected in cases:
        result = fn(*args)
        ok = result == expected
        if ok:
            passed += 1
        symbol = "PASS" if ok else "FAIL"
        mark = "\u2713" if ok else "\u2717"
        print(f"{mark} {symbol}  [{label} | {case_name}] -> {result}")
    return passed, len(cases)


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    ep_passed, ep_total = _run_suite("Equivalence Partitioning (EP)", EP_TESTS)
    bva_passed, bva_total = _run_suite("Boundary Value Analysis (BVA)", BVA_TESTS)

    total_passed = ep_passed + bva_passed
    total_cases = ep_total + bva_total
    print(f"\nSummary: EP {ep_passed}/{ep_total} | BVA {bva_passed}/{bva_total} | Total {total_passed}/{total_cases}")
    return 0 if total_passed == total_cases else 1


if __name__ == "__main__":
    raise SystemExit(main())
