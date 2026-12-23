import os
import pptx
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN

BASE_DIR = os.path.abspath(".")
IMG_DIR = os.path.join(BASE_DIR, "scratch/extracted_example_images")

# Visual Theme Constants
COLOR_TITLE = RGBColor(15, 23, 42)          # Slate 900
COLOR_SUBTITLE = RGBColor(100, 116, 139)    # Slate 500
COLOR_TEAL = RGBColor(13, 148, 136)         # Primary Brand Teal (#0D9488)
COLOR_TEAL_DARK = RGBColor(15, 118, 110)    # Darker Teal
COLOR_RED = RGBColor(255, 0, 0)             # Pure Red for rounded highlight rectangles
COLOR_BADGE = RGBColor(220, 38, 38)         # Crimson Red for circular number badge
COLOR_WHITE = RGBColor(255, 255, 255)
COLOR_CARD_BG = RGBColor(248, 250, 252)     # Slate 50
COLOR_CARD_BORDER = RGBColor(226, 232, 240) # Slate 200
COLOR_TEXT_BODY = RGBColor(51, 65, 85)      # Slate 700

def create_title_slide(prs, main_title, subtitle, platform_label):
    blank_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(blank_layout)

    # Accent decorative bar
    bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.8), Inches(1.1), Inches(0.18), Inches(5.3))
    bar.fill.solid()
    bar.fill.fore_color.rgb = COLOR_TEAL
    bar.line.fill.background()

    # Content Box
    tb = slide.shapes.add_textbox(Inches(1.2), Inches(1.1), Inches(11.3), Inches(5.3))
    tf = tb.text_frame
    tf.word_wrap = True

    p_pill = tf.paragraphs[0]
    p_pill.text = f"MEETDOC TELEHEALTH PLATFORM • {platform_label.upper()}"
    p_pill.font.size = Pt(13)
    p_pill.font.bold = True
    p_pill.font.color.rgb = COLOR_TEAL

    p_title = tf.add_paragraph()
    p_title.text = main_title
    p_title.font.size = Pt(32)
    p_title.font.bold = True
    p_title.font.color.rgb = COLOR_TITLE

    p_sub = tf.add_paragraph()
    p_sub.text = subtitle
    p_sub.font.size = Pt(18)
    p_sub.font.color.rgb = COLOR_SUBTITLE

    p_space = tf.add_paragraph()
    p_space.text = ""
    p_space.font.size = Pt(14)

    p_meta = tf.add_paragraph()
    p_meta.text = "Academic Project Information & Team Roster"
    p_meta.font.size = Pt(13)
    p_meta.font.bold = True
    p_meta.font.color.rgb = COLOR_TITLE

    p_course = tf.add_paragraph()
    p_course.text = "• Course: CSE327 — Software Engineering (Section 4)\n• Course Instructor: Intisar Tahmid Naheen (ITN)"
    p_course.font.size = Pt(12)
    p_course.font.bold = True
    p_course.font.color.rgb = COLOR_TEXT_BODY

    p_team = tf.add_paragraph()
    p_team.text = "• Development Team Members:\n    1. Dewan Najmus Saqib (Student ID: 2421129042)\n    2. Kamrul Hasan (Student ID: 2411354642)\n    3. Mahin Ahmad (Student ID: 2413417042)"
    p_team.font.size = Pt(12)
    p_team.font.color.rgb = COLOR_TEXT_BODY

    return slide

def add_header(slide, title_text, category_label=""):
    tb = slide.shapes.add_textbox(Inches(0.8), Inches(0.32), Inches(11.733), Inches(0.75))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0

    p = tf.paragraphs[0]
    if category_label:
        run_cat = p.add_run()
        run_cat.text = f"{category_label.upper()}  ›  "
        run_cat.font.size = Pt(11)
        run_cat.font.bold = True
        run_cat.font.color.rgb = COLOR_TEAL

    run_title = p.add_run()
    run_title.text = title_text
    run_title.font.size = Pt(20)
    run_title.font.bold = True
    run_title.font.color.rgb = COLOR_TITLE

def add_red_highlight(slide, pic_left_in, pic_top_in, pic_width_in, pic_height_in,
                      rel_x, rel_y, rel_w, rel_h, badge_num=None):
    """
    Renders an exact red rounded rectangle over a screenshot with a transparent fill
    and pins a red circular numbered badge at its corner.
    """
    box_left = Inches(pic_left_in + pic_width_in * rel_x)
    box_top = Inches(pic_top_in + pic_height_in * rel_y)
    box_width = Inches(pic_width_in * rel_w)
    box_height = Inches(pic_height_in * rel_h)

    # Red rounded rectangle
    rect = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, box_left, box_top, box_width, box_height)
    rect.fill.background() # 100% transparent fill
    rect.line.color.rgb = COLOR_RED
    rect.line.width = Pt(4.0)

    # Badge
    if badge_num is not None:
        badge_size = Inches(0.34)
        b_left = box_left - Inches(0.12)
        b_top = box_top - Inches(0.12)
        badge = slide.shapes.add_shape(MSO_SHAPE.OVAL, b_left, b_top, badge_size, badge_size)
        badge.fill.solid()
        badge.fill.fore_color.rgb = COLOR_BADGE
        badge.line.color.rgb = COLOR_WHITE
        badge.line.width = Pt(1.5)

        tf = badge.text_frame
        tf.word_wrap = False
        tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0
        p = tf.paragraphs[0]
        p.text = str(badge_num)
        p.font.size = Pt(12)
        p.font.bold = True
        p.font.color.rgb = COLOR_WHITE
        p.alignment = PP_ALIGN.CENTER

def add_side_explanation_card(slide, left_in, top_in, width_in, height_in, items):
    """
    Creates an elegant, clean card on the side containing one-sentence explanations.
    """
    card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE,
                                  Inches(left_in), Inches(top_in),
                                  Inches(width_in), Inches(height_in))
    card.fill.solid()
    card.fill.fore_color.rgb = COLOR_CARD_BG
    card.line.color.rgb = COLOR_CARD_BORDER
    card.line.width = Pt(1)

    tf = card.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.25)
    tf.margin_right = Inches(0.25)
    tf.margin_top = Inches(0.25)
    tf.margin_bottom = Inches(0.25)

    p_header = tf.paragraphs[0]
    p_header.text = "Key Functional Groups"
    p_header.font.size = Pt(13)
    p_header.font.bold = True
    p_header.font.color.rgb = COLOR_TITLE

    for idx, (b_num, title, desc) in enumerate(items):
        p_title = tf.add_paragraph()
        p_title.text = f"\n[{b_num}] {title}"
        p_title.font.size = Pt(12)
        p_title.font.bold = True
        p_title.font.color.rgb = COLOR_TEAL

        p_desc = tf.add_paragraph()
        p_desc.text = desc
        p_desc.font.size = Pt(10.5)
        p_desc.font.color.rgb = COLOR_TEXT_BODY

# ==============================================================================
# BUILD WEB PRESENTATION
# ==============================================================================
def build_web_presentation():
    print("Building MeetDoc_Web_Presentation.pptx...")
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank_layout = prs.slide_layouts[6]

    # Slide 1: Title Slide
    create_title_slide(
        prs,
        main_title="UI & Functional Architecture Walkthrough",
        subtitle="Comprehensive System Demonstration — Web Application",
        platform_label="Web Application"
    )

    # Slide 2: Home Page - Navigation Bar & Hero Section
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Home Page: Navigation Header & Platform Access", "Public Portal")
    img_name = "slide_1_img_2_1.png"
    p_left, p_top, p_w, p_h = 0.8, 1.25, 8.4, 5.5
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    # Box 1: Navigation Links
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.36, 0.08, 0.62, 0.18, badge_num=1)
    # Box 2: 24/7 Virtual Consultation Value Banner
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.02, 0.32, 0.76, 0.58, badge_num=2)
    add_side_explanation_card(slide, 9.4, 1.25, 3.2, 5.5, [
        (1, "Top Navigation Bar", "Provides seamless one-click routing to all primary modules including Provider Directory, Platform Workflow, About Us, and FAQ."),
        (2, "24/7 Telehealth Banner", "Highlights round-the-clock clinical availability and presents MeetDoc's core value proposition to arriving patients.")
    ])

    # Slide 3: Home Page - Global Controls & Authentication
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Home Page: Global Accessibility & Authentication Controls", "Public Portal")
    img_name = "slide_1_img_8_2.png"
    # This is a wide header strip (1397x92), render cleanly
    p_left, p_top, p_w, p_h = 0.8, 2.4, 8.4, 1.1
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    # Box 1: Language and theme
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.65, 0.12, 0.17, 0.76, badge_num=1)
    # Box 2: Login and Register
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.83, 0.12, 0.16, 0.76, badge_num=2)
    add_side_explanation_card(slide, 9.4, 1.25, 3.2, 5.5, [
        (1, "Language & Theme Controls", "Allows instantaneous bilingual toggling between English and Bengali, as well as toggling light and dark accessibility visual themes."),
        (2, "Authentication Gateway", "Provides quick entry buttons for registered patients, doctors, and administrators to sign into dashboards or register new accounts.")
    ])

    # Slide 4: Provider Directory - Search & Clinical Filtering
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Provider Directory: Specialist Search & Multi-Criteria Filtering", "Public Directory")
    img_name = "slide_1_img_13_3.png"
    p_left, p_top, p_w, p_h = 0.8, 1.25, 8.4, 5.5
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    # Box 1: Search & Filter Toolbar
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.02, 0.42, 0.96, 0.16, badge_num=1)
    # Box 2: Verified Doctor Cards
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.01, 0.68, 0.98, 0.30, badge_num=2)
    add_side_explanation_card(slide, 9.4, 1.25, 3.2, 5.5, [
        (1, "Search & Multi-Filter Bar", "Enables patients to filter board-certified clinicians by name, hospital, medical specialty, live online status, and gender."),
        (2, "Verified Doctor Cards", "Displays verified BMDC registration badges, clinical qualifications, consultation fees, and real-time appointment booking access.")
    ])

    # Slide 5: Platform Architecture - How MeetDoc Works
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Platform Workflow: 4-Step Patient Care Journey", "Public Information")
    img_name = "slide_2_img_5_4.png"
    p_left, p_top, p_w, p_h = 0.8, 1.25, 8.4, 5.5
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    # Box 1: Steps 01 & 02
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.02, 0.42, 0.47, 0.56, badge_num=1)
    # Box 2: Steps 03 & 04
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.51, 0.42, 0.47, 0.56, badge_num=2)
    add_side_explanation_card(slide, 9.4, 1.25, 3.2, 5.5, [
        (1, "Specialist Discovery & HD Video", "Guides users through choosing certified medical specialists and joining secure, encrypted video consultations in under 15 minutes."),
        (2, "Care, E-Prescriptions & Follow-Up", "Explains the electronic prescription delivery to local pharmacies and continuous asynchronous follow-up communication.")
    ])

    # Slide 6: Institutional Profile - About Us Mission & Vision
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "About Us: Telehealth Mission & Healthcare Vision", "Institutional")
    img_name = "slide_2_img_7_5.png"
    p_left, p_top, p_w, p_h = 0.8, 1.25, 8.4, 5.5
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    # Box 1: Mission
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.02, 0.58, 0.46, 0.38, badge_num=1)
    # Box 2: Vision
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.52, 0.58, 0.46, 0.38, badge_num=2)
    add_side_explanation_card(slide, 9.4, 1.25, 3.2, 5.5, [
        (1, "Healthcare Mission Statement", "Articulates MeetDoc's commitment to providing 24/7/365 equitable, compassionate digital medical care across all regions."),
        (2, "Telehealth Vision Statement", "Defines the future roadmap for preventive medicine, chronic disease management, and remote clinical triage accessible from any device.")
    ])

    # Slide 7: Frequently Asked Questions (FAQ) & Knowledge Base
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Patient Support: Frequently Asked Questions & Knowledge Base", "Support Center")
    img_name = "slide_3_img_5_6.png"
    p_left, p_top, p_w, p_h = 0.8, 1.25, 8.4, 5.5
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    # Box 1: Search & Category Pills
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.15, 0.46, 0.70, 0.30, badge_num=1)
    # Box 2: Accordion Answers
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.15, 0.79, 0.70, 0.20, badge_num=2)
    add_side_explanation_card(slide, 9.4, 1.25, 3.2, 5.5, [
        (1, "Knowledge Search & Category Pills", "Categorizes common inquiries across video setup, digital prescriptions, HIPAA security standards, and consultation fee billing."),
        (2, "Expandable Accordion Cards", "Provides clear, structured clinical guidance and answers regarding treatable health conditions and platform capabilities on demand.")
    ])

    # Slide 8: Patient Portal - CuraAI Clinical Assistant & Triage
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Patient Portal: CuraAI Clinical Triage & Specialist Referral", "AI Telehealth")
    img_name = "slide_3_img_6_7.png"
    p_left, p_top, p_w, p_h = 0.8, 1.25, 8.4, 5.5
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    # Box 1: Chat Feed
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.02, 0.15, 0.70, 0.75, badge_num=1)
    # Box 2: Symptom Summary & Recommendation
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.74, 0.16, 0.25, 0.36, badge_num=2)
    # Box 3: Immediate Care Warning
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.74, 0.56, 0.25, 0.22, badge_num=3)
    add_side_explanation_card(slide, 9.4, 1.25, 3.2, 5.5, [
        (1, "Conversational AI Triage Feed", "Engages patients in interactive symptom exploration, validating complaints against an ingested medical knowledge base."),
        (2, "Symptom Summary & Doctor Routing", "Extracts key symptoms in real time and provides a direct one-click action to book matching registered medical specialists."),
        (3, "Emergency Warning Protocol", "Safeguards patient health by issuing critical red-flag alerts directing patients with severe symptoms to call 999 immediately.")
    ])

    # Slide 9: Patient Portal - My Appointments & Queue Management
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Patient Portal: My Appointments & Teleconsultation Queue", "Patient Health Portal")
    img_name = "slide_4_img_5_8.png"
    p_left, p_top, p_w, p_h = 0.8, 2.0, 8.4, 3.2
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    # Box 1: Status Tabs
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.02, 0.35, 0.96, 0.22, badge_num=1)
    # Box 2: Appointment Action Buttons
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.70, 0.68, 0.28, 0.25, badge_num=2)
    add_side_explanation_card(slide, 9.4, 1.25, 3.2, 5.5, [
        (1, "Appointment Status Filter Tabs", "Organizes consultations into Upcoming visits, Completed sessions, and Cancelled/No-Show historical records."),
        (2, "Teleconsultation Action Controls", "Allows patients to join the secure WebRTC call room, view consultation details, or reschedule visits at least 24 hours in advance.")
    ])

    # Slide 10: Patient Portal - Notification Center
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Patient Portal: Real-Time Notifications & Clinical Alerts", "Patient Health Portal")
    img_name = "slide_4_img_9_9.png"
    p_left, p_top, p_w, p_h = 0.8, 1.8, 8.4, 3.8
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    # Box 1: Alert Filters
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.18, 0.30, 0.79, 0.18, badge_num=1)
    # Box 2: Notification Cards
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.18, 0.50, 0.79, 0.45, badge_num=2)
    add_side_explanation_card(slide, 9.4, 1.25, 3.2, 5.5, [
        (1, "Alert Category Filter Pills", "Filters health alerts into booking confirmations, consultation reminders, physician rescheduling, and cancellation logs."),
        (2, "Interactive Notification Cards", "Presents detailed timestamps, attending doctor credentials, and direct links to active telehealth rooms and e-prescriptions.")
    ])

    # Slide 11: Patient Portal - Navigation Sidebar & Profile Management
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Patient Portal: Navigation Sidebar & Profile Management", "Patient Health Portal")
    img_name = "slide_4_img_13_10.png"
    p_left, p_top, p_w, p_h = 0.8, 1.8, 8.4, 3.8
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    # Box 1: Sidebar
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.01, 0.20, 0.16, 0.78, badge_num=1)
    # Box 2: Header Menu
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.72, 0.03, 0.27, 0.14, badge_num=2)
    add_side_explanation_card(slide, 9.4, 1.25, 3.2, 5.5, [
        (1, "Unified Portal Sidebar", "Provides persistent, rapid navigation across Health Overview, Find Doctors, Appointments, CuraAI Assistant, Medical Records, and Profile."),
        (2, "Header Profile & Role Switcher", "Allows quick demo role switching, language and dark mode toggling, and instant access to account settings.")
    ])

    # Slide 12: Doctor Workspace - Calendar & Schedule Management
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Doctor Workspace: Calendar & Availability Schedule Management", "Clinical Workspace")
    img_name = "slide_5_img_7_11.png"
    p_left, p_top, p_w, p_h = 0.8, 1.25, 8.4, 5.5
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    # Box 1: View switcher & controls
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.74, 0.12, 0.24, 0.08, badge_num=1)
    # Box 2: Weekly Schedule Grid
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.03, 0.30, 0.94, 0.66, badge_num=2)
    add_side_explanation_card(slide, 9.4, 1.25, 3.2, 5.5, [
        (1, "Calendar View Switchers", "Enables physicians to switch between Week, Day, and Agenda/List views to inspect daily queues and upcoming bookings."),
        (2, "Interactive Schedule Grid", "Visualizes confirmed consultations across 30-minute intervals and supports multiple custom recurring availability intervals per weekday.")
    ])

    # Slide 13: Doctor Workspace - Live Teleconsultation & SOAP E-Prescriptions
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Doctor Workspace: Live Teleconsultation & SOAP E-Prescriptions", "Clinical Workspace")
    img_name = "slide_5_img_8_12.png"
    p_left, p_top, p_w, p_h = 0.8, 1.25, 8.4, 5.5
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    # Box 1: Video stream & chat
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.02, 0.15, 0.44, 0.82, badge_num=1)
    # Box 2: SOAP Notes & Prescription
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.48, 0.15, 0.50, 0.82, badge_num=2)
    add_side_explanation_card(slide, 9.4, 1.25, 3.2, 5.5, [
        (1, "Dual HD Video & Telehealth Chat", "Delivers encrypted WebRTC video streaming, microphone/camera controls, and in-call messaging for seamless patient communication."),
        (2, "SOAP Protocol & E-Prescription Builder", "Enables physicians to record formal clinical notes and compose electronic prescriptions with structured medicine dosages in real time.")
    ])

    # Slide 14: Admin Control Center - Patient Reviews & Quality Disputes
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Admin Control Center: Patient Reviews & Clinical Quality Disputes", "Administration")
    img_name = "slide_6_img_7_13.png"
    p_left, p_top, p_w, p_h = 0.8, 1.6, 8.4, 4.2
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    # Box 1: Moderation Tabs
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.01, 0.04, 0.35, 0.12, badge_num=1)
    # Box 2: Review Ledger
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.01, 0.25, 0.98, 0.72, badge_num=2)
    add_side_explanation_card(slide, 9.4, 1.25, 3.2, 5.5, [
        (1, "Review & Quality Dispute Tabs", "Allows administrators to switch between verified patient reviews and formal clinical quality disputes requiring moderation."),
        (2, "Moderation Status & Rating Ledger", "Displays patient star ratings, detailed feedback, and moderation badges (Visible / Under Review) to uphold clinical standards.")
    ])

    # Slide 15: Admin Control Center - Active Sessions & Telehealth Audit
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Admin Control Center: Active Sessions & Telehealth Compliance Audit", "Administration")
    img_name = "slide_6_img_8_14.png"
    p_left, p_top, p_w, p_h = 0.8, 1.8, 8.4, 3.8
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    # Box 1: Active Sessions Ledger
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.02, 0.35, 0.68, 0.60, badge_num=1)
    # Box 2: E2EE & Telemetry
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.72, 0.35, 0.26, 0.60, badge_num=2)
    add_side_explanation_card(slide, 9.4, 1.25, 3.2, 5.5, [
        (1, "Live Telehealth Sessions Ledger", "Monitors real-time WebRTC room status, attending clinicians, patient names, and elapsed call durations."),
        (2, "E2EE Security & Telemetry Audit", "Verifies end-to-end encryption compliance and provides telemetry inspection tools under a strict 7-day retention policy.")
    ])

    out_file = os.path.join(BASE_DIR, "MeetDoc_Web_Presentation.pptx")
    prs.save(out_file)
    print(f"Successfully generated {out_file} ({len(prs.slides)} slides)")

# ==============================================================================
# BUILD MOBILE PRESENTATION
# ==============================================================================
def build_mobile_presentation():
    print("Building MeetDoc_Mobile_Presentation.pptx...")
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank_layout = prs.slide_layouts[6]

    # Slide 1: Title Slide
    create_title_slide(
        prs,
        main_title="UI & Functional Architecture Walkthrough",
        subtitle="Comprehensive System Demonstration — Mobile Application",
        platform_label="Mobile Application"
    )

    # Slide 2: Mobile Authentication - Demo Role Login
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Mobile Authentication: Demo Role Selection & Sign-In", "Authentication")
    img_name = "slide_7_img_7_15.png"
    p_left, p_top, p_w, p_h = 1.6, 1.25, 2.5, 5.7
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.22, 0.92, 0.40, badge_num=1)
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.88, 0.92, 0.08, badge_num=2)
    add_side_explanation_card(slide, 4.8, 1.25, 7.8, 5.5, [
        (1, "Demo Role Selector Cards", "Provides rapid one-tap role selection between Patient, Doctor, and Administrator workflows with preloaded test credentials."),
        (2, "Role Sign-In Action CTA", "Authenticates the user into the respective role workspace while persisting language and theme preferences across the mobile shell.")
    ])

    # Slide 3: Mobile Patient - Doctor Directory & Specialty Search
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Mobile Patient: Doctor Directory & Availability Search", "Patient Portal")
    img_name = "slide_7_img_10_16.png"
    p_left, p_top, p_w, p_h = 1.6, 1.25, 2.5, 5.7
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.12, 0.92, 0.16, badge_num=1)
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.30, 0.92, 0.55, badge_num=2)
    add_side_explanation_card(slide, 4.8, 1.25, 7.8, 5.5, [
        (1, "Specialty Chips & Search Bar", "Allows patients to query doctors by name and filter by medical department using smooth horizontal scrolling filter chips."),
        (2, "Clinician Cards & Booking Actions", "Presents verified doctor badges, consultation fees, star ratings, and action buttons for viewing profiles or booking slots.")
    ])

    # Slide 4: Mobile Patient - Appointments Management
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Mobile Patient: Teleconsultations & Queue Management", "Patient Portal")
    img_name = "slide_8_img_9_17.png"
    p_left, p_top, p_w, p_h = 1.6, 1.25, 2.5, 5.7
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.12, 0.92, 0.08, badge_num=1)
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.06, 0.34, 0.88, 0.10, badge_num=2)
    add_side_explanation_card(slide, 4.8, 1.25, 7.8, 5.5, [
        (1, "Status Tabs (Upcoming, Completed, Cancelled)", "Categorizes patient appointments into active upcoming visits, completed consultations, and cancelled appointments."),
        (2, "Join Call & Reschedule Actions", "Enables patients to launch the virtual video room with the Join Call button or reschedule appointments with automated fee calculations.")
    ])

    # Slide 5: Mobile Patient - CuraAI Clinical Triage Assistant
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Mobile Patient: CuraAI Clinical Triage Assistant", "AI Health Assistant")
    img_name = "slide_8_img_10_18.png"
    p_left, p_top, p_w, p_h = 1.6, 1.25, 2.5, 5.7
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.13, 0.92, 0.30, badge_num=1)
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.76, 0.92, 0.14, badge_num=2)
    add_side_explanation_card(slide, 4.8, 1.25, 7.8, 5.5, [
        (1, "Clinical Disclaimer & AI Triage Feed", "Displays preliminary educational medical triage disclaimers and delivers interactive, evidence-based symptom evaluations."),
        (2, "Quick Prompt Chips & Input Bar", "Offers fast pre-populated symptom prompt chips alongside conversational text input for reporting discomfort.")
    ])

    # Slide 6: Mobile Patient - Profile, Health Metrics & Settings
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Mobile Patient: Medical Profile, Allergies & Settings", "Patient Portal")
    img_name = "slide_9_img_9_19.png"
    p_left, p_top, p_w, p_h = 1.6, 1.25, 2.5, 5.7
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.31, 0.92, 0.20, badge_num=1)
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.52, 0.92, 0.32, badge_num=2)
    add_side_explanation_card(slide, 4.8, 1.25, 7.8, 5.5, [
        (1, "Clinical Health Metrics & Allergy Tags", "Summarizes critical patient medical data including blood group, age, gender, and highlighted allergy warnings for attending physicians."),
        (2, "Contact Information & Bottom Navigation", "Allows updating phone and address records while the bottom bar offers persistent navigation across Doctors, CuraAI, and Appointments.")
    ])

    # Slide 7: Mobile Doctor - Calendar & Schedule Management
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Mobile Doctor: Calendar & Schedule Management", "Doctor Workspace")
    img_name = "slide_9_img_10_20.png"
    p_left, p_top, p_w, p_h = 1.6, 1.25, 2.5, 5.7
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.14, 0.92, 0.12, badge_num=1)
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.28, 0.92, 0.32, badge_num=2)
    add_side_explanation_card(slide, 4.8, 1.25, 7.8, 5.5, [
        (1, "Calendar Mode Switcher (Day, Week, Agenda)", "Enables physicians to easily toggle between day, week, and agenda views to inspect daily patient queues and upcoming consultation schedules."),
        (2, "Scheduled Consultation Cards", "Displays appointment start times, 30-minute consultation durations, and patient chief complaints for rapid clinical preparation.")
    ])

    # Slide 8: Mobile Doctor - Patient Records & Consultation History
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Mobile Doctor: Patient Records & Consultation History", "Doctor Workspace")
    img_name = "slide_10_img_1_21.png"
    p_left, p_top, p_w, p_h = 1.6, 1.25, 2.5, 5.7
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.14, 0.92, 0.45, badge_num=1)
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.06, 0.21, 0.88, 0.08, badge_num=2)
    add_side_explanation_card(slide, 4.8, 1.25, 7.8, 5.5, [
        (1, "Assigned Patient Records Directory", "Gives doctors quick access to registered patients, showing contact numbers, age, gender, and clinical visit history."),
        (2, "Allergy Alerts & Visit Counter Badges", "Highlights critical patient drug and environmental allergies while tracking completed visits to support continuous care.")
    ])

    # Slide 9: Mobile Admin - Executive Overview & Financial Metrics
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Mobile Admin: Platform Executive Overview & Financial Metrics", "Administration")
    img_name = "slide_10_img_11_22.png"
    p_left, p_top, p_w, p_h = 1.6, 1.25, 2.5, 5.7
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.14, 0.92, 0.17, badge_num=1)
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.34, 0.92, 0.54, badge_num=2)
    add_side_explanation_card(slide, 4.8, 1.25, 7.8, 5.5, [
        (1, "Escrow Vault & Revenue Share Card", "Monitors gross platform consultation volume and MeetDoc's 25% revenue cut held securely in the platform vault."),
        (2, "Operational Counters & Breakdown Bars", "Tracks total registered patients, verified doctors, and active appointments with visual percentage completion progress bars.")
    ])

    # Slide 10: Mobile Admin - Doctor Management & Licensing Controls
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Mobile Admin: Doctor Management & Licensing Controls", "Administration")
    img_name = "slide_11_img_9_23.png"
    p_left, p_top, p_w, p_h = 1.6, 1.25, 2.5, 5.7
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.21, 0.92, 0.62, badge_num=1)
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.58, 0.80, 0.38, 0.08, badge_num=2)
    add_side_explanation_card(slide, 4.8, 1.25, 7.8, 5.5, [
        (1, "Doctor BMDC Licensing & Active Toggles", "Displays official BMDC registration numbers, specialty departments, and consultation fees, with instant toggle switches for account suspension or activation."),
        (2, "Floating Add Doctor Action", "Allows administrators to quickly onboard and register verified medical clinicians directly from the mobile interface.")
    ])

    # Slide 11: Mobile Admin - Platform Appointments Ledger & Status Oversight
    slide = prs.slides.add_slide(blank_layout)
    add_header(slide, "Mobile Admin: Appointments Ledger & Status Oversight", "Administration")
    img_name = "slide_11_img_10_24.png"
    p_left, p_top, p_w, p_h = 1.6, 1.25, 2.5, 5.7
    slide.shapes.add_picture(os.path.join(IMG_DIR, img_name), Inches(p_left), Inches(p_top), Inches(p_w), Inches(p_h))
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.13, 0.92, 0.13, badge_num=1)
    add_red_highlight(slide, p_left, p_top, p_w, p_h, 0.04, 0.28, 0.92, 0.60, badge_num=2)
    add_side_explanation_card(slide, 4.8, 1.25, 7.8, 5.5, [
        (1, "Global Search & Status Filter Dropdown", "Provides universal search by appointment identifier, patient name, or doctor, with multi-status dropdown filtering."),
        (2, "Itemized Appointment Ledger Cards", "Displays appointment dates, scheduled start times, patient fees, platform revenue cuts, and official status badges.")
    ])

    out_file = os.path.join(BASE_DIR, "MeetDoc_Mobile_Presentation.pptx")
    prs.save(out_file)
    print(f"Successfully generated {out_file} ({len(prs.slides)} slides)")

if __name__ == "__main__":
    build_web_presentation()
    build_mobile_presentation()
    print("ALL PRESENTATIONS COMPLETED SUCCESSFULLY!")

