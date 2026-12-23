"""
Taxonomy and mapping of Cura AI knowledge base medical conditions to MeetDoc doctor specialties.
This bridges Cura AI diagnostic/triage results with MeetDoc's directory and booking system.
"""

from typing import Dict, Optional

# Canonical MeetDoc clinical specialties (20 departments)
SPECIALTIES = {
    "CARDIOLOGY": "Cardiology",
    "DERMATOLOGY": "Dermatology",
    "UROLOGY": "Urology",
    "NEUROLOGY": "Neurology",
    "ORTHOPEDICS": "Orthopedics",
    "GYNECOLOGY_OBSTETRICS": "Gynecology & Obstetrics",
    "PEDIATRICS": "Pediatrics",
    "OPHTHALMOLOGY": "Ophthalmology",
    "ENT": "ENT (Otolaryngology)",
    "GASTROENTEROLOGY": "Gastroenterology",
    "ENDOCRINOLOGY": "Endocrinology",
    "NEPHROLOGY": "Nephrology",
    "PULMONOLOGY": "Pulmonology",
    "PSYCHIATRY": "Psychiatry",
    "ONCOLOGY": "Oncology",
    "DENTISTRY": "Dentistry",
    "GENERAL_MEDICINE": "General Medicine",
    "GENERAL_SURGERY": "General Surgery",
    "RHEUMATOLOGY": "Rheumatology",
    "RADIOLOGY": "Radiology",
}

# Complete mapping of all 124 documents in Cura AI knowledge base
DISEASE_TO_SPECIALTY: Dict[str, str] = {
    # Cardiology
    "Abdominal Aortic Aneurysm": SPECIALTIES["CARDIOLOGY"],
    "Arrhythmia": SPECIALTIES["CARDIOLOGY"],
    "Heart Attack": SPECIALTIES["CARDIOLOGY"],
    "Hypertension": SPECIALTIES["CARDIOLOGY"],

    # Dermatology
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
    "Skin Cancer": SPECIALTIES["ONCOLOGY"],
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
    "Meningitis": SPECIALTIES["NEUROLOGY"],

    # Psychiatry
    "ADHD": SPECIALTIES["PSYCHIATRY"],
    "Bipolar Disorder": SPECIALTIES["PSYCHIATRY"],
    "Depression": SPECIALTIES["PSYCHIATRY"],
    "Dyslexia": SPECIALTIES["PSYCHIATRY"],
    "Insomnia": SPECIALTIES["PSYCHIATRY"],
    "Obsessive Compulsive Disorder (OCD)": SPECIALTIES["PSYCHIATRY"],
    "Panic Attack": SPECIALTIES["PSYCHIATRY"],
    "Post-Traumatic Stress Disorder (PTSD)": SPECIALTIES["PSYCHIATRY"],
    "Schizophrenia": SPECIALTIES["PSYCHIATRY"],

    # Pediatrics
    "Measeles": SPECIALTIES["PEDIATRICS"],
    "Pertussis (Whooping Cough)": SPECIALTIES["PEDIATRICS"],
    "Rickets": SPECIALTIES["PEDIATRICS"],
    "Rubella": SPECIALTIES["PEDIATRICS"],
    "Respiratory syncytial virus (RSV)": SPECIALTIES["PEDIATRICS"],

    # Gynecology & Obstetrics
    "Adenomyosis": SPECIALTIES["GYNECOLOGY_OBSTETRICS"],
    "Trichomoniasis": SPECIALTIES["GYNECOLOGY_OBSTETRICS"],

    # Oncology
    "Breast Cancer": SPECIALTIES["ONCOLOGY"],
    "Cervical Cancer": SPECIALTIES["ONCOLOGY"],
    "Colon and Rectum Cancer": SPECIALTIES["ONCOLOGY"],
    "Kidney Cancer": SPECIALTIES["ONCOLOGY"],
    "Leukemia": SPECIALTIES["ONCOLOGY"],
    "Liver Cancer": SPECIALTIES["ONCOLOGY"],
    "Lung Cancer": SPECIALTIES["ONCOLOGY"],
    "Prostate Cancer": SPECIALTIES["ONCOLOGY"],
    "Stomach Cancer": SPECIALTIES["ONCOLOGY"],
    "Thyroid Cancer": SPECIALTIES["ONCOLOGY"],

    # Gastroenterology
    "Acid Reflux": SPECIALTIES["GASTROENTEROLOGY"],
    "Cholecystitis": SPECIALTIES["GASTROENTEROLOGY"],
    "Constipation": SPECIALTIES["GASTROENTEROLOGY"],
    "Diarrhea": SPECIALTIES["GASTROENTEROLOGY"],
    "Gallstones (Cholelithiasis)": SPECIALTIES["GASTROENTEROLOGY"],
    "Gastritis": SPECIALTIES["GASTROENTEROLOGY"],
    "Hepatitis": SPECIALTIES["GASTROENTEROLOGY"],
    "Jaundice": SPECIALTIES["GASTROENTEROLOGY"],
    "Lactose Intolerence": SPECIALTIES["GASTROENTEROLOGY"],
    "Pancreatitis": SPECIALTIES["GASTROENTEROLOGY"],

    # Pulmonology
    "Asthma": SPECIALTIES["PULMONOLOGY"],
    "Bronchitis": SPECIALTIES["PULMONOLOGY"],
    "Pneumonia": SPECIALTIES["PULMONOLOGY"],
    "Tuberculosis": SPECIALTIES["PULMONOLOGY"],

    # Ophthalmology
    "Astigmatism": SPECIALTIES["OPHTHALMOLOGY"],
    "Blepharitis": SPECIALTIES["OPHTHALMOLOGY"],
    "Cataract": SPECIALTIES["OPHTHALMOLOGY"],
    "Conjunctivitis": SPECIALTIES["OPHTHALMOLOGY"],
    "Macular Degeneration": SPECIALTIES["OPHTHALMOLOGY"],
    "Myopia": SPECIALTIES["OPHTHALMOLOGY"],
    "Stye": SPECIALTIES["OPHTHALMOLOGY"],

    # ENT (Otolaryngology)
    "Allergic Rhinitis (Hay Fever)": SPECIALTIES["ENT"],
    "Nosebleed": SPECIALTIES["ENT"],
    "Tonsilitis": SPECIALTIES["ENT"],

    # Urology & Nephrology
    "Erectile Dysfunction": SPECIALTIES["UROLOGY"],
    "Kidney Stones": SPECIALTIES["UROLOGY"],

    # Endocrinology
    "Diabetes": SPECIALTIES["ENDOCRINOLOGY"],

    # Orthopedics & Rheumatology
    "Bunion": SPECIALTIES["ORTHOPEDICS"],
    "Ankylosing Spondylitis": SPECIALTIES["RHEUMATOLOGY"],
    "Osteoarthritis": SPECIALTIES["RHEUMATOLOGY"],

    # Dentistry
    "Tooth Decay": SPECIALTIES["DENTISTRY"],
    "Toothache": SPECIALTIES["DENTISTRY"],

    # General Surgery
    "Appendiciitis": SPECIALTIES["GENERAL_SURGERY"],
    "Hernia": SPECIALTIES["GENERAL_SURGERY"],

    # General Medicine
    "Altitude Sickness": SPECIALTIES["GENERAL_MEDICINE"],
    "Anaemia": SPECIALTIES["GENERAL_MEDICINE"],
    "Avian Influenza (Bird Flu)": SPECIALTIES["GENERAL_MEDICINE"],
    "Chikungunya": SPECIALTIES["GENERAL_MEDICINE"],
    "Cholera": SPECIALTIES["GENERAL_MEDICINE"],
    "Covid-19": SPECIALTIES["GENERAL_MEDICINE"],
    "Cysticercosis": SPECIALTIES["GENERAL_MEDICINE"],
    "Dehydration": SPECIALTIES["GENERAL_MEDICINE"],
    "Dengue": SPECIALTIES["GENERAL_MEDICINE"],
    "Ebola": SPECIALTIES["GENERAL_MEDICINE"],
    "Food Allergy": SPECIALTIES["GENERAL_MEDICINE"],
    "Food Poisoning": SPECIALTIES["GENERAL_MEDICINE"],
    "Frostbite": SPECIALTIES["GENERAL_MEDICINE"],
    "HIV and AIDS": SPECIALTIES["GENERAL_MEDICINE"],
    "Hypothermia": SPECIALTIES["GENERAL_MEDICINE"],
    "Influenza (Flu)": SPECIALTIES["GENERAL_MEDICINE"],
    "Lyme Disease": SPECIALTIES["GENERAL_MEDICINE"],
    "Malaria": SPECIALTIES["GENERAL_MEDICINE"],
    "Mpox": SPECIALTIES["GENERAL_MEDICINE"],
    "Nipah Virus": SPECIALTIES["GENERAL_MEDICINE"],
    "Oropouche Virus": SPECIALTIES["GENERAL_MEDICINE"],
    "Polio": SPECIALTIES["GENERAL_MEDICINE"],
    "Rabies": SPECIALTIES["GENERAL_MEDICINE"],
    "Salmonella": SPECIALTIES["GENERAL_MEDICINE"],
    "Sepsis": SPECIALTIES["GENERAL_MEDICINE"],
    "Sexually Transmitted Infection (STI)": SPECIALTIES["GENERAL_MEDICINE"],
    "Sickle-cell Disease": SPECIALTIES["GENERAL_MEDICINE"],
    "Syphilis": SPECIALTIES["GENERAL_MEDICINE"],
    "Taeniasis": SPECIALTIES["GENERAL_MEDICINE"],
    "Tapeworm Infection": SPECIALTIES["GENERAL_MEDICINE"],
    "Tetanus": SPECIALTIES["GENERAL_MEDICINE"],
    "Typhoid Fever": SPECIALTIES["GENERAL_MEDICINE"],
    "Yellow Fever": SPECIALTIES["GENERAL_MEDICINE"],
    "Zika Virus": SPECIALTIES["GENERAL_MEDICINE"],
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
    Defaults to General Medicine if not found.
    """
    if not disease_name:
        return SPECIALTIES["GENERAL_MEDICINE"]
    
    clean_name = disease_name.strip()
    
    # Direct match
    if clean_name in DISEASE_TO_SPECIALTY:
        return DISEASE_TO_SPECIALTY[clean_name]
    
    # Case-insensitive substring match
    clean_lower = clean_name.lower()
    for known_disease, specialty in DISEASE_TO_SPECIALTY.items():
        if known_disease.lower() in clean_lower or clean_lower in known_disease.lower():
            return specialty
            
    return SPECIALTIES["GENERAL_MEDICINE"]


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
