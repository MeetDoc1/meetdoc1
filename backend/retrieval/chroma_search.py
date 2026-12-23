import gzip
import importlib.util
import json
import os
import re
from typing import Any, Dict, List

from pypdf import PdfReader

# Determine Chroma & Medical PDF data locations
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_CHROMA = os.path.join(BASE_DIR, "chroma_db")
if not os.path.exists(DEFAULT_CHROMA):
    parent_chroma = os.path.abspath(os.path.join(BASE_DIR, "..", "chroma_db"))
    if os.path.exists(parent_chroma):
        DEFAULT_CHROMA = parent_chroma

CHROMA_PATH = os.getenv("CHROMA_PATH", DEFAULT_CHROMA)

DEFAULT_DATA_PATH = os.path.join(BASE_DIR, "data", "Medical data")
if not os.path.exists(DEFAULT_DATA_PATH):
    parent_data = os.path.abspath(os.path.join(BASE_DIR, "..", "data", "Medical data"))
    if os.path.exists(parent_data):
        DEFAULT_DATA_PATH = parent_data

PREBUILT_INDEX_PATH = os.path.join(BASE_DIR, "data", "medical_chunks_index.json.gz")
_PDF_CHUNK_CACHE: Dict[str, List[Dict[str, Any]]] = {}


def resolve_data_path() -> str:
    env_path = (os.getenv("DATA_PATH") or "").strip()
    if env_path:
        if os.path.exists(env_path):
            return env_path
        if env_path in {"./data/Medical data", "data/Medical data"} and os.path.exists(
            DEFAULT_DATA_PATH
        ):
            return DEFAULT_DATA_PATH
        return env_path
    return DEFAULT_DATA_PATH

_STOPWORDS = {
    "about",
    "after",
    "also",
    "been",
    "could",
    "does",
    "feel",
    "feeling",
    "from",
    "have",
    "here",
    "into",
    "just",
    "like",
    "more",
    "most",
    "much",
    "only",
    "question",
    "should",
    "some",
    "such",
    "symptoms",
    "tell",
    "than",
    "that",
    "their",
    "them",
    "then",
    "there",
    "these",
    "they",
    "this",
    "very",
    "what",
    "when",
    "where",
    "which",
    "with",
    "would",
    "your",
    "followup",
    "additional",
    "information",
}


def is_chromadb_available() -> bool:
    chroma_dir = os.getenv("CHROMA_PATH", CHROMA_PATH)
    has_store = os.path.exists(chroma_dir) and bool(os.listdir(chroma_dir))
    has_pkgs = bool(
        importlib.util.find_spec("langchain_chroma")
        and importlib.util.find_spec("langchain_community")
    )
    return has_store and has_pkgs


# Embedding model must be the SAME one used during ingestion
def get_embedding_model():
    from langchain_community.embeddings import HuggingFaceEmbeddings

    return HuggingFaceEmbeddings(
        model_name="sentence-transformers/all-MiniLM-L6-v2"
    )


def load_vector_database():
    from langchain_chroma import Chroma

    embeddings = get_embedding_model()
    chroma_dir = os.getenv("CHROMA_PATH", CHROMA_PATH)

    db = Chroma(
        persist_directory=chroma_dir,
        embedding_function=embeddings,
    )

    return db


def _split_pdf_text(text: str, max_chars: int = 900) -> List[str]:
    clean = re.sub(r"\s+", " ", text).strip()
    if not clean:
        return []
    if len(clean) <= max_chars:
        return [clean]
    chunks: List[str] = []
    step = max_chars - 120
    for idx in range(0, len(clean), step):
        piece = clean[idx : idx + max_chars].strip()
        if piece:
            chunks.append(piece)
    return chunks


def _load_pdf_chunks(data_dir: str) -> List[Dict[str, Any]]:
    if data_dir in _PDF_CHUNK_CACHE:
        return _PDF_CHUNK_CACHE[data_dir]

    if os.path.abspath(data_dir) == os.path.abspath(DEFAULT_DATA_PATH) and os.path.exists(
        PREBUILT_INDEX_PATH
    ):
        try:
            with gzip.open(PREBUILT_INDEX_PATH, "rt", encoding="utf-8") as fh:
                raw_items = json.load(fh)
            chunks = [
                {
                    "content": item["content"],
                    "metadata": {
                        "source": os.path.join(data_dir, item["file"]),
                        "disease": item["disease"],
                    },
                    "lower_content": item["content"].lower(),
                    "lower_disease": item["disease"].lower(),
                }
                for item in raw_items
            ]
            _PDF_CHUNK_CACHE[data_dir] = chunks
            return chunks
        except Exception:
            pass

    if not os.path.exists(data_dir):
        return []

    chunks: List[Dict[str, Any]] = []
    for fname in sorted(os.listdir(data_dir)):
        if not fname.lower().endswith(".pdf"):
            continue
        pdf_path = os.path.join(data_dir, fname)
        disease_name = os.path.splitext(fname)[0]
        try:
            reader = PdfReader(pdf_path)
            full_text = "\n".join(page.extract_text() or "" for page in reader.pages)
        except Exception:
            continue

        for piece in _split_pdf_text(full_text):
            chunks.append(
                {
                    "content": piece,
                    "metadata": {"source": pdf_path, "disease": disease_name},
                    "lower_content": piece.lower(),
                    "lower_disease": disease_name.lower(),
                }
            )

    _PDF_CHUNK_CACHE[data_dir] = chunks
    return chunks


def _search_pdf_fallback(query: str, top_k: int = 25) -> List[Dict[str, Any]]:
    data_dir = resolve_data_path()
    chunks = _load_pdf_chunks(data_dir)
    if not chunks:
        return []

    raw_tokens = re.findall(r"[a-z0-9]{3,}", query.lower())
    tokens = [t for t in dict.fromkeys(raw_tokens) if t not in _STOPWORDS]
    if not tokens:
        tokens = raw_tokens[:6]
    if not tokens:
        return []

    scored: List[Dict[str, Any]] = []
    token_count = len(tokens)

    for chunk in chunks:
        text = chunk["lower_content"]
        disease = chunk["lower_disease"]
        matched = 0
        freq_hits = 0

        for tok in tokens:
            in_body = text.count(tok)
            in_title = 3 if tok in disease else 0
            if in_body > 0 or in_title > 0:
                matched += 1
                freq_hits += min(in_body, 5) + in_title

        if matched == 0:
            continue

        coverage = matched / token_count
        density = min(freq_hits / max(token_count * 2, 1), 1.0)
        sim = 0.65 * coverage + 0.35 * density
        # Calibrate pseudo-distance to Chroma range (lower = closer) so confidence thresholds work cleanly
        distance = round(max(0.22, min(1.05, 1.05 - 0.80 * sim)), 4)

        scored.append(
            {
                "content": chunk["content"],
                "metadata": chunk["metadata"],
                "distance": distance,
            }
        )

    scored.sort(key=lambda item: item["distance"])
    return scored[:top_k]


def search_chroma(query, top_k=25):
    if is_chromadb_available():
        db = load_vector_database()
        results = db.similarity_search_with_score(query, k=top_k)

        formatted_results = []
        for document, distance in results:
            formatted_results.append(
                {
                    "content": document.page_content,
                    "metadata": document.metadata,
                    "distance": distance,
                }
            )
        return formatted_results

    return _search_pdf_fallback(query, top_k=top_k)
