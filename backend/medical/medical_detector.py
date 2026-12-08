import re


# Common medical terms
# This is not a diagnosis list.
# It only checks whether the topic looks medical.

MEDICAL_TERMS = [

    # Symptoms
    "fever",
    "cough",
    "cold",
    "pain",
    "headache",
    "vomit",
    "vomiting",
    "nausea",
    "fatigue",
    "dizziness",
    "rash",
    "itch",
    "swelling",
    "bleeding",
    "infection",
    "breathing",
    "shortness",
    "chest pain",

    # Body parts
    "heart",
    "lung",
    "lungs",
    "kidney",
    "liver",
    "brain",
    "skin",
    "blood",
    "stomach",
    "throat",
    "nose",
    "eye",
    "ear",

    # Medical concepts
    "disease",
    "syndrome",
    "disorder",
    "virus",
    "bacteria",
    "bacterial",
    "medicine",
    "treatment",
    "symptom",
    "symptoms",
    "diagnosis",

    # Common disease names
    "asthma",
    "bronchitis",
    "pneumonia",
    "diabetes",
    "covid",
    "influenza",
    "cancer",

# Additional common symptoms

"dizzy", "weak", "weakness", "tired", "tiredness",
"breathless", "breathlessness", "painful", "ache", "aches",
"sore", "soreness", "numb", "numbness", "tingling",
"faint", "fainting", "unconscious", "swollen", "bleed",
"bruise", "bruising", "sweating", "chills", "shivering",
"constipation", "diarrhea", "diarrhoea", "urine", "urination",
"thirst", "appetite", "weight loss", "weight gain", "insomnia",
"sleep", "seizure", "seizures", "convulsion", "convulsions",
"paralysis", "blurry vision", "blurred vision", "vision",
"hearing", "swallow", "swallowing",
"abdominal", "cramps", "bloating", "confusion", "confused",
"dark urine", "palpitations", "wheezing", "migraine", "jaundice",
"urinating", "neurological",
]


def is_medical_question(question):

    """
    Returns True if the question appears medical.
    Returns False otherwise.
    """

    question = question.lower()


    for term in MEDICAL_TERMS:

        if re.search(r"\b" + term + r"\b", question):
            return True


    return False