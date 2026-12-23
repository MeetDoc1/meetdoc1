import os
import uuid
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from disease_specialties import (
    SPECIALTIES,
    get_specialist_for_disease,
    get_specialty_for_disease,
    is_emergency_disease,
)
from query import is_medication_request, process_session_message
from session.session_manager import MedicalSession

load_dotenv()

app = FastAPI(
    title="MeetDoc Cura AI Clinical Assistant API",
    description="Python FastAPI backend integrating Cura AI RAG system with MeetDoc Web and Mobile apps",
    version="1.0.0",
)

# CORS configuration for Web (Vite dev / prod) and Mobile clients
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory session store: maps session_id -> MedicalSession
sessions: Dict[str, MedicalSession] = {}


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
    status: str  # FINAL | FOLLOWUP_REQUIRED | REJECT | UNKNOWN | ERROR
    reply: str
    followup_question: Optional[str] = None
    followup_count: int = 0
    max_followups: int = 5
    disease: Optional[str] = None
    recommended_specialty: str
    recommended_specialist: Optional[str] = None
    confidence: Optional[str] = None
    citation: Optional[str] = None
    is_emergency: bool = False
    candidate_diseases: Optional[List[Dict[str, Any]]] = None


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

    groq_key = os.getenv("GROQ_API_KEY")
    groq_ready = bool(groq_key and groq_key.strip() and groq_key != "your_groq_api_key_here")

    data_dir = os.getenv("DATA_PATH", os.path.join(base_dir, "data", "Medical data"))
    pdf_count = len([f for f in os.listdir(data_dir) if f.endswith(".pdf")]) if os.path.exists(data_dir) else 0

    return {
        "status": "healthy",
        "service": "MeetDoc Cura AI Backend",
        "version": "1.0.0",
        "vector_database": {
            "path": chroma_dir,
            "ready": chroma_ready,
        },
        "knowledge_base": {
            "pdf_count": pdf_count,
            "path": data_dir,
        },
        "groq_configured": groq_ready,
        "active_sessions": len(sessions),
    }


@app.get("/specialties")
@app.get("/api/specialties")
def list_specialties():
    """Lists supported clinical specialties for doctor referral in MeetDoc."""
    return {
        "specialties": list(SPECIALTIES.values()),
    }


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
def ask_medical_question(request: ChatRequest):
    """
    Primary endpoint for patient medical queries.
    Passes questions through Cura AI clinical RAG pipeline and returns standardized triage output.
    """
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
            recommended_specialty=SPECIALTIES["FAMILY_MEDICINE"],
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
            recommended_specialty=SPECIALTIES["FAMILY_MEDICINE"],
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
            recommended_specialty=SPECIALTIES["FAMILY_MEDICINE"],
            is_emergency=emergency_in_query,
        )

    # 5. Format standardized response
    result_status = raw_result.get("status", "UNKNOWN")
    best_disease = raw_result.get("best_disease")
    recommended_specialty = get_specialty_for_disease(best_disease)
    recommended_specialist = get_specialist_for_disease(best_disease)
    is_emergency = emergency_in_query or is_emergency_disease(best_disease)

    # Extract citation if present
    citation = None
    if "final_answer" in raw_result:
        answer_text = raw_result["final_answer"]
        if "Source" in answer_text:
            idx = answer_text.rfind("Source")
            citation = answer_text[idx + len("Source") :].strip(" :\n\r\t")

    # Determine user-facing reply text based on pipeline status
    if is_emergency:
        reply = (
            "CRITICAL EMERGENCY WARNING: The reported symptoms may indicate an acute or life-threatening medical emergency. "
            "Please call emergency services (999) or proceed immediately to the nearest hospital emergency department. Do not wait for an online consultation."
        )
    elif result_status == "FINAL":
        reply = raw_result.get("final_answer", "")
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
            "I could not find enough verified information in our medical knowledge base to adequately evaluate this query. "
            "Because your health is important, please schedule a consultation with a qualified healthcare professional on MeetDoc."
        )
    else:
        reply = raw_result.get("final_answer") or raw_result.get("reason") or "Triage complete."

    candidates = None
    if "candidate_diseases" in raw_result and raw_result["candidate_diseases"]:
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
        max_followups=raw_result.get("max_followups", 5),
        disease=best_disease,
        recommended_specialty=recommended_specialty,
        recommended_specialist=recommended_specialist,
        confidence=raw_result.get("confidence"),
        citation=citation,
        is_emergency=is_emergency,
        candidate_diseases=candidates,
    )


if __name__ == "__main__":
    import uvicorn

    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host=host, port=port, reload=True)
