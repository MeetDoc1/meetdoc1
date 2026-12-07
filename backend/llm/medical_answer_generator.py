import os
from pypdf import PdfReader
from llm.groq_client import LLMRefusalError, ask_llama, is_llm_refusal


def get_pdf_source(pdf_path):
    if not pdf_path:
        return ""

    resolved_path = pdf_path
    if not os.path.exists(resolved_path):
        # Fallback to local data/Medical data directory
        filename = os.path.basename(pdf_path)
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        candidate = os.path.join(base_dir, "data", "Medical data", filename)
        if os.path.exists(candidate):
            resolved_path = candidate
        else:
            return ""

    try:
        reader = PdfReader(resolved_path)
        text = ""
        for page in reader.pages:
            text += page.extract_text() or ""

        marker = "Source"
        index = text.lower().rfind(marker.lower())
        if index == -1:
            return ""

        source = text[index + len(marker) :].strip()
        return source
    except Exception as e:
        print(f"Warning: Could not extract PDF source citation from {resolved_path}: {e}")
        return ""


def get_winning_citation(disease, retrieved_chunks):
    """Extract verified citation from MedlinePlus URL metadata or winning PDF file."""
    for chunk in retrieved_chunks or []:
        meta = chunk.get("metadata") or {}
        source = str(meta.get("source", ""))
        chunk_disease = str(meta.get("disease", ""))
        if disease and disease.lower() not in source.lower() and disease.lower() != chunk_disease.lower():
            continue
        url = str(meta.get("url", "")).strip()
        if url:
            return f"{source} ({url})" if source else url
        if source:
            pdf_cit = get_pdf_source(source)
            if pdf_cit:
                return pdf_cit
    return ""


def generate_medical_answer(user_question, disease, retrieved_chunks):

    # Keep chunks belonging to the winning disease/PDF or MedlinePlus topic
    disease_chunks = []

    for chunk in retrieved_chunks:
        meta = chunk.get("metadata") or {}
        source = str(meta.get("source", ""))
        chunk_disease = str(meta.get("disease", ""))

        if disease.lower() in source.lower() or disease.lower() == chunk_disease.lower():
            disease_chunks.append(chunk)

    # Get citation directly from winning PDF

    citation = ""

    if disease_chunks:
        pdf_path = disease_chunks[0]["metadata"].get("source", "")

        if pdf_path:
            citation = get_pdf_source(pdf_path)

    # Build context for Llama

    context = ""

    for index, chunk in enumerate(disease_chunks, start=1):
        context += f"\nEvidence {index}:\n{chunk.get('content', '')}\n"

    if not context.strip():
        return "I could not find enough reliable information in the medical knowledge base to answer your question."

    prompt = f"""
You are a preliminary symptom-intake and health-education coordinator for MeetDoc (not a medical diagnostician).
Clinical retrieval matched the educational topic below as a possible correlation:

Educational Reference Topic: {disease}

USER REPORTED SYMPTOMS:
{user_question}

CLINICAL EVIDENCE EXTRACTS:
{context}

CRITICAL INSTRUCTIONS:
1. Provide a concise, clear symptom overview in 2 to 4 sentences ONLY.
2. Explain briefly what this educational reference describes and how the reported symptoms relate to it.
3. Use simple, reassuring, patient-friendly language.
4. STRICT SAFETY RULES:
   - Do NOT provide treatment options or disease management plans.
   - Do NOT suggest, mention, or prescribe any medications, drugs, or dosages.
   - Do NOT provide lengthy lifestyle or dietary advice.
   - Do NOT claim or state that the user definitely has this condition (this is preliminary educational triage before seeing a doctor, never a diagnosis).
   - Do NOT include citations, document names, evidence numbers, or "Source:" lines in your response.
   - NEVER identify as a coding or software assistant.
5. If the evidence does not clearly relate to the question, state that in 1-2 simple sentences.

Return ONLY the 2–4 sentence overview text.
"""

    system_prompt = (
        "You are MeetDoc's clinical information summarizer. Your task is solely patient education "
        "and preliminary symptom explanation prior to a doctor visit, never medical diagnosis or prescription."
    )

    try:
        response = ask_llama(
            prompt,
            temperature=0.2,
            max_tokens=250,
            tier="smart",
            system=system_prompt,
        )
    except LLMRefusalError:
        return ""

    if not response or is_llm_refusal(response):
        return ""

    return response.strip()
