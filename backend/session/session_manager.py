import re
from typing import Dict, List


def _dedupe_ci(items: List[str]) -> List[str]:
    """
    Deduplicate clinical symptom strings case-insensitively and fold shorter generic
    phrases (e.g. "Dark urine") into more descriptive equivalents ("Dark reddish-brown urine")
    so Symptom Summary UI chips never repeat the same symptom.
    """
    result: List[str] = []
    token_sets: List[set[str]] = []

    def _sig_tokens(val: str) -> set[str]:
        words = re.findall(r"[a-z0-9]+", val.lower())
        return {w for w in words if len(w) >= 3 and w not in {"the", "and", "with", "for", "very", "mild"}}

    for raw in items:
        cleaned = re.sub(r"\s+", " ", str(raw or "")).strip(" .,:;-")
        if not cleaned:
            continue
        key = cleaned.lower()
        cur_tokens = _sig_tokens(cleaned)

        replaced_or_skipped = False
        for idx, existing in enumerate(result):
            ex_key = existing.lower()
            ex_tokens = token_sets[idx]
            if key == ex_key:
                replaced_or_skipped = True
                break
            if len(cur_tokens) >= 2 and len(ex_tokens) >= 2:
                if ex_tokens.issubset(cur_tokens) and len(cleaned) >= len(existing):
                    # New multi-word phrase is strictly more specific than existing generic phrase
                    result[idx] = cleaned
                    token_sets[idx] = cur_tokens
                    replaced_or_skipped = True
                    break
                if cur_tokens.issubset(ex_tokens):
                    # Existing multi-word phrase is already equal or more specific
                    replaced_or_skipped = True
                    break

        if not replaced_or_skipped:
            result.append(cleaned)
            token_sets.append(cur_tokens)

    return result


class MedicalSession:
    MAX_FOLLOWUPS = 4

    def __init__(self, original_question: str):
        self.original_question = original_question
        self.followup_count = 0
        self.turn_count = 0
        self.history: List[Dict[str, str]] = []
        self.known_information: Dict[str, str] = {}
        self.present_symptoms: List[str] = []
        self.ruled_out_symptoms: List[str] = []
        self.candidate_diseases: List[Dict] = []
        self.asked_questions: List[str] = []
        self.pending_followup_question: str | None = None
        self.completed = False

    def reset(self, new_question: str) -> None:
        self.original_question = new_question
        self.followup_count = 0
        self.turn_count = 0
        self.history = []
        self.known_information = {}
        self.present_symptoms = []
        self.ruled_out_symptoms = []
        self.candidate_diseases = []
        self.asked_questions = []
        self.pending_followup_question = None
        self.completed = False

    def add_followup(self, question: str, answer: str) -> None:
        self.history.append({
            "question": question,
            "answer": answer,
        })
        self.followup_count += 1

    def update_information(self, key: str, value: str) -> None:
        self.known_information[key] = value

    def update_symptom_state(
        self,
        present: List[str] | None = None,
        ruled_out: List[str] | None = None,
    ) -> None:
        """Merge confirmed positive and ruled-out symptoms without keeping contradictions."""
        new_ruled = _dedupe_ci(list(self.ruled_out_symptoms) + list(ruled_out or []))
        ruled_keys = {r.lower() for r in new_ruled}

        # Explicitly denied items must never remain in present_symptoms
        merged_present = _dedupe_ci(list(self.present_symptoms) + list(present or []))
        filtered_present: List[str] = []
        for item in merged_present:
            item_lower = item.lower()
            if item_lower in ruled_keys or any(
                r in item_lower and len(r) >= 4 for r in ruled_keys
            ):
                continue
            filtered_present.append(item)

        self.present_symptoms = filtered_present
        self.ruled_out_symptoms = new_ruled

    def build_positive_symptom_query(self) -> str:
        """
        Build a RAG search query using ONLY confirmed positive symptoms so denied
        terms ("no fever", "not typhoid") never poison vector similarity search.
        """
        if self.present_symptoms:
            return ", ".join(self.present_symptoms)
        # Fallback if NLP extraction found nothing yet: strip negation clauses first
        scrubbed = re.sub(
            r"\b(?:no|not|without|never|don't have|do not have|denied|negative for)\s+[a-z0-9\s-]{2,35}",
            " ",
            self.original_question,
            flags=re.IGNORECASE,
        )
        scrubbed = re.sub(r"\s+", " ", scrubbed).strip()
        return scrubbed or self.original_question.strip()

    def update_candidates(self, candidates: List[Dict]) -> None:
        self.candidate_diseases = candidates

    def can_continue(self) -> bool:
        return self.followup_count < self.MAX_FOLLOWUPS

    def build_search_query(self) -> str:
        query_parts = [self.original_question.strip()]
        for item in self.history:
            question = item.get("question", "")
            answer = item.get("answer", "")
            query_parts.append(
                f"Follow-up question: {question}\n"
                f"User answer: {answer}"
            )
        return "\n\n".join(query_parts)

    def get_history(self) -> List[Dict[str, str]]:
        return self.history
