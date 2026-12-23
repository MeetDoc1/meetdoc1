import inspect
import json
import os
import re
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from groq import Groq

try:
    from anthropic import Anthropic
    from anthropic import AuthenticationError as AnthropicAuthError
except ImportError:  # pragma: no cover - optional only when anthropic wheel is absent
    Anthropic = None  # type: ignore[assignment,misc]
    AnthropicAuthError = None  # type: ignore[assignment,misc]

_INVALID_CLAUDE_KEY_MSG = (
    "Anthropic/Proxy rejected the configured API key (401 Invalid API key). Check that "
    "ANTHROPIC_API_KEY is a redeemed key (not an unredeemed CDK) and set ANTHROPIC_BASE_URL "
    "in backend/.env and Hostnin environment variables if using a proxy."
)

_DEFAULT_TRIAGE_SYSTEM = (
    "You are CuraAI, the preliminary symptom-intake and specialist-routing assistant on the MeetDoc telehealth platform. "
    "Your role is ONLY to structure reported symptoms, compare them with retrieved educational clinical notes, and recommend "
    "which medical specialist a patient should consult—NEVER provide a definitive medical diagnosis, NEVER prescribe drugs, "
    "and NEVER role-play or identify as a software/coding assistant."
)

_REFUSAL_PATTERNS = (
    "i'm kiro",
    "i am kiro",
    "software development assistant",
    "coding assistant",
    "programming assistant",
    "outside what i should be doing",
    "cannot provide medical",
    "can't provide medical",
    "unable to provide medical",
    "cannot offer medical diagnosis",
    "i cannot diagnose",
    "outside my scope as a",
    "i'm an ai coding",
    "as a coding assistant",
)


class LLMRefusalError(RuntimeError):
    """Raised when an upstream LLM/proxy refuses a clinical triage prompt or leaks an unrelated assistant persona."""


def is_llm_refusal(text: Optional[str]) -> bool:
    """Detect upstream coding-assistant identity leaks or safety refusals."""
    if not text:
        return False
    lower = text.strip().lower()
    return any(pattern in lower for pattern in _REFUSAL_PATTERNS)

_ENV_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
load_dotenv(_ENV_PATH)

_client = None
_anthropic_client = None

DEFAULT_FAST_CLAUDE_MODEL = "claude-haiku-4-5-20251001"
DEFAULT_SMART_CLAUDE_MODEL = "claude-sonnet-4-6"

_PLACEHOLDER_KEYS = {
    "",
    "your_groq_api_key_here",
    "your_anthropic_api_key_here",
}


def _clean_env_key(name: str) -> Optional[str]:
    val = os.getenv(name)
    if not val:
        return None
    stripped = val.strip()
    if stripped in _PLACEHOLDER_KEYS:
        return None
    return stripped


def _get_anthropic_api_key() -> Optional[str]:
    return _clean_env_key("ANTHROPIC_API_KEY") or _clean_env_key("ANTHROPIC_AUTH_TOKEN")


def normalize_anthropic_base_url(raw_url: str) -> str:
    """Strip trailing slashes and /v1 because Anthropic SDK appends /v1/messages automatically."""
    cleaned = raw_url.strip().rstrip("/")
    return re.sub(r"/v1$", "", cleaned, flags=re.IGNORECASE)


def is_anthropic_configured() -> bool:
    return _get_anthropic_api_key() is not None


def is_groq_configured() -> bool:
    return _clean_env_key("GROQ_API_KEY") is not None


def resolve_llm_provider() -> str:
    """Resolve active LLM provider: 'anthropic' or 'groq'."""
    mode = (os.getenv("LLM_PROVIDER") or "auto").strip().lower()
    if mode == "anthropic":
        return "anthropic"
    if mode == "groq":
        return "groq"
    if is_anthropic_configured():
        return "anthropic"
    if is_groq_configured():
        return "groq"
    return "anthropic"


def get_client():
    """Return configured Groq client (kept for backwards compatibility & unit tests)."""
    global _client
    if _client is None:
        api_key = _clean_env_key("GROQ_API_KEY")
        if not api_key:
            raise ValueError("GROQ_API_KEY is not configured. Please set your GROQ_API_KEY in backend/.env")
        _client = Groq(api_key=api_key)
    return _client


def get_anthropic_client():
    """Return configured Anthropic Messages API client (supports optional ANTHROPIC_BASE_URL proxy)."""
    global _anthropic_client
    if _anthropic_client is None:
        api_key = _get_anthropic_api_key()
        if not api_key:
            raise ValueError("ANTHROPIC_API_KEY is not configured. Please set your ANTHROPIC_API_KEY in backend/.env")
        if Anthropic is None:
            raise ValueError(
                "The 'anthropic' Python package is not installed. Run: pip install -r backend/requirements.txt"
            )
        raw_base = (os.getenv("ANTHROPIC_BASE_URL") or "").strip()
        base_url = normalize_anthropic_base_url(raw_base) if raw_base else ""
        if base_url:
            _anthropic_client = Anthropic(api_key=api_key, base_url=base_url)
        else:
            _anthropic_client = Anthropic(api_key=api_key)
    return _anthropic_client


def _select_claude_model(tier: str = "fast") -> str:
    if tier == "smart":
        return os.getenv("ANTHROPIC_SMART_MODEL", DEFAULT_SMART_CLAUDE_MODEL).strip() or DEFAULT_SMART_CLAUDE_MODEL
    return os.getenv("ANTHROPIC_FAST_MODEL", DEFAULT_FAST_CLAUDE_MODEL).strip() or DEFAULT_FAST_CLAUDE_MODEL


def _extract_anthropic_text(response: Any) -> str:
    blocks = getattr(response, "content", None) or []
    parts: List[str] = []
    for block in blocks:
        text_val = getattr(block, "text", None)
        if text_val:
            parts.append(str(text_val))
        elif isinstance(block, dict) and block.get("text"):
            parts.append(str(block["text"]))
    return "".join(parts).strip()


def _supports_temperature(client: Any) -> bool:
    try:
        return "temperature" in inspect.signature(client.messages.create).parameters
    except Exception:
        return False


def _ask_anthropic(
    prompt: str,
    temperature: float = 0.2,
    max_tokens: int = 512,
    tier: str = "fast",
    system: Optional[str] = None,
) -> str:
    client = get_anthropic_client()
    model = _select_claude_model(tier)
    safe_temp = min(max(float(temperature), 0.0), 1.0)
    kwargs: Dict[str, Any] = {
        "model": model,
        "max_tokens": max(1, int(max_tokens)),
        "system": system or _DEFAULT_TRIAGE_SYSTEM,
        "messages": [{"role": "user", "content": prompt}],
    }
    if _supports_temperature(client):
        kwargs["temperature"] = safe_temp

    try:
        response = client.messages.create(**kwargs)
    except Exception as exc:
        if AnthropicAuthError is not None and isinstance(exc, AnthropicAuthError):
            raise ValueError(_INVALID_CLAUDE_KEY_MSG) from exc
        raise
    raw_text = _extract_anthropic_text(response)
    print("RAW CLAUDE OUTPUT:", repr(raw_text))
    if is_llm_refusal(raw_text):
        raise LLMRefusalError("Upstream Anthropic/proxy endpoint refused the triage request.")
    return raw_text


def _ask_groq(prompt: str, temperature: float = 0.2, max_tokens: int = 512, system: Optional[str] = None) -> str:
    client = get_client()
    model = os.getenv("GROQ_MODEL", "openai/gpt-oss-20b")

    messages: List[Dict[str, str]] = [
        {"role": "system", "content": system or _DEFAULT_TRIAGE_SYSTEM},
        {"role": "user", "content": prompt},
    ]

    call_params: Dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
    }

    if "gpt-oss" in model.lower() or "deepseek" in model.lower():
        call_params["max_completion_tokens"] = max_tokens
        call_params["reasoning_effort"] = "low"
        call_params["include_reasoning"] = False
    else:
        call_params["max_tokens"] = max_tokens

    response = client.chat.completions.create(**call_params)
    raw_text = (response.choices[0].message.content or "").strip()
    print("RAW GROQ OUTPUT:", repr(raw_text))
    if is_llm_refusal(raw_text):
        raise LLMRefusalError("Upstream Groq model refused the triage request.")
    return raw_text


def ask_llama(
    prompt: str,
    temperature: float = 0.2,
    max_tokens: int = 512,
    tier: str = "fast",
    system: Optional[str] = None,
) -> str:
    """Unified LLM entry point used across CuraAI & clinical helpers (Claude-first, Groq fallback on unconfigured or proxy refusal)."""
    provider = resolve_llm_provider()
    if provider == "anthropic":
        if is_anthropic_configured():
            try:
                return _ask_anthropic(prompt, temperature=temperature, max_tokens=max_tokens, tier=tier, system=system)
            except LLMRefusalError:
                if is_groq_configured():
                    return _ask_groq(prompt, temperature=temperature, max_tokens=max_tokens, system=system)
                raise
        if is_groq_configured():
            return _ask_groq(prompt, temperature=temperature, max_tokens=max_tokens, system=system)
        raise ValueError(
            "No LLM API key configured. Add ANTHROPIC_API_KEY (recommended) or GROQ_API_KEY in backend/.env."
        )

    return _ask_groq(prompt, temperature=temperature, max_tokens=max_tokens, system=system)


def _parse_json_object(raw_text: str) -> Dict[str, Any]:
    cleaned = raw_text.strip()
    fenced = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned, re.IGNORECASE)
    if fenced:
        cleaned = fenced.group(1).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        cleaned = cleaned[start : end + 1]
    return json.loads(cleaned)


def ask_ai_json(
    prompt: str,
    system: Optional[str] = None,
    max_tokens: int = 900,
    tier: str = "smart",
) -> Dict[str, Any]:
    """Request structured JSON output from the active LLM (defaults to smart Claude Sonnet)."""
    raw = ask_llama(prompt, temperature=0.15, max_tokens=max_tokens, tier=tier, system=system)
    return _parse_json_object(raw)


def analyze_medical_document(
    prompt: str,
    file_base64: Optional[str] = None,
    mime_type: Optional[str] = None,
    system: Optional[str] = None,
    max_tokens: int = 1000,
) -> Dict[str, Any]:
    """Analyze a PDF/image medical report via Claude Vision/Documents (or text fallback)."""
    if file_base64 and mime_type and is_anthropic_configured():
        clean_b64 = file_base64.split(",", 1)[1] if "," in file_base64 else file_base64
        content_blocks: List[Dict[str, Any]] = []
        lower_mime = mime_type.lower().strip()

        if lower_mime == "application/pdf":
            content_blocks.append(
                {
                    "type": "document",
                    "source": {
                        "type": "base64",
                        "media_type": "application/pdf",
                        "data": clean_b64,
                    },
                }
            )
        elif lower_mime in {"image/jpeg", "image/png", "image/webp", "image/gif"}:
            content_blocks.append(
                {
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": lower_mime,
                        "data": clean_b64,
                    },
                }
            )

        content_blocks.append({"type": "text", "text": prompt})

        client = get_anthropic_client()
        model = _select_claude_model("smart")
        kwargs: Dict[str, Any] = {
            "model": model,
            "max_tokens": max(1, int(max_tokens)),
            "messages": [{"role": "user", "content": content_blocks}],
        }
        if _supports_temperature(client):
            kwargs["temperature"] = 0.15
        if system:
            kwargs["system"] = system

        try:
            response = client.messages.create(**kwargs)
        except Exception as exc:
            if AnthropicAuthError is not None and isinstance(exc, AnthropicAuthError):
                raise ValueError(_INVALID_CLAUDE_KEY_MSG) from exc
            raise
        raw_text = _extract_anthropic_text(response)
        print("RAW CLAUDE VISION OUTPUT:", repr(raw_text))
        return _parse_json_object(raw_text)

    if file_base64 and not is_anthropic_configured():
        raise ValueError("ANTHROPIC_API_KEY is required for PDF/image Vision lab analysis. Add it in backend/.env.")

    return ask_ai_json(prompt, system=system, max_tokens=max_tokens, tier="smart")
