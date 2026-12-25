import os
import sys
import time
import uuid
from collections import defaultdict, deque
from typing import Deque, Dict

# Ensure sibling backend modules (disease_specialties, llm, query, retrieval, session)
# resolve even when a serverless host imports backend.main from the repository root.
_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from disease_specialties import (
    SPECIALTIES,
    is_emergency_disease,
)
from llm.clinical_copilot import (
    generate_soap_draft,
    interpret_medical_document,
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
from llm.voice_command_router import resolve_voice_command, transcribe_voice_audio
from query import is_medication_request, process_session_message
from retrieval.chroma_search import resolve_data_path
from schemas import (
    BlockIpRequest,
    CandidateDisease,
    ChatRequest,
    ChatResponse,
    ChatTurn,
    DraftSoapRequest,
    DraftSoapResponse,
    HeartbeatRequest,
    InterpretRecordRequest,
    InterpretRecordResponse,
    SimulateThreatRequest,
    TranscribeAudioRequest,
    TranscribeAudioResponse,
    UnblockIpRequest,
    VoiceCommandParams,
    VoiceCommandRequest,
    VoiceCommandResponse,
)
from security_monitor import SecurityMonitor, normalize_ip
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
    "https://meetdoc.websy.bd",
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
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=[
        "Content-Type",
        "Authorization",
        "X-Client-Platform",
        "X-MeetDoc-Role",
        "X-MeetDoc-User",
    ],
)

security_monitor = SecurityMonitor(store_path=os.path.join(_BACKEND_DIR, ".security_blocked_ips.json"))

_SECURITY_BYPASS_PREFIXES = (
    "/health",
    "/api/health",
    "/security/",
    "/api/security/",
)


def extract_client_ip(http_request: Request) -> str:
    raw = http_request.headers.get("x-forwarded-for", "").split(",")[0].strip() or (
        http_request.client.host if http_request.client else "unknown"
    )
    return normalize_ip(raw)


def _require_admin_security_caller(http_request: Request) -> str:
    role = (http_request.headers.get("x-meetdoc-role") or "").strip().lower()
    if role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges are required for security monitor actions.",
        )
    return (http_request.headers.get("x-meetdoc-user") or "Admin").strip()[:80] or "Admin"


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    path = request.url.path
    client_ip = extract_client_ip(request)
    platform_hdr = request.headers.get("x-client-platform")
    user_agent = request.headers.get("user-agent", "")
    user_role = request.headers.get("x-meetdoc-role")
    user_label = request.headers.get("x-meetdoc-user")

    if request.method != "OPTIONS" and not path.startswith(_SECURITY_BYPASS_PREFIXES):
        block = security_monitor.get_active_block(client_ip)
        if block is not None:
            security_monitor.record_blocked_attempt(
                client_ip,
                request.method,
                path,
                platform=(platform_hdr or "web").lower(),
            )
            blocked_resp = JSONResponse(
                status_code=status.HTTP_403_FORBIDDEN,
                content={
                    "detail": f"Access blocked by MeetDoc Security Admin: {block.reason}",
                    "blocked": True,
                    "ip": block.ip,
                    "reason": block.reason,
                    "expires_at": block.expires_at,
                },
            )
            blocked_resp.headers["X-Content-Type-Options"] = "nosniff"
            blocked_resp.headers["X-Frame-Options"] = "DENY"
            blocked_resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
            blocked_resp.headers["Cache-Control"] = "no-store"
            return blocked_resp

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Cache-Control"] = "no-store"

    # Record live IP telemetry (skip admin overview polling so admin doesn't trigger burst alerts on themselves)
    if request.method != "OPTIONS" and not path.endswith("/security/overview"):
        security_monitor.record_request(
            raw_ip=client_ip,
            method=request.method,
            path=path,
            status_code=response.status_code,
            header_platform=platform_hdr,
            user_agent=user_agent,
            user_label=user_label,
            user_role=user_role,
        )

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


# Schema exports remain re-exported above for backward compatibility with callers & tests.
__all__ = [
    "CandidateDisease",
    "ChatRequest",
    "ChatResponse",
    "ChatTurn",
    "DraftSoapRequest",
    "DraftSoapResponse",
    "InterpretRecordRequest",
    "InterpretRecordResponse",
    "TranscribeAudioRequest",
    "TranscribeAudioResponse",
    "VoiceCommandParams",
    "VoiceCommandRequest",
    "VoiceCommandResponse",
]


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
        "whisper_ready": groq_ready,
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
    try:
        result = generate_soap_draft(
            patient_name=request.patient_name,
            chief_complaint=request.chief_complaint,
            chat_transcript=request.chat_transcript,
            current_notes=request.current_notes,
            shared_records=request.shared_records,
            llm_json_fn=ask_ai_json,
            provider_fn=resolve_llm_provider,
        )
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(ve))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to generate SOAP draft right now: {exc}",
        )
    return DraftSoapResponse(**result)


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

    try:
        result = interpret_medical_document(
            title=request.title,
            record_type=request.record_type,
            file_name=request.file_name,
            file_base64=request.file_base64,
            mime_type=request.mime_type,
            text_excerpt=request.text_excerpt,
            doc_analyze_fn=analyze_medical_document,
            provider_fn=resolve_llm_provider,
        )
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(ve))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to analyze medical document right now: {exc}",
        )
    return InterpretRecordResponse(**result)


@app.post("/transcribe", response_model=TranscribeAudioResponse)
@app.post("/api/transcribe", response_model=TranscribeAudioResponse)
def transcribe_audio_endpoint(request: TranscribeAudioRequest, http_request: Request):
    """Wispr-Flow-style Groq Whisper speech-to-text endpoint for English, Bangla, and Banglish."""
    enforce_rate_limit(http_request)
    try:
        result = transcribe_voice_audio(
            audio_base64=request.audio_base64,
            mime_type=request.mime_type,
            language=request.language,
            mode=request.mode,
        )
    except ValueError as ve:
        msg = str(ve)
        status_code = (
            status.HTTP_503_SERVICE_UNAVAILABLE if "not configured" in msg.lower() else status.HTTP_400_BAD_REQUEST
        )
        raise HTTPException(status_code=status_code, detail=msg)
    except Exception as exc:
        err_text = str(exc)
        if "429" in err_text or "rate limit" in err_text.lower():
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Whisper free-tier rate limit reached. Falling back to device speech recognition.",
            )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to transcribe voice audio right now: {exc}",
        )
    return TranscribeAudioResponse(**result)


@app.post("/voice-command", response_model=VoiceCommandResponse)
@app.post("/api/voice-command", response_model=VoiceCommandResponse)
def parse_voice_command_endpoint(request: VoiceCommandRequest, http_request: Request):
    """Role-aware bilingual AI fallback router converting natural-language voice transcripts into safe app actions."""
    enforce_rate_limit(http_request)
    clean_transcript = request.transcript.strip()
    if not clean_transcript:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Voice transcript cannot be empty.",
        )

    llm_fn = ask_ai_json if (is_anthropic_configured() or is_groq_configured()) else None
    result = resolve_voice_command(
        transcript=clean_transcript,
        role=request.role,
        language=request.language,
        current_route=request.current_route,
        llm_json_fn=llm_fn,
    )
    return VoiceCommandResponse(
        action=result["action"],
        target=result.get("target"),
        params=VoiceCommandParams(**(result.get("params") or {})),
        confidence=result.get("confidence", "medium"),
        reply_en=result["reply_en"],
        reply_bn=result["reply_bn"],
        requires_confirmation=bool(result.get("requires_confirmation", False)),
        source=result.get("source", "ai"),
    )


@app.post("/security/heartbeat")
@app.post("/api/security/heartbeat")
def record_client_heartbeat(request: HeartbeatRequest, http_request: Request):
    """Registers an active Web or Mobile client session in the Admin Live IP Monitor."""
    client_ip = extract_client_ip(http_request)
    block = security_monitor.get_active_block(client_ip)
    if block is not None:
        security_monitor.record_blocked_attempt(
            client_ip,
            "POST",
            request.route or "/heartbeat",
            platform=request.platform,
        )
        return JSONResponse(
            status_code=status.HTTP_403_FORBIDDEN,
            content={
                "detail": f"Access blocked by MeetDoc Security Admin: {block.reason}",
                "blocked": True,
                "ip": block.ip,
                "reason": block.reason,
                "expires_at": block.expires_at,
            },
        )

    security_monitor.record_request(
        raw_ip=client_ip,
        method="HEARTBEAT",
        path=request.route or "/",
        status_code=200,
        header_platform=request.platform,
        user_agent=http_request.headers.get("user-agent", ""),
        user_label=request.user_label,
        user_role=request.role,
    )
    return {"status": "ok", "ip": client_ip, "blocked": False}


@app.get("/security/overview")
@app.get("/api/security/overview")
def get_security_overview(http_request: Request):
    """Top-down Admin Live IP & Threat Monitor payload (summary, active alerts, IP table, blocked list)."""
    _require_admin_security_caller(http_request)
    caller_ip = extract_client_ip(http_request)
    return security_monitor.get_overview(caller_ip=caller_ip)


@app.post("/security/block")
@app.post("/api/security/block")
def block_client_ip(request: BlockIpRequest, http_request: Request):
    """Immediately block an IP address (timed or permanent) with self-block protection."""
    admin_name = _require_admin_security_caller(http_request)
    caller_ip = extract_client_ip(http_request)
    try:
        entry = security_monitor.block_ip(
            raw_ip=request.ip,
            reason=request.reason,
            duration_minutes=request.duration_minutes,
            blocked_by=admin_name,
            caller_ip=caller_ip,
            force=request.force,
        )
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(ve))
    return {"status": "blocked", "entry": entry.to_dict()}


@app.post("/security/unblock")
@app.post("/api/security/unblock")
def unblock_client_ip(request: UnblockIpRequest, http_request: Request):
    """Immediately remove an IP address from the active blocklist."""
    _require_admin_security_caller(http_request)
    removed = security_monitor.unblock_ip(request.ip)
    return {"status": "unblocked" if removed else "not_found", "ip": normalize_ip(request.ip)}


@app.post("/security/simulate-threat")
@app.post("/api/security/simulate-threat")
def simulate_security_threat(request: SimulateThreatRequest, http_request: Request):
    """Admin demo helper: injects a realistic high-risk test IP to demonstrate live detection & blocking."""
    _require_admin_security_caller(http_request)
    record = security_monitor.simulate_suspicious_activity(ip=request.ip, platform=request.platform)
    return {"status": "simulated", "record": record}


if __name__ == "__main__":
    import uvicorn

    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host=host, port=port, reload=True)
