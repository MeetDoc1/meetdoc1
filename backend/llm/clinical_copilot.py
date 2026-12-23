"""Cohesive clinical copilot service for physician SOAP drafting and lab document explanation."""

from __future__ import annotations

from typing import Any, Callable, Dict, Iterable, List, Optional

from llm.groq_client import (
    analyze_medical_document as default_analyze_medical_document,
    ask_ai_json as default_ask_ai_json,
    resolve_llm_provider,
)

DEFAULT_INTERPRET_DISCLAIMER = (
    "Informational AI summary only. Discuss all results with a licensed physician."
)


def format_transcript_block(turns: Iterable[Any], limit: int = 25) -> str:
    """Format recent consultation chat messages into a compact prompt transcript."""
    lines: List[str] = []
    recent = list(turns)[-limit:]
    for turn in recent:
        text = str(getattr(turn, "text", "") or "").strip()
        if not text:
            continue
        time_str = str(getattr(turn, "time", "") or "--")
        sender = str(getattr(turn, "senderName", None) or getattr(turn, "senderRole", "patient")).strip()
        lines.append(f"[{time_str}] {sender}: {text}")
    return "\n".join(lines) or "No live chat messages recorded yet."


def generate_soap_draft(
    *,
    patient_name: str,
    chief_complaint: str,
    chat_transcript: Iterable[Any],
    current_notes: str,
    shared_records: Iterable[str],
    llm_json_fn: Optional[Callable[..., Dict[str, Any]]] = None,
    provider_fn: Optional[Callable[[], str]] = None,
) -> Dict[str, str]:
    """Generate structured SOAP clinical notes and bilingual patient advice from consultation context."""
    ask_fn = llm_json_fn or default_ask_ai_json
    resolve_provider = provider_fn or resolve_llm_provider

    transcript_block = format_transcript_block(chat_transcript)
    records_list = [str(r) for r in shared_records if str(r).strip()][:10]
    records_block = ", ".join(records_list) or "None"

    system_prompt = (
        "You are a clinical documentation copilot assisting a licensed BMDC physician on MeetDoc. "
        "Synthesize concise, accurate SOAP notes solely from the provided consultation details. "
        "Do not invent test values or vitals not present in the input. Respond with valid JSON only."
    )
    user_prompt = f"""
Patient: {patient_name}
Chief Complaint: {chief_complaint or "Not specified"}
Shared Lab Documents: {records_block}
Existing Draft Notes: {current_notes or "None"}

Consultation Transcript:
{transcript_block}

Return ONLY a JSON object with exact keys:
{{
  "soap_notes": "Subjective: ...\\nObjective: ...\\nAssessment: ...\\nPlan: ...",
  "suggested_diagnosis": "Concise tentative clinical assessment for physician verification",
  "patient_advice": "2-3 concise sentences of supportive patient instructions in English",
  "patient_advice_bn": "2-3 concise sentences of supportive patient instructions in natural Bengali (বাংলা)"
}}
"""
    parsed = ask_fn(user_prompt, system=system_prompt, max_tokens=900, tier="smart")
    return {
        "status": "OK",
        "soap_notes": str(parsed.get("soap_notes") or current_notes or ""),
        "suggested_diagnosis": str(parsed.get("suggested_diagnosis") or ""),
        "patient_advice": str(parsed.get("patient_advice") or ""),
        "patient_advice_bn": str(parsed.get("patient_advice_bn") or ""),
        "provider": resolve_provider(),
    }


def interpret_medical_document(
    *,
    title: str,
    record_type: str,
    file_name: Optional[str] = None,
    file_base64: Optional[str] = None,
    mime_type: Optional[str] = None,
    text_excerpt: Optional[str] = None,
    doc_analyze_fn: Optional[Callable[..., Dict[str, Any]]] = None,
    provider_fn: Optional[Callable[[], str]] = None,
) -> Dict[str, Any]:
    """Translate lab reports or clinical documents into bilingual plain-language explanations."""
    analyze_fn = doc_analyze_fn or default_analyze_medical_document
    resolve_provider = provider_fn or resolve_llm_provider

    system_prompt = (
        "You are a bilingual (English + Bengali) clinical report explainer on MeetDoc. "
        "Translate lab findings into clear, reassuring, accurate summaries for patients without prescribing medications "
        "or giving a definitive diagnosis. Always respond with valid JSON only."
    )
    user_prompt = f"""
Document Title: {title}
Document Type: {record_type}
File Name: {file_name or "Document"}
Additional Context / Text Excerpt: {text_excerpt or "Inspect attached medical document carefully."}

Return ONLY a JSON object with exact keys:
{{
  "summary": "Clear 2-3 sentence summary of key observations in English",
  "summary_bn": "Clear 2-3 sentence summary in natural Bengali (বাংলা)",
  "findings": ["Bullet point 1 in English", "Bullet point 2 in English"],
  "findings_bn": ["Bullet point 1 in Bengali", "Bullet point 2 in Bengali"],
  "disclaimer": "Informational AI explanation only. Please review these findings with your MeetDoc physician."
}}
"""
    parsed = analyze_fn(
        user_prompt,
        file_base64=file_base64,
        mime_type=mime_type,
        system=system_prompt,
        max_tokens=1000,
    )
    findings = [str(x) for x in (parsed.get("findings") or []) if str(x).strip()]
    findings_bn = [str(x) for x in (parsed.get("findings_bn") or []) if str(x).strip()]
    summary = str(parsed.get("summary") or "Document reviewed.")

    return {
        "status": "OK",
        "summary": summary,
        "summary_bn": str(parsed.get("summary_bn") or summary or "নথি পর্যালোচনা করা হয়েছে।"),
        "findings": findings,
        "findings_bn": findings_bn or findings,
        "disclaimer": str(parsed.get("disclaimer") or DEFAULT_INTERPRET_DISCLAIMER),
        "provider": resolve_provider(),
    }
