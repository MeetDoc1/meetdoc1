# Inspect what text and elements are visible in each image
import os

images_map = {
    # Web:
    'slide_1_img_1_image.png': 'Web Landing Hero (Search bar, find doctors, specialties buttons)',
    'slide_1_img_7_image.png': 'Web Header Bar (Logo, Language toggle, Dark mode, Login, Register)',
    'slide_1_img_12_image.png': 'Web Find Doctors Directory (Search input, specialty filter, doctor cards)',
    'slide_2_img_4_image.png': 'Web How It Works (Step 1 Find Doctor, Step 2 Book, Step 3 Video Consultation, Step 4 Prescription)',
    'slide_2_img_6_image.png': 'Web About Us (Vision statement, Mission, Core Values cards)',
    'slide_3_img_4_image.png': 'Web FAQ Page (Search bar, accordion question list)',
    'slide_3_img_5_image.png': 'Web Cura AI Assistant (Chat conversation, prompt input, doctor recommendations)',
    'slide_4_img_4_image.png': 'Web Patient Appointments (Filter tabs: All, Upcoming, Completed, Cancelled, action buttons)',
    'slide_4_img_8_image.png': 'Web Notifications Center (Appointment updates, prescription notifications, mark all as read)',
    'slide_4_img_12_image.png': 'Web Patient Profile & Settings (Personal info, medical history, emergency contacts, update button)',
    'slide_5_img_6_image.png': 'Web Doctor Schedule / Weekly Availability (Day selector, time slot picker, multiple intervals, save button)',
    'slide_5_img_7_image.png': 'Web Doctor Consultation History (Patient list, diagnosis, SOAP notes, prescription history)',
    'slide_6_img_6_image.png': 'Web Admin Doctor Reviews (Review moderation, rating breakdown, doctor feedback list)',
    'slide_6_img_7_image.png': 'Web Admin Active Sessions & Audit (Live consultations list, Jitsi video join button, audit logs)',
    
    # Mobile:
    'slide_7_img_6_image.png': 'Mobile Quick Login (Role selector: Patient, Doctor, Admin, login credentials)',
    'slide_7_img_9_image.png': 'Mobile Doctor Directory (Search bar, specialty chip filters, doctor cards)',
    'slide_8_img_8_image.png': 'Mobile Patient Appointments (Status filter tabs, upcoming appointment cards, cancel/join)',
    'slide_8_img_9_image.png': 'Mobile Cura AI Assistant (Interactive chat, symptom prompt input, specialist recommendation)',
    'slide_9_img_8_image.png': 'Mobile Patient Profile (User credentials, medical summary, allergies, bottom nav bar)',
    'slide_9_img_9_image.png': 'Mobile Doctor Calendar / Schedule (Working days, slot intervals, availability toggle)',
    'slide_10_img_0_image.png': 'Mobile Doctor Appointment Roster (Daily appointment schedule, patient cards, start call)',
    'slide_10_img_10_image.png': 'Mobile Admin Overview (Key metrics, active consultations count, platform health)',
    'slide_11_img_8_image.png': 'Mobile Admin Doctor Management (Doctor list, credentials status, suspend/activate controls)',
    'slide_11_img_9_image.png': 'Mobile Admin Appointment Tracking & Live Call Supervision (Active sessions, join call)',
}

for k, v in images_map.items():
    p = os.path.join('scratch/extracted_images', k)
    print(f"{k} ({os.path.exists(p)}): {v}")

