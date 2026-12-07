from llm.groq_client import LLMRefusalError, ask_llama, is_llm_refusal
from medical.medical_detector import is_medical_question


def classify_medical_question(question):
    if is_medical_question(question):
        return "MEDICAL"

    prompt = f"""
    Classify whether the user's message describes human health symptoms, diseases, or clinical inquiries.

    Return ONLY MEDICAL if the input relates to human health, symptoms, conditions, diseases, or medical triage.
    Return ONLY NOT_MEDICAL if it asks about medication prescriptions/dosages, fitness/diet/cosmetics, coding, animals, or general non-health topics.

    User input:
    {question}

    Return ONLY one label: MEDICAL or NOT_MEDICAL
    """

    try:
        result = ask_llama(
            prompt,
            temperature=0.0,
            max_tokens=32,
            system="You are an input scope classifier for a healthcare triage portal. Reply only MEDICAL or NOT_MEDICAL.",
        )
    except LLMRefusalError:
        return "MEDICAL" if is_medical_question(question) else "NOT_MEDICAL"

    print("CLASSIFIER RESULT:", repr(result))

    if not result or is_llm_refusal(result):
        return "MEDICAL" if is_medical_question(question) else "NOT_MEDICAL"

    upper = result.strip().upper()
    if "NOT_MEDICAL" in upper:
        return "NOT_MEDICAL"
    if "MEDICAL" in upper:
        return "MEDICAL"

    return "NOT_MEDICAL"