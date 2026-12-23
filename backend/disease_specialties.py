"""
Taxonomy and mapping of Cura AI knowledge base medical conditions to MeetDoc doctor specialties.
This bridges Cura AI diagnostic/triage results with MeetDoc's directory and booking system.
"""

from typing import Dict, Optional

# Standard MeetDoc clinical specialties
SPECIALTIES = {
    "CARDIOLOGY": "Cardiology & Heart Health",
    "DERMATOLOGY": "Dermatology & Skin Care",
    "NEUROLOGY": "Neurology",
    "MENTAL_HEALTH": "Mental Health & Therapy",
    "PEDIATRICS": "Pediatrics (Child Health)",
    "WOMENS_HEALTH": "Women's Health & OB-GYN",
    "URGENT_CARE": "Urgent Care & Infections",
    "FAMILY_MEDICINE": "Family Medicine & Primary Care",
}

# Complete mapping of all 124 documents in Cura AI knowledge base
DISEASE_TO_SPECIALTY: Dict[str, str] = {
    # Cardiology & Heart Health
    "Abdominal Aortic Aneurysm": SPECIALTIES["CARDIOLOGY"],
    "Arrhythmia": SPECIALTIES["CARDIOLOGY"],
    "Heart Attack": SPECIALTIES["CARDIOLOGY"],
    "Hypertension": SPECIALTIES["CARDIOLOGY"],

    # Dermatology & Skin Care
    "Acne": SPECIALTIES["DERMATOLOGY"],
    "Actinic Keratosis": SPECIALTIES["DERMATOLOGY"],
    "Athlete's Foot": SPECIALTIES["DERMATOLOGY"],
    "Atopic Dermatitis": SPECIALTIES["DERMATOLOGY"],
    "Blister": SPECIALTIES["DERMATOLOGY"],
    "Eczema": SPECIALTIES["DERMATOLOGY"],
    "Hives": SPECIALTIES["DERMATOLOGY"],
    "Podoconiosis": SPECIALTIES["DERMATOLOGY"],
    "Ringworm (Tinea)": SPECIALTIES["DERMATOLOGY"],
    "Scabies": SPECIALTIES["DERMATOLOGY"],
    "Shingles": SPECIALTIES["DERMATOLOGY"],
    "Skin Cancer": SPECIALTIES["DERMATOLOGY"],
    "Sunburn": SPECIALTIES["DERMATOLOGY"],

    # Neurology
    "Aphasia": SPECIALTIES["NEUROLOGY"],
    "Bell's Palsy": SPECIALTIES["NEUROLOGY"],
    "Dementia": SPECIALTIES["NEUROLOGY"],
    "Epilepsy": SPECIALTIES["NEUROLOGY"],
    "Migraine": SPECIALTIES["NEUROLOGY"],
    "Multiple Sclerosis": SPECIALTIES["NEUROLOGY"],
    "Parkinson Disease": SPECIALTIES["NEUROLOGY"],
    "Seizure": SPECIALTIES["NEUROLOGY"],
    "Stroke": SPECIALTIES["NEUROLOGY"],
    "Tourette Syndrome": SPECIALTIES["NEUROLOGY"],

    # Mental Health & Therapy
    "ADHD": SPECIALTIES["MENTAL_HEALTH"],
    "Bipolar Disorder": SPECIALTIES["MENTAL_HEALTH"],
    "Depression": SPECIALTIES["MENTAL_HEALTH"],
    "Dyslexia": SPECIALTIES["MENTAL_HEALTH"],
    "Insomnia": SPECIALTIES["MENTAL_HEALTH"],
    "Obsessive Compulsive Disorder (OCD)": SPECIALTIES["MENTAL_HEALTH"],
    "Panic Attack": SPECIALTIES["MENTAL_HEALTH"],
    "Post-Traumatic Stress Disorder (PTSD)": SPECIALTIES["MENTAL_HEALTH"],
    "Schizophrenia": SPECIALTIES["MENTAL_HEALTH"],

    # Pediatrics (Child Health)
    "Measeles": SPECIALTIES["PEDIATRICS"],
    "Pertussis (Whooping Cough)": SPECIALTIES["PEDIATRICS"],
    "Rickets": SPECIALTIES["PEDIATRICS"],
    "Rubella": SPECIALTIES["PEDIATRICS"],
    "Respiratory syncytial virus (RSV)": SPECIALTIES["PEDIATRICS"],

    # Women's Health & OB-GYN
    "Adenomyosis": SPECIALTIES["WOMENS_HEALTH"],
    "Breast Cancer": SPECIALTIES["WOMENS_HEALTH"],
    "Cervical Cancer": SPECIALTIES["WOMENS_HEALTH"],
    "Trichomoniasis": SPECIALTIES["WOMENS_HEALTH"],

    # Urgent Care & Infectious Diseases
    "Appendiciitis": SPECIALTIES["URGENT_CARE"],
    "Avian Influenza (Bird Flu)": SPECIALTIES["URGENT_CARE"],
    "Chikungunya": SPECIALTIES["URGENT_CARE"],
    "Cholera": SPECIALTIES["URGENT_CARE"],
    "Covid-19": SPECIALTIES["URGENT_CARE"],
    "Cysticercosis": SPECIALTIES["URGENT_CARE"],
    "Dengue": SPECIALTIES["URGENT_CARE"],
    "Ebola": SPECIALTIES["URGENT_CARE"],
    "Food Poisoning": SPECIALTIES["URGENT_CARE"],
    "Frostbite": SPECIALTIES["URGENT_CARE"],
    "Hepatitis": SPECIALTIES["URGENT_CARE"],
    "HIV and AIDS": SPECIALTIES["URGENT_CARE"],
    "Hypothermia": SPECIALTIES["URGENT_CARE"],
    "Influenza (Flu)": SPECIALTIES["URGENT_CARE"],
    "Lyme Disease": SPECIALTIES["URGENT_CARE"],
    "Malaria": SPECIALTIES["URGENT_CARE"],
    "Meningitis": SPECIALTIES["URGENT_CARE"],
    "Mpox": SPECIALTIES["URGENT_CARE"],
    "Nipah Virus": SPECIALTIES["URGENT_CARE"],
    "Oropouche Virus": SPECIALTIES["URGENT_CARE"],
    "Pneumonia": SPECIALTIES["URGENT_CARE"],
    "Polio": SPECIALTIES["URGENT_CARE"],
    "Rabies": SPECIALTIES["URGENT_CARE"],
    "Salmonella": SPECIALTIES["URGENT_CARE"],
    "Sepsis": SPECIALTIES["URGENT_CARE"],
    "Sexually Transmitted Infection (STI)": SPECIALTIES["URGENT_CARE"],
    "Syphilis": SPECIALTIES["URGENT_CARE"],
    "Taeniasis": SPECIALTIES["URGENT_CARE"],
    "Tapeworm Infection": SPECIALTIES["URGENT_CARE"],
    "Tetanus": SPECIALTIES["URGENT_CARE"],
    "Tuberculosis": SPECIALTIES["URGENT_CARE"],
    "Typhoid Fever": SPECIALTIES["URGENT_CARE"],
    "Yellow Fever": SPECIALTIES["URGENT_CARE"],
    "Zika Virus": SPECIALTIES["URGENT_CARE"],

    # Family Medicine & Primary Care / Internal Medicine
    "Acid Reflux": SPECIALTIES["FAMILY_MEDICINE"],
    "Allergic Rhinitis (Hay Fever)": SPECIALTIES["FAMILY_MEDICINE"],
    "Altitude Sickness": SPECIALTIES["FAMILY_MEDICINE"],
    "Anaemia": SPECIALTIES["FAMILY_MEDICINE"],
    "Ankylosing Spondylitis": SPECIALTIES["FAMILY_MEDICINE"],
    "Asthma": SPECIALTIES["FAMILY_MEDICINE"],
    "Astigmatism": SPECIALTIES["FAMILY_MEDICINE"],
    "Blepharitis": SPECIALTIES["FAMILY_MEDICINE"],
    "Bronchitis": SPECIALTIES["FAMILY_MEDICINE"],
    "Bunion": SPECIALTIES["FAMILY_MEDICINE"],
    "Cataract": SPECIALTIES["FAMILY_MEDICINE"],
    "Cholecystitis": SPECIALTIES["FAMILY_MEDICINE"],
    "Colon and Rectum Cancer": SPECIALTIES["FAMILY_MEDICINE"],
    "Conjunctivitis": SPECIALTIES["FAMILY_MEDICINE"],
    "Constipation": SPECIALTIES["FAMILY_MEDICINE"],
    "Dehydration": SPECIALTIES["FAMILY_MEDICINE"],
    "Diabetes": SPECIALTIES["FAMILY_MEDICINE"],
    "Diarrhea": SPECIALTIES["FAMILY_MEDICINE"],
    "Erectile Dysfunction": SPECIALTIES["FAMILY_MEDICINE"],
    "Food Allergy": SPECIALTIES["FAMILY_MEDICINE"],
    "Gallstones (Cholelithiasis)": SPECIALTIES["FAMILY_MEDICINE"],
    "Gastritis": SPECIALTIES["FAMILY_MEDICINE"],
    "Hernia": SPECIALTIES["FAMILY_MEDICINE"],
    "Jaundice": SPECIALTIES["FAMILY_MEDICINE"],
    "Kidney Cancer": SPECIALTIES["FAMILY_MEDICINE"],
    "Kidney Stones": SPECIALTIES["FAMILY_MEDICINE"],
    "Lactose Intolerence": SPECIALTIES["FAMILY_MEDICINE"],
    "Leukemia": SPECIALTIES["FAMILY_MEDICINE"],
    "Liver Cancer": SPECIALTIES["FAMILY_MEDICINE"],
    "Lung Cancer": SPECIALTIES["FAMILY_MEDICINE"],
    "Macular Degeneration": SPECIALTIES["FAMILY_MEDICINE"],
    "Myopia": SPECIALTIES["FAMILY_MEDICINE"],
    "Nosebleed": SPECIALTIES["FAMILY_MEDICINE"],
    "Osteoarthritis": SPECIALTIES["FAMILY_MEDICINE"],
    "Pancreatitis": SPECIALTIES["FAMILY_MEDICINE"],
    "Prostate Cancer": SPECIALTIES["FAMILY_MEDICINE"],
    "Sickle-cell Disease": SPECIALTIES["FAMILY_MEDICINE"],
    "Stomach Cancer": SPECIALTIES["FAMILY_MEDICINE"],
    "Stye": SPECIALTIES["FAMILY_MEDICINE"],
    "Thyroid Cancer": SPECIALTIES["FAMILY_MEDICINE"],
    "Tonsilitis": SPECIALTIES["FAMILY_MEDICINE"],
    "Tooth Decay": SPECIALTIES["FAMILY_MEDICINE"],
    "Toothache": SPECIALTIES["FAMILY_MEDICINE"],
}

# Red-flag emergency diseases requiring immediate in-person emergency care
EMERGENCY_CONDITIONS = {
    "Heart Attack",
    "Stroke",
    "Sepsis",
    "Abdominal Aortic Aneurysm",
    "Meningitis",
    "Rabies",
    "Ebola",
    "Appendiciitis",
    "Hypothermia",
}


def get_specialty_for_disease(disease_name: Optional[str]) -> str:
    """
    Returns the MeetDoc recommended medical specialty for a given condition.
    Defaults to Family Medicine & Primary Care if not found.
    """
    if not disease_name:
        return SPECIALTIES["FAMILY_MEDICINE"]
    
    clean_name = disease_name.strip()
    
    # Direct match
    if clean_name in DISEASE_TO_SPECIALTY:
        return DISEASE_TO_SPECIALTY[clean_name]
    
    # Case-insensitive substring match
    clean_lower = clean_name.lower()
    for known_disease, specialty in DISEASE_TO_SPECIALTY.items():
        if known_disease.lower() in clean_lower or clean_lower in known_disease.lower():
            return specialty
            
    return SPECIALTIES["FAMILY_MEDICINE"]


def is_emergency_disease(disease_name: Optional[str]) -> bool:
    """
    Determines if the identified disease represents an emergency red flag.
    """
    if not disease_name:
        return False
        
    clean_lower = disease_name.strip().lower()
    return any(e.lower() in clean_lower for e in EMERGENCY_CONDITIONS)


# Specific clinical specialist titles for conditions in the knowledge base
DISEASE_TO_SPECIALIST: Dict[str, str] = {
    # Gastrointestinal -> Gastroenterologist
    "Acid Reflux": "Gastroenterologist",
    "Gastritis": "Gastroenterologist",
    "Cholecystitis": "Gastroenterologist",
    "Gallstones (Cholelithiasis)": "Gastroenterologist",
    "Colon and Rectum Cancer": "Gastroenterologist",
    "Constipation": "Gastroenterologist",
    "Diarrhea": "Gastroenterologist",
    "Pancreatitis": "Gastroenterologist",
    "Stomach Cancer": "Gastroenterologist",
    "Lactose Intolerence": "Gastroenterologist",

    # Cardiology -> Cardiologist
    "Abdominal Aortic Aneurysm": "Cardiologist",
    "Arrhythmia": "Cardiologist",
    "Heart Attack": "Cardiologist",
    "Hypertension": "Cardiologist",

    # Dermatology -> Dermatologist
    "Acne": "Dermatologist",
    "Actinic Keratosis": "Dermatologist",
    "Athlete's Foot": "Dermatologist",
    "Atopic Dermatitis": "Dermatologist",
    "Blister": "Dermatologist",
    "Eczema": "Dermatologist",
    "Hives": "Dermatologist",
    "Podoconiosis": "Dermatologist",
    "Ringworm (Tinea)": "Dermatologist",
    "Scabies": "Dermatologist",
    "Shingles": "Dermatologist",
    "Skin Cancer": "Dermatologist",
    "Sunburn": "Dermatologist",

    # Neurology -> Neurologist
    "Aphasia": "Neurologist",
    "Bell's Palsy": "Neurologist",
    "Dementia": "Neurologist",
    "Epilepsy": "Neurologist",
    "Migraine": "Neurologist",
    "Multiple Sclerosis": "Neurologist",
    "Parkinson Disease": "Neurologist",
    "Seizure": "Neurologist",
    "Stroke": "Neurologist",
    "Tourette Syndrome": "Neurologist",

    # Mental Health -> Psychiatrist / Clinical Psychologist
    "ADHD": "Psychiatrist",
    "Bipolar Disorder": "Psychiatrist",
    "Depression": "Psychiatrist",
    "Dyslexia": "Educational Psychologist",
    "Insomnia": "Psychiatrist",
    "Obsessive Compulsive Disorder (OCD)": "Psychiatrist",
    "Panic Attack": "Psychiatrist",
    "Post-Traumatic Stress Disorder (PTSD)": "Psychiatrist",
    "Schizophrenia": "Psychiatrist",

    # Pediatrics -> Pediatrician
    "Measeles": "Pediatrician",
    "Pertussis (Whooping Cough)": "Pediatrician",
    "Rickets": "Pediatrician",
    "Rubella": "Pediatrician",
    "Respiratory syncytial virus (RSV)": "Pediatrician",

    # Women's Health -> Gynecologist / Obstetrician
    "Adenomyosis": "Gynecologist",
    "Breast Cancer": "Gynecologist",
    "Cervical Cancer": "Gynecologist",
    "Trichomoniasis": "Gynecologist",

    # Pulmonology / Respiratory -> Pulmonologist
    "Asthma": "Pulmonologist",
    "Bronchitis": "Pulmonologist",
    "Lung Cancer": "Pulmonologist",
    "Pneumonia": "Pulmonologist",

    # Ophthalmology -> Ophthalmologist
    "Astigmatism": "Ophthalmologist",
    "Blepharitis": "Ophthalmologist",
    "Cataract": "Ophthalmologist",
    "Conjunctivitis": "Ophthalmologist",
    "Macular Degeneration": "Ophthalmologist",
    "Myopia": "Ophthalmologist",
    "Stye": "Ophthalmologist",

    # ENT -> ENT Specialist
    "Allergic Rhinitis (Hay Fever)": "ENT Specialist",
    "Nosebleed": "ENT Specialist",
    "Tonsilitis": "ENT Specialist",

    # Dental -> Dentist
    "Tooth Decay": "Dentist",
    "Toothache": "Dentist",

    # Endocrinology -> Endocrinologist
    "Diabetes": "Endocrinologist",
    "Thyroid Cancer": "Endocrinologist",

    # Nephrology & Urology -> Urologist
    "Kidney Cancer": "Urologist",
    "Kidney Stones": "Urologist",
    "Prostate Cancer": "Urologist",
    "Erectile Dysfunction": "Urologist",

    # Rheumatology / Orthopedics -> Rheumatologist / Orthopedic Specialist
    "Ankylosing Spondylitis": "Rheumatologist",
    "Bunion": "Orthopedic Specialist",
    "Osteoarthritis": "Rheumatologist",

    # Hematology -> Hematologist
    "Anaemia": "General Physician",
    "Leukemia": "Hematologist",
    "Sickle-cell Disease": "Hematologist",

    # Urgent Care & Infectious Diseases -> Infectious Disease / Urgent Care Specialist
    "Appendiciitis": "Emergency Care Surgeon",
    "Avian Influenza (Bird Flu)": "Infectious Disease Specialist",
    "Chikungunya": "Infectious Disease Specialist",
    "Cholera": "Infectious Disease Specialist",
    "Covid-19": "Infectious Disease Specialist",
    "Cysticercosis": "Infectious Disease Specialist",
    "Dengue": "Infectious Disease Specialist",
    "Ebola": "Infectious Disease Specialist",
    "Food Poisoning": "Urgent Care Physician",
    "Frostbite": "Urgent Care Physician",
    "Hepatitis": "Gastroenterologist",
    "HIV and AIDS": "Infectious Disease Specialist",
    "Hypothermia": "Emergency Care Physician",
    "Influenza (Flu)": "General Physician",
    "Jaundice": "Gastroenterologist",
    "Lyme Disease": "Infectious Disease Specialist",
    "Malaria": "Infectious Disease Specialist",
    "Meningitis": "Neurologist / Emergency Physician",
    "Mpox": "Infectious Disease Specialist",
    "Nipah Virus": "Infectious Disease Specialist",
    "Oropouche Virus": "Infectious Disease Specialist",
    "Polio": "Infectious Disease Specialist",
    "Rabies": "Infectious Disease Specialist",
    "Salmonella": "Infectious Disease Specialist",
    "Sepsis": "Emergency Care Physician",
    "Sexually Transmitted Infection (STI)": "Dermatologist / Infectious Disease",
    "Syphilis": "Dermatologist / Infectious Disease",
    "Taeniasis": "Infectious Disease Specialist",
    "Tapeworm Infection": "Infectious Disease Specialist",
    "Tetanus": "Infectious Disease Specialist",
    "Tuberculosis": "Pulmonologist",
    "Typhoid Fever": "Infectious Disease Specialist",
    "Yellow Fever": "Infectious Disease Specialist",
    "Zika Virus": "Infectious Disease Specialist",
}


def get_specialist_for_disease(disease_name: Optional[str]) -> str:
    """
    Returns the specific clinical specialist title (e.g., Gastroenterologist, Cardiologist)
    for a given condition. Defaults to General Physician if not found.
    """
    if not disease_name:
        return "General Physician"

    clean_name = disease_name.strip()
    if clean_name in DISEASE_TO_SPECIALIST:
        return DISEASE_TO_SPECIALIST[clean_name]

    clean_lower = clean_name.lower()
    for known_disease, specialist in DISEASE_TO_SPECIALIST.items():
        if known_disease.lower() in clean_lower or clean_lower in known_disease.lower():
            return specialist

    return "General Physician"
