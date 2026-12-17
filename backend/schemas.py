"""Pydantic request and response schemas for the MeetDoc Cura AI FastAPI service."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field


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


class TranscribeAudioRequest(BaseModel):
    audio_base64: str = Field(..., min_length=1, description="Base64-encoded audio clip (webm, m4a, wav, mp3, ogg)")
    mime_type: str = Field(default="audio/webm", max_length=100)
    language: Literal["en", "bn"] = Field(default="en")
    mode: Literal["command", "dictation"] = Field(default="command")


class TranscribeAudioResponse(BaseModel):
    status: str
    transcript: str
    provider: str
    model: str
    language: str
    mode: str


class VoiceCommandParams(BaseModel):
    specialty: Optional[str] = None
    query: Optional[str] = None
    prompt: Optional[str] = None
    language: Optional[Literal["en", "bn"]] = None
    theme: Optional[Literal["light", "dark"]] = None


class VoiceCommandRequest(BaseModel):
    transcript: str = Field(..., min_length=1, max_length=500, description="Spoken command transcript")
    role: Literal["public", "patient", "doctor", "admin"] = Field(default="patient")
    language: Literal["en", "bn"] = Field(default="en")
    current_route: Optional[str] = Field(default=None, max_length=200)


class VoiceCommandResponse(BaseModel):
    action: str
    target: Optional[str] = None
    params: VoiceCommandParams = Field(default_factory=VoiceCommandParams)
    confidence: str = "medium"
    reply_en: str
    reply_bn: str
    requires_confirmation: bool = False
    source: str = "ai"


class BlockIpRequest(BaseModel):
    ip: str = Field(..., min_length=3, max_length=64)
    reason: str = Field(default="Suspicious activity blocked by Admin", max_length=240)
    duration_minutes: Optional[int] = Field(
        default=60, description="Minutes until automatic unblock; null means permanent"
    )
    force: bool = Field(default=False)


class UnblockIpRequest(BaseModel):
    ip: str = Field(..., min_length=3, max_length=64)


class HeartbeatRequest(BaseModel):
    platform: Literal["web", "mobile", "api"] = Field(default="web")
    role: Literal["public", "patient", "doctor", "admin"] = Field(default="public")
    user_label: Optional[str] = Field(default=None, max_length=80)
    route: Optional[str] = Field(default=None, max_length=200)


class SimulateThreatRequest(BaseModel):
    ip: str = Field(default="185.220.101.42", min_length=3, max_length=64)
    platform: Literal["web", "mobile", "api"] = Field(default="web")
