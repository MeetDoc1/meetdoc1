import os
import sys
import time
import uuid
from collections import defaultdict, deque
from typing import Any, Deque, Dict, List, Optional

# Ensure sibling backend modules (disease_specialties, llm, query, retrieval, session)
# resolve even when a serverless host imports backend.main from the repository root.
_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from disease_specialties import (
    SPECIALTIES,
    is_emergency_disease,
)
from llm.groq_client import (
    analyze_medical_document,
    ask_ai_json,
    is_anthropic_configured,
    is_groq_configured,
    is_llm_refusal,
    resolve_llm_provider,
)
from llm.specialist_router import recommend_doctor_specialist
from llm.triage_orchestrator import LLM_REFUSAL_FALLBACK_MESSAGE
from query import is_medication_request, process_session_message
from retrieval.chroma_search import resolve_data_path
from session.session_manager import MedicalSession
from webrtc_ice import get_ice_configuration

load_dotenv(os.path.join(_BACKEND_DIR, ".env"))

app = FastAPI(
    title="MeetDoc Cura AI Clinical Assistant API",
    description="Python FastAPI backend integrating Cura AI RAG system with MeetDoc Web and Mobile apps",
    version="1.0.0",
)

# CORS configuration for Web (Vite dev / prod) and Mobile clients
DEFAULT_ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "https://meetdoc-live.vercel.app",
]
raw_origins = os.getenv("ALLOWED_ORIGINS", "")
allowed_origins = (
    [o.strip().rstrip("/") for o in raw_origins.split(",") if o.strip()]
    if raw_origins.strip()
    else DEFAULT_ALLOWED_ORIGINS
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"^https://meetdoc[a-z0-9-]*\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Cache-Control"] = "no-store"
    return response


# In-memory session store: maps session_id -> MedicalSession
sessions: Dict[str, MedicalSession] = {}

# Sliding-window per-IP rate limiter to protect LLM API credits
rate_limit_buckets: Dict[str, Deque[float]] = defaultdict(deque)


def enforce_rate_limit(http_request: Request) -> None:
    try:
        limit = max(1, int(os.getenv("AI_RATE_LIMIT_PER_MIN", "30")))
    except ValueError:
        limit = 30
    client_ip = http_request.headers.get("x-forwarded-for", "").split(",")[0].strip() or (
        http_request.client.host if http_request.client else "unknown"
    )
    now = time.monotonic()
    bucket = rate_limit_buckets[client_ip]
    while bucket and (now - bucket[0]) > 60.0:
        bucket.popleft()
    if len(bucket) >= limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded for AI requests. Please wait a minute and retry.",
        )
    bucket.append(now)


class ChatRequest(BaseModel):
    session_id: Optional[str] = Field(default=None, description="Unique session identifier for conversation continuity")
    message: str = Field(..., min_length=1, max_length=2000, description="Patient medical query or response")
    is_first_message: bool = Field(
        default=False, description="Explicit flag indicating start of a new clinical session"
    )


class CandidateDisease(BaseModel):
    disease: str
    chunk_count: Optional[int] = None
    ranking_score: Optional[float] = None


class ChatResponse(BaseModel):
    session_id: str
    status: str  # FINAL | FOLLOWUP_REQUIRED | FALLBACK | REJECT | UNKNOWN | ERROR
    reply: str
    followup_question: Optional[str] = None
    followup_count: int = 0
    max_followups: int = 4
    disease: Optional[str] = None
    recommended_specialty: str
    recommended_specialist: Optional[str] = None
    confidence: Optional[str] = None
    citation: Optional[str] = None
    is_emergency: bool = False
    candidate_diseases: Optional[List[Dict[str, Any]]] = None
    specialist_reason: Optional[str] = None
    knowledge_source: Optional[str] = None
    present_symptoms: List[str] = Field(default_factory=list)
    ruled_out_symptoms: List[str] = Field(default_factory=list)


class ChatTurn(BaseModel):
    senderRole: str = "patient"
    senderName: Optional[str] = None
    text: str
    time: Optional[str] = None


class DraftSoapRequest(BaseModel):
    patient_name: str = Field(..., min_length=1, max_length=200)
    chief_complaint: str = Field(default="", max_length=1000)
    chat_transcript: List[ChatTurn] = Field(default_factory=list)
    current_notes: str = Field(default="", max_length=4000)
    shared_records: List[str] = Field(default_factory=list)
    language: str = Field(default="en")


class DraftSoapResponse(BaseModel):
    status: str
    soap_notes: str
    suggested_diagnosis: str
    patient_advice: str
    patient_advice_bn: str
    provider: str


class InterpretRecordRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=300)
    record_type: str = Field(default="Lab Report", max_length=100)
    file_name: Optional[str] = Field(default=None, max_length=300)
    file_base64: Optional[str] = None
    mime_type: Optional[str] = None
    text_excerpt: Optional[str] = Field(default=None, max_length=8000)


class InterpretRecordResponse(BaseModel):
    status: str
    summary: str
    summary_bn: str
    findings: List[str]
    findings_bn: List[str]
    disclaimer: str
    provider: str


EMERGENCY_KEYWORDS = [
    "crushing chest pain",
    "severe chest pain",
    "cannot breathe",
    "difficulty breathing",
    "choking",
    "face drooping",
    "arm weakness",
    "slurred speech",
    "stroke",
    "unconscious",
    "coughing up blood",
    "severe bleeding",
]


def check_emergency_text(text: str) -> bool:
    lower = text.lower()
    return any(k in lower for k in EMERGENCY_KEYWORDS)


@app.get("/health")
@app.get("/api/health")
def health_check():
    """Health check endpoint for development, deployment, and status monitoring."""
    base_dir = os.path.dirname(os.path.abspath(__file__))
    chroma_dir = os.getenv("CHROMA_PATH", os.path.join(base_dir, "chroma_db"))
    chroma_ready = (
        os.path.exists(chroma_dir) and len(os.listdir(chroma_dir)) > 0 if os.path.exists(chroma_dir) else False
    )

    groq_ready = is_groq_configured()
    anthropic_ready = is_anthropic_configured()
    active_provider = resolve_llm_provider() if (groq_ready or anthropic_ready) else "unconfigured"
    raw_base_url = (os.getenv("ANTHROPIC_BASE_URL") or "").strip()
    endpoint_type = (
        "custom_proxy"
        if (active_provider == "anthropic" and raw_base_url and "api.anthropic.com" not in raw_base_url.lower())
        else ("direct_anthropic" if active_provider == "anthropic" else active_provider)
    )

    data_dir = resolve_data_path()
    pdf_count = len([f for f in os.listdir(data_dir) if f.endswith(".pdf")]) if os.path.exists(data_dir) else 0

    return {
        "status": "healthy",
        "service": "MeetDoc Cura AI Backend",
        "version": "1.0.0",
        "vector_database": {
            "path": chroma_dir,
            "ready": chroma_ready,
            "retrieval_mode": "chromadb" if chroma_ready else ("pdf_fallback" if pdf_count > 0 else "unavailable"),
        },
        "knowledge_base": {
            "pdf_count": pdf_count,
            "path": data_dir,
        },
        "groq_configured": groq_ready,
        "anthropic_configured": anthropic_ready,
        "llm_provider": active_provider,
        "llm_endpoint_type": endpoint_type,
        "ai_ready": groq_ready or anthropic_ready,
        "active_sessions": len(sessions),
    }


@app.get("/specialties")
@app.get("/api/specialties")
def list_specialties():
    """Lists supported clinical specialties for doctor referral in MeetDoc."""
    return {
        "specialties": list(SPECIALTIES.values()),
    }


@app.get("/webrtc/ice-servers")
@app.get("/api/webrtc/ice-servers")
def get_webrtc_ice_servers(http_request: Request):
    """Returns WebRTC STUN/TURN ICE configuration for cross-network video consultations."""
    enforce_rate_limit(http_request)
    return get_ice_configuration()


@app.post("/reset-session")
@app.post("/api/reset-session")
def reset_session(request: Dict[str, str]):
    """Allows client to explicitly terminate or reset an existing session."""
    session_id = request.get("session_id")
    if session_id and session_id in sessions:
        del sessions[session_id]
        return {"session_id": session_id, "status": "RESET"}
    return {"status": "NOT_FOUND"}


@app.post("/ask", response_model=ChatResponse)
@app.post("/api/ask", response_model=ChatResponse)
def ask_medical_question(request: ChatRequest, http_request: Request):
    """
    Primary endpoint for patient medical queries.
    Passes questions through Cura AI clinical RAG pipeline and returns standardized triage output.
    """
    enforce_rate_limit(http_request)
    clean_message = request.message.strip()
    if not clean_message:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User message cannot be empty.",
        )

    session_id = request.session_id or str(uuid.uuid4())
    is_first = request.is_first_message

    # 1. Initialize session if not present
    if session_id not in sessions:
        sessions[session_id] = MedicalSession(original_question=clean_message)
        is_first = True

    session = sessions[session_id]

    # 2. Reset if previously completed
    if session.completed:
        session.reset(clean_message)
        is_first = True
    elif session.pending_followup_question is not None:
        is_first = False

    # Check emergency keywords in user input immediately
    emergency_in_query = check_emergency_text(clean_message)

    # 3. Check medication / prescription requests upfront for safety
    if is_first and is_medication_request(clean_message):
        session.completed = True
        return ChatResponse(
            session_id=session_id,
            status="REJECT",
            reply=(
                "I cannot prescribe or recommend specific medications, pharmaceutical drugs, or dosages. "
                "As an informational clinical AI assistant, I can discuss general condition symptoms and "
                "evidence-based care, but all prescriptions must be provided by a licensed physician. "
                "Please book a consultation with a MeetDoc doctor for prescription management."
            ),
            followup_count=0,
            recommended_specialty=SPECIALTIES["GENERAL_MEDICINE"],
            confidence="REJECT",
            is_emergency=emergency_in_query,
        )

    # 4. Process through Cura AI clinical RAG pipeline
    try:
        raw_result = process_session_message(
            session=session,
            user_message=clean_message,
            is_first_message=is_first,
        )
    except ValueError as ve:
        # Configuration error (e.g., missing API key)
        return ChatResponse(
            session_id=session_id,
            status="ERROR",
            reply=f"AI service configuration notice: {str(ve)}",
            recommended_specialty=SPECIALTIES["GENERAL_MEDICINE"],
            is_emergency=emergency_in_query,
        )
    except Exception as exc:
        print(f"Error in Cura AI pipeline: {repr(exc)}")
        return ChatResponse(
            session_id=session_id,
            status="ERROR",
            reply=(
                "Our clinical assistant encountered an unexpected error processing your query. "
                "Please try rephrasing your symptoms or connect directly with a doctor in the MeetDoc directory."
            ),
            recommended_specialty=SPECIALTIES["GENERAL_MEDICINE"],
            is_emergency=emergency_in_query,
        )

    # 5. Format standardized response (keep follow-up, disease, and specialist strictly synchronized)
    result_status = raw_result.get("status", "UNKNOWN")
    confidence = raw_result.get("confidence")
    best_disease = raw_result.get("best_disease")
    present_symptoms = raw_result.get("present_symptoms", session.present_symptoms)
    ruled_out_symptoms = raw_result.get("ruled_out_symptoms", session.ruled_out_symptoms)
    is_emergency = emergency_in_query or is_emergency_disease(best_disease)

    # Guard against upstream LLM refusal leaks ("I'm Kiro...", "cannot diagnose", etc.)
    candidate_reply_text = (
        raw_result.get("final_answer") or raw_result.get("followup_question") or raw_result.get("reason") or ""
    )
    if raw_result.get("llm_refused") or is_llm_refusal(candidate_reply_text):
        session.completed = True
        return ChatResponse(
            session_id=session_id,
            status="FALLBACK",
            reply=LLM_REFUSAL_FALLBACK_MESSAGE,
            followup_question=None,
            followup_count=raw_result.get("followup_count", session.followup_count),
            max_followups=raw_result.get("max_followups", 4),
            disease=None,
            recommended_specialty=SPECIALTIES["GENERAL_MEDICINE"],
            recommended_specialist="General Physician",
            confidence=None,
            citation=None,
            is_emergency=is_emergency,
            candidate_diseases=None,
            specialist_reason="A General Physician or Internal Medicine specialist can safely evaluate your symptoms.",
            knowledge_source=None,
            present_symptoms=present_symptoms,
            ruled_out_symptoms=ruled_out_symptoms,
        )

    is_low_conf_followup = result_status == "FOLLOWUP_REQUIRED" and (confidence or "LOW") == "LOW" and not is_emergency

    if is_low_conf_followup:
        # Never prematurely lock in a disease or specialist card during low-confidence follow-ups
        best_disease = None
        recommended_specialist = None
        recommended_specialty = SPECIALTIES["GENERAL_MEDICINE"]
        specialist_reason = None
    elif "recommended_specialist" in raw_result:
        recommended_specialist = raw_result.get("recommended_specialist")
        recommended_specialty = raw_result.get("recommended_specialty") or SPECIALTIES["GENERAL_MEDICINE"]
        specialist_reason = raw_result.get("specialist_reason")
    else:
        positive_summary = ", ".join(present_symptoms) or clean_message
        routing = recommend_doctor_specialist(
            user_query=positive_summary,
            condition_name=best_disease,
            clinical_summary=raw_result.get("final_answer"),
            use_llm_fallback=(result_status != "REJECT"),
        )
        recommended_specialty = routing["recommended_specialty"]
        recommended_specialist = routing["recommended_specialist"]
        specialist_reason = routing.get("specialist_reason")

    # Extract citation if present (verified NIH MedlinePlus URL, PDF source, or answer tail)
    citation = raw_result.get("citation")
    if not citation and "final_answer" in raw_result and raw_result["final_answer"]:
        answer_text = raw_result["final_answer"]
        if "Source" in answer_text:
            idx = answer_text.rfind("Source")
            citation = answer_text[idx + len("Source") :].strip(" :\n\r\t")

    # Determine user-facing reply text based on pipeline status
    if is_emergency:
        session.completed = True
        if result_status == "FOLLOWUP_REQUIRED":
            result_status = "FINAL"
        reply = (
            "CRITICAL EMERGENCY WARNING: The reported symptoms may indicate an acute or life-threatening medical emergency. "
            "Please call emergency services (999) or proceed immediately to the nearest hospital emergency department. Do not wait for an online consultation."
        )
    elif result_status in {"FINAL", "FALLBACK"}:
        reply = raw_result.get("final_answer") or LLM_REFUSAL_FALLBACK_MESSAGE
    elif result_status == "FOLLOWUP_REQUIRED":
        reply = raw_result.get(
            "followup_question",
            "Could you provide a few more details about your symptoms to help narrow down the possibilities?",
        )
    elif result_status == "REJECT":
        reply = (
            "This clinical assistant is designed specifically for human medical conditions, symptoms, and disease information. "
            "Your question appears outside this scope. If you are experiencing physical or mental discomfort, please feel free to describe your symptoms."
        )
    elif result_status == "UNKNOWN":
        reply = (
            "Unusual or complex symptom combination — please consult an Internal Medicine specialist or "
            "General Physician on MeetDoc for personalized evaluation (or seek Emergency Care if severe)."
        )
    else:
        reply = raw_result.get("final_answer") or raw_result.get("reason") or "Triage complete."

    candidates = None
    if not is_low_conf_followup and "candidate_diseases" in raw_result and raw_result["candidate_diseases"]:
        candidates = [
            {"disease": d.get("disease", ""), "ranking_score": d.get("ranking_score")}
            for d in raw_result["candidate_diseases"]
        ]

    return ChatResponse(
        session_id=session_id,
        status=result_status,
        reply=reply,
        followup_question=raw_result.get("followup_question"),
        followup_count=raw_result.get("followup_count", session.followup_count),
        max_followups=raw_result.get("max_followups", 4),
        disease=best_disease,
        recommended_specialty=recommended_specialty,
        recommended_specialist=recommended_specialist,
        confidence=confidence,
        citation=citation,
        is_emergency=is_emergency,
        candidate_diseases=candidates,
        specialist_reason=specialist_reason,
        knowledge_source=raw_result.get("knowledge_source"),
        present_symptoms=present_symptoms,
        ruled_out_symptoms=ruled_out_symptoms,
    )


@app.post("/draft-soap", response_model=DraftSoapResponse)
@app.post("/api/draft-soap", response_model=DraftSoapResponse)
def draft_soap_notes(request: DraftSoapRequest, http_request: Request):
    """Generate structured SOAP clinical notes & bilingual patient advice from consultation context."""
    enforce_rate_limit(http_request)

    transcript_lines = [
        f"[{t.time or '--'}] {(t.senderName or t.senderRole).strip()}: {t.text.strip()}"
        for t in request.chat_transcript[-25:]
        if t.text.strip()
    ]
    transcript_block = "\n".join(transcript_lines) or "No live chat messages recorded yet."
    records_block = ", ".join(request.shared_records[:10]) or "None"

    system_prompt = (
        "You are a clinical documentation copilot assisting a licensed BMDC physician on MeetDoc. "
        "Synthesize concise, accurate SOAP notes solely from the provided consultation details. "
        "Do not invent test values or vitals not present in the input. Respond with valid JSON only."
    )
    user_prompt = f"""
Patient: {request.patient_name}
Chief Complaint: {request.chief_complaint or "Not specified"}
Shared Lab Documents: {records_block}
Existing Draft Notes: {request.current_notes or "None"}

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
    try:
        parsed = ask_ai_json(user_prompt, system=system_prompt, max_tokens=900, tier="smart")
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(ve))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to generate SOAP draft right now: {exc}",
        )

    return DraftSoapResponse(
        status="OK",
        soap_notes=str(parsed.get("soap_notes") or request.current_notes or ""),
        suggested_diagnosis=str(parsed.get("suggested_diagnosis") or ""),
        patient_advice=str(parsed.get("patient_advice") or ""),
        patient_advice_bn=str(parsed.get("patient_advice_bn") or ""),
        provider=resolve_llm_provider(),
    )


@app.post("/interpret-record", response_model=InterpretRecordResponse)
@app.post("/api/interpret-record", response_model=InterpretRecordResponse)
def interpret_medical_record(request: InterpretRecordRequest, http_request: Request):
    """Analyze a patient's uploaded PDF/image lab report or clinical record in English and Bangla."""
    enforce_rate_limit(http_request)

    if not request.file_base64 and not request.text_excerpt:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide either file_base64 or text_excerpt to analyze this record.",
        )

    system_prompt = (
        "You are a bilingual (English + Bengali) clinical report explainer on MeetDoc. "
        "Translate lab findings into clear, reassuring, accurate summaries for patients without prescribing medications "
        "or giving a definitive diagnosis. Always respond with valid JSON only."
    )
    user_prompt = f"""
Document Title: {request.title}
Document Type: {request.record_type}
File Name: {request.file_name or "Document"}
Additional Context / Text Excerpt: {request.text_excerpt or "Inspect attached medical document carefully."}

Return ONLY a JSON object with exact keys:
{{
  "summary": "Clear 2-3 sentence summary of key observations in English",
  "summary_bn": "Clear 2-3 sentence summary in natural Bengali (বাংলা)",
  "findings": ["Bullet point 1 in English", "Bullet point 2 in English"],
  "findings_bn": ["Bullet point 1 in Bengali", "Bullet point 2 in Bengali"],
  "disclaimer": "Informational AI explanation only. Please review these findings with your MeetDoc physician."
}}
"""
    try:
        parsed = analyze_medical_document(
            user_prompt,
            file_base64=request.file_base64,
            mime_type=request.mime_type,
            system=system_prompt,
            max_tokens=1000,
        )
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(ve))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to analyze medical document right now: {exc}",
        )

    findings = [str(x) for x in (parsed.get("findings") or []) if str(x).strip()]
    findings_bn = [str(x) for x in (parsed.get("findings_bn") or []) if str(x).strip()]
    return InterpretRecordResponse(
        status="OK",
        summary=str(parsed.get("summary") or "Document reviewed."),
        summary_bn=str(parsed.get("summary_bn") or parsed.get("summary") or "নথি পর্যালোচনা করা হয়েছে।"),
        findings=findings,
        findings_bn=findings_bn or findings,
        disclaimer=str(
            parsed.get("disclaimer") or "Informational AI summary only. Discuss all results with a licensed physician."
        ),
        provider=resolve_llm_provider(),
    )


if __name__ == "__main__":
    import uvicorn

    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host=host, port=port, reload=True)
