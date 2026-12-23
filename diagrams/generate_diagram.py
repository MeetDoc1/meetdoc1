"""
================================================================================
MeetDoc Telemedicine Platform — UML Use Case Diagram Generator
================================================================================
Course: CSE 327 (Software Engineering)
Project: MeetDoc Healthcare & Telemedicine Platform
Script: generate_diagram.py

Description:
  Generates an editable, professional, academic-styled PowerPoint presentation
  (MeetDoc_Use_Case_Diagram.pptx) containing a standard UML 2.5 Use Case Diagram.

Key Features & Specifications:
  1. Landscape 16:9 Widescreen layout (13.333" x 7.5").
  2. Exactly 3 primary actors (Patient, Doctor, Admin) outside system boundary.
  3. External supporting system (Jitsi) outside system boundary.
  4. Standard UML stick figures created from editable PowerPoint shapes & lines.
  5. System boundary labeled "MeetDoc Telemedicine Platform".
  6. 12 core use cases organized into 3 functional groups:
     - Patient: Register / Login, Browse Doctors, Book Appointment,
       Manage Appointments, Attend Video Consultation, Submit Review.
     - Doctor: Login, Manage Availability, Manage Appointments,
       Conduct Video Consultation.
     - Admin: Manage Users & Doctors, Monitor Platform & Reports.
  7. Precise UML relationships:
     - Book Appointment <<include>> Check Availability
     - Attend Video Consultation interacts with Jitsi (External System)
     - Manage Users & Doctors <<include>> Verify Doctor Credentials
     - Cancel Appointment <<extend>> Manage Appointments
  8. Every diagram element is an independently editable PowerPoint object.
================================================================================
"""

import os
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.enum.dml import MSO_LINE_DASH_STYLE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.dml.color import RGBColor
from pptx.oxml import parse_xml
from pptx.oxml.ns import nsdecls


def build_meetdoc_use_case_diagram(output_path: str):
    """Generates the UML Use Case Diagram presentation at the specified output path."""
    prs = Presentation()
    # 16:9 Landscape Widescreen layout
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)

    # Use blank slide layout
    blank_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(blank_layout)

    # --------------------------------------------------------------------------
    # Academic & Professional Color Palette
    # --------------------------------------------------------------------------
    COLOR_TITLE = RGBColor(15, 23, 42)             # Deep Slate / Navy
    COLOR_SUBTITLE = RGBColor(71, 85, 105)         # Slate 600
    COLOR_BOUNDARY_BORDER = RGBColor(51, 65, 85)   # Slate 700 (crisp boundary)
    COLOR_BOUNDARY_BG = RGBColor(255, 255, 255)    # Clean White
    COLOR_ACTOR = RGBColor(30, 41, 59)             # Slate 800 (Stick figures)
    COLOR_ASSOC_LINE = RGBColor(71, 85, 105)       # Slate 600 (Association lines)
    COLOR_REL_LINE = RGBColor(37, 99, 235)         # Blue 600 (Include/Extend arrows)
    COLOR_UC_BORDER = RGBColor(37, 99, 235)        # Blue 600 (Primary Use Cases)
    COLOR_UC_FILL = RGBColor(255, 255, 255)        # White fill for legibility
    COLOR_UC_TEXT = RGBColor(15, 23, 42)           # Slate 900
    COLOR_SEC_BORDER = RGBColor(100, 116, 139)     # Slate 500 (Factored-out UCs)
    COLOR_SEC_FILL = RGBColor(248, 250, 252)       # Soft off-white

    # --------------------------------------------------------------------------
    # 1. Slide Title & Metadata Header
    # --------------------------------------------------------------------------
    title_box = slide.shapes.add_textbox(Inches(0.8), Inches(0.18), Inches(11.733), Inches(0.68))
    tf = title_box.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0

    p0 = tf.paragraphs[0]
    p0.text = "MeetDoc Telemedicine Platform — UML Use Case Diagram"
    p0.font.name = "Arial"
    p0.font.size = Pt(17)
    p0.font.bold = True
    p0.font.color.rgb = COLOR_TITLE

    p1 = tf.add_paragraph()
    p1.text = "System Use Case Model • Standard UML 2.5 Specification • Primary Actors & Relationships"
    p1.font.name = "Arial"
    p1.font.size = Pt(9.5)
    p1.font.italic = True
    p1.font.color.rgb = COLOR_SUBTITLE

    # --------------------------------------------------------------------------
    # 2. System Boundary Rectangle
    # --------------------------------------------------------------------------
    boundary_left = Inches(2.20)
    boundary_top = Inches(0.92)
    boundary_width = Inches(8.95)
    boundary_height = Inches(6.38)

    boundary = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, boundary_left, boundary_top, boundary_width, boundary_height
    )
    boundary.fill.solid()
    boundary.fill.fore_color.rgb = COLOR_BOUNDARY_BG
    boundary.line.color.rgb = COLOR_BOUNDARY_BORDER
    boundary.line.width = Pt(1.75)

    # Top Label Tab for System Boundary
    header_tab = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        boundary_left + Inches(0.18),
        boundary_top + Inches(0.10),
        Inches(4.2),
        Inches(0.30)
    )
    header_tab.fill.solid()
    header_tab.fill.fore_color.rgb = RGBColor(241, 245, 249)
    header_tab.line.color.rgb = RGBColor(203, 213, 225)
    header_tab.line.width = Pt(1.0)
    htf = header_tab.text_frame
    htf.vertical_anchor = MSO_ANCHOR.MIDDLE
    htf.margin_left = htf.margin_right = htf.margin_top = htf.margin_bottom = Inches(0.04)
    hp = htf.paragraphs[0]
    hp.text = "SYSTEM: MeetDoc Telemedicine Platform"
    hp.font.name = "Arial"
    hp.font.size = Pt(10)
    hp.font.bold = True
    hp.font.color.rgb = RGBColor(30, 58, 138)

    # --------------------------------------------------------------------------
    # 3. Functional Groups (Light pastel grouping containers inside boundary)
    # --------------------------------------------------------------------------
    # Patient Functional Group (Left region)
    pat_group = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        Inches(2.35), Inches(1.36), Inches(4.30), Inches(5.80)
    )
    pat_group.fill.solid()
    pat_group.fill.fore_color.rgb = RGBColor(240, 247, 255)  # Light Blue tint
    pat_group.line.color.rgb = RGBColor(191, 219, 254)
    pat_group.line.width = Pt(1.0)

    ptag = slide.shapes.add_textbox(Inches(2.45), Inches(1.42), Inches(3.0), Inches(0.25))
    ptf = ptag.text_frame
    ptf.margin_left = ptf.margin_top = ptf.margin_right = ptf.margin_bottom = 0
    pp = ptf.paragraphs[0]
    pp.text = "Patient Functional Group"
    pp.font.name = "Arial"
    pp.font.size = Pt(9.5)
    pp.font.bold = True
    pp.font.color.rgb = RGBColor(29, 78, 216)

    # Doctor Functional Group (Top Right region)
    doc_group = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        Inches(6.80), Inches(1.36), Inches(4.20), Inches(2.25)
    )
    doc_group.fill.solid()
    doc_group.fill.fore_color.rgb = RGBColor(240, 253, 244)  # Light Teal/Green tint
    doc_group.line.color.rgb = RGBColor(187, 247, 208)
    doc_group.line.width = Pt(1.0)

    dtag = slide.shapes.add_textbox(Inches(6.92), Inches(1.42), Inches(3.0), Inches(0.25))
    dtf = dtag.text_frame
    dtf.margin_left = dtf.margin_top = dtf.margin_right = dtf.margin_bottom = 0
    dp = dtf.paragraphs[0]
    dp.text = "Doctor Functional Group"
    dp.font.name = "Arial"
    dp.font.size = Pt(9.5)
    dp.font.bold = True
    dp.font.color.rgb = RGBColor(4, 120, 87)

    # Admin Functional Group (Bottom Right region)
    adm_group = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        Inches(6.80), Inches(4.70), Inches(4.20), Inches(2.46)
    )
    adm_group.fill.solid()
    adm_group.fill.fore_color.rgb = RGBColor(250, 245, 255)  # Light Purple tint
    adm_group.line.color.rgb = RGBColor(233, 213, 255)
    adm_group.line.width = Pt(1.0)

    atag = slide.shapes.add_textbox(Inches(6.92), Inches(4.76), Inches(3.0), Inches(0.25))
    atf = atag.text_frame
    atf.margin_left = atf.margin_top = atf.margin_right = atf.margin_bottom = 0
    ap = atf.paragraphs[0]
    ap.text = "Admin Functional Group"
    ap.font.name = "Arial"
    ap.font.size = Pt(9.5)
    ap.font.bold = True
    ap.font.color.rgb = RGBColor(109, 40, 217)

    # --------------------------------------------------------------------------
    # Helper Functions for Diagram Elements
    # --------------------------------------------------------------------------
    def add_actor(center_x, top_y, name, stereotype=None, is_external=False):
        """Constructs a standard UML stick figure from editable shapes and lines."""
        head_d = Inches(0.38)
        head_l = center_x - head_d / 2
        head = slide.shapes.add_shape(MSO_SHAPE.OVAL, head_l, top_y, head_d, head_d)
        head.fill.solid()
        head.fill.fore_color.rgb = RGBColor(254, 243, 199) if is_external else RGBColor(241, 245, 249)
        head.line.color.rgb = COLOR_ACTOR
        head.line.width = Pt(1.75)

        neck_y = top_y + head_d
        hip_y = neck_y + Inches(0.44)
        torso = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, center_x, neck_y, center_x, hip_y)
        torso.line.color.rgb = COLOR_ACTOR
        torso.line.width = Pt(1.75)

        arm_y = neck_y + Inches(0.14)
        arm_span = Inches(0.28)
        arms = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, center_x - arm_span, arm_y, center_x + arm_span, arm_y)
        arms.line.color.rgb = COLOR_ACTOR
        arms.line.width = Pt(1.75)

        leg_len = Inches(0.44)
        leg_span = Inches(0.24)
        leg_l = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, center_x, hip_y, center_x - leg_span, hip_y + leg_len)
        leg_l.line.color.rgb = COLOR_ACTOR
        leg_l.line.width = Pt(1.75)

        leg_r = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, center_x, hip_y, center_x + leg_span, hip_y + leg_len)
        leg_r.line.color.rgb = COLOR_ACTOR
        leg_r.line.width = Pt(1.75)

        lbl_y = hip_y + leg_len + Inches(0.04)
        lbl_box = slide.shapes.add_textbox(center_x - Inches(1.1), lbl_y, Inches(2.2), Inches(0.50))
        ltf = lbl_box.text_frame
        ltf.word_wrap = True
        ltf.margin_left = ltf.margin_right = ltf.margin_top = ltf.margin_bottom = 0

        if stereotype:
            p_st = ltf.paragraphs[0]
            p_st.text = stereotype
            p_st.alignment = PP_ALIGN.CENTER
            p_st.font.name = "Arial"
            p_st.font.size = Pt(8.5)
            p_st.font.italic = True
            p_st.font.color.rgb = RGBColor(100, 116, 139)

            p_nm = ltf.add_paragraph()
            p_nm.text = name
            p_nm.alignment = PP_ALIGN.CENTER
            p_nm.font.name = "Arial"
            p_nm.font.size = Pt(11.5)
            p_nm.font.bold = True
            p_nm.font.color.rgb = COLOR_ACTOR
        else:
            p_nm = ltf.paragraphs[0]
            p_nm.text = name
            p_nm.alignment = PP_ALIGN.CENTER
            p_nm.font.name = "Arial"
            p_nm.font.size = Pt(12)
            p_nm.font.bold = True
            p_nm.font.color.rgb = COLOR_ACTOR

        return {
            "center_x": center_x,
            "torso_y": (neck_y + hip_y) / 2,
            "conn_left": center_x - arm_span,
            "conn_right": center_x + arm_span
        }

    def add_use_case(left, top, width, height, text, is_secondary=False):
        """Constructs an editable Use Case oval with centered, formatted text."""
        oval = slide.shapes.add_shape(MSO_SHAPE.OVAL, left, top, width, height)
        oval.fill.solid()
        oval.fill.fore_color.rgb = COLOR_SEC_FILL if is_secondary else COLOR_UC_FILL
        oval.line.color.rgb = COLOR_SEC_BORDER if is_secondary else COLOR_UC_BORDER
        oval.line.width = Pt(1.25 if is_secondary else 1.5)

        tf = oval.text_frame
        tf.word_wrap = True
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        tf.margin_left = tf.margin_right = Inches(0.04)
        tf.margin_top = tf.margin_bottom = Inches(0.04)

        p = tf.paragraphs[0]
        p.text = text
        p.alignment = PP_ALIGN.CENTER
        p.font.name = "Arial"
        p.font.size = Pt(9.5 if is_secondary else 10)
        p.font.bold = not is_secondary
        p.font.color.rgb = COLOR_UC_TEXT

        return {
            "left": left,
            "top": top,
            "width": width,
            "height": height,
            "center_x": left + width / 2,
            "center_y": top + height / 2,
            "edge_left": (left, top + height / 2),
            "edge_right": (left + width, top + height / 2),
            "edge_top": (left + width / 2, top),
            "edge_bottom": (left + width / 2, top + height)
        }

    def add_association(p1, p2):
        """Draws a solid line for actor-use case associations."""
        conn = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, p1[0], p1[1], p2[0], p2[1])
        conn.line.color.rgb = COLOR_ASSOC_LINE
        conn.line.width = Pt(1.5)
        return conn

    def add_relationship(p_from, p_to, rel_type, label_offset_y=Pt(-11)):
        """Draws a dashed UML arrow with open stick arrowhead and «include»/«extend» label."""
        conn = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, p_from[0], p_from[1], p_to[0], p_to[1])
        conn.line.color.rgb = COLOR_REL_LINE
        conn.line.width = Pt(1.4)
        conn.line.dash_style = MSO_LINE_DASH_STYLE.DASH

        # Add open stick arrowhead at the target end (tailEnd in drawingML)
        ln = conn._element.spPr.ln
        tail = parse_xml(f'<a:tailEnd {nsdecls("a")} type="arrow" w="med" len="med"/>')
        ln.append(tail)

        # Relationship Stereotype Label
        mid_x = (p_from[0] + p_to[0]) / 2
        mid_y = (p_from[1] + p_to[1]) / 2
        lbl_w = Inches(1.1)
        lbl_h = Inches(0.26)
        lbl = slide.shapes.add_textbox(mid_x - lbl_w / 2, mid_y + label_offset_y - lbl_h / 2, lbl_w, lbl_h)
        ltf = lbl.text_frame
        ltf.word_wrap = False
        ltf.margin_left = ltf.margin_right = ltf.margin_top = ltf.margin_bottom = 0
        lp = ltf.paragraphs[0]
        lp.text = f"«{rel_type}»"
        lp.alignment = PP_ALIGN.CENTER
        lp.font.name = "Arial"
        lp.font.size = Pt(8.5)
        lp.font.bold = True
        lp.font.italic = True
        lp.font.color.rgb = COLOR_REL_LINE
        return conn, lbl

    # --------------------------------------------------------------------------
    # 4. Construct Actors (Strictly outside the system boundary)
    # --------------------------------------------------------------------------
    # Patient Primary Actor (Left)
    patient_actor = add_actor(
        center_x=Inches(1.10),
        top_y=Inches(3.20),
        name="Patient"
    )
    p_conn = (patient_actor["conn_right"], patient_actor["torso_y"])

    # Doctor Primary Actor (Upper Right)
    doctor_actor = add_actor(
        center_x=Inches(12.20),
        top_y=Inches(1.10),
        name="Doctor"
    )
    d_conn = (doctor_actor["conn_left"], doctor_actor["torso_y"])

    # Jitsi External Supporting System Actor (Middle Right corridor)
    jitsi_actor = add_actor(
        center_x=Inches(12.20),
        top_y=Inches(3.30),
        name="Jitsi",
        stereotype="«Supporting System»",
        is_external=True
    )
    j_conn = (jitsi_actor["conn_left"], jitsi_actor["torso_y"])

    # Admin Primary Actor (Lower Right)
    admin_actor = add_actor(
        center_x=Inches(12.20),
        top_y=Inches(5.30),
        name="Admin"
    )
    a_conn = (admin_actor["conn_left"], admin_actor["torso_y"])

    # --------------------------------------------------------------------------
    # 5. Construct Use Cases
    # --------------------------------------------------------------------------
    # Patient Functional Group Use Cases:
    col1_x = Inches(2.45)
    col2_x = Inches(4.75)
    uc_w = Inches(1.75)
    uc_h = Inches(0.48)

    # 1. Register / Login
    uc_reg_login = add_use_case(col1_x, Inches(1.75), uc_w, uc_h, "Register / Login")
    # 2. Browse Doctors
    uc_browse = add_use_case(col1_x, Inches(2.45), uc_w, uc_h, "Browse Doctors")
    # 3. Book Appointment
    uc_book = add_use_case(col1_x, Inches(3.18), uc_w, uc_h, "Book Appointment")
    # Included: Check Availability
    uc_check_avail = add_use_case(col2_x, Inches(3.18), uc_w, uc_h, "Check Availability", is_secondary=True)

    # 5. Attend Video Consultation (placed at Y=3.95, aligned with Jitsi corridor)
    uc_video_pat = add_use_case(col2_x, Inches(3.95), Inches(1.80), Inches(0.52), "Attend Video\nConsultation")

    # 4. Manage Appointments
    uc_manage_app_pat = add_use_case(col1_x, Inches(5.00), uc_w, uc_h, "Manage\nAppointments")
    # Extending: Cancel Appointment
    uc_cancel = add_use_case(col2_x, Inches(5.00), uc_w, uc_h, "Cancel Appointment", is_secondary=True)

    # 6. Submit Review
    uc_review = add_use_case(col1_x, Inches(6.15), uc_w, uc_h, "Submit Review")

    # Doctor Functional Group Use Cases:
    doc_uc_w = Inches(2.25)
    doc_uc_h = Inches(0.46)
    doc_col_x = Inches(7.75)

    # 7. Login
    uc_doc_login = add_use_case(doc_col_x, Inches(1.48), doc_uc_w, doc_uc_h, "Login")
    # 8. Manage Availability
    uc_doc_avail = add_use_case(doc_col_x, Inches(2.00), doc_uc_w, doc_uc_h, "Manage Availability")
    # 9. Manage Appointments
    uc_doc_app = add_use_case(doc_col_x, Inches(2.52), doc_uc_w, doc_uc_h, "Manage Appointments")
    # 10. Conduct Video Consultation
    uc_doc_video = add_use_case(doc_col_x, Inches(3.04), doc_uc_w, doc_uc_h, "Conduct Video\nConsultation")

    # Admin Functional Group Use Cases:
    adm_col1_x = Inches(6.95)
    adm_col2_x = Inches(9.10)
    adm_w1 = Inches(1.75)
    adm_w2 = Inches(1.75)
    adm_h = Inches(0.50)

    # Included: Verify Doctor Credentials
    uc_verify_cred = add_use_case(adm_col1_x, Inches(4.95), adm_w1, adm_h, "Verify Doctor\nCredentials", is_secondary=True)
    # 11. Manage Users & Doctors
    uc_manage_users = add_use_case(adm_col2_x, Inches(4.95), adm_w2, adm_h, "Manage Users\n& Doctors")
    # 12. Monitor Platform & Reports
    uc_monitor = add_use_case(adm_col2_x, Inches(6.15), adm_w2, adm_h, "Monitor Platform\n& Reports")

    # Compact UML Notation Key Box (in Admin Functional Group, left column)
    legend_box = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        Inches(6.95), Inches(5.82), Inches(1.85), Inches(1.15)
    )
    legend_box.fill.solid()
    legend_box.fill.fore_color.rgb = RGBColor(255, 255, 255)
    legend_box.line.color.rgb = RGBColor(203, 213, 225)
    legend_box.line.width = Pt(1.0)

    ltf = legend_box.text_frame
    ltf.word_wrap = True
    ltf.margin_left = ltf.margin_right = ltf.margin_top = ltf.margin_bottom = Inches(0.04)
    lp0 = ltf.paragraphs[0]
    lp0.text = "UML Notation Key:"
    lp0.font.name = "Arial"
    lp0.font.size = Pt(8.5)
    lp0.font.bold = True
    lp0.font.color.rgb = COLOR_TITLE

    lp1 = ltf.add_paragraph()
    lp1.text = "──  Solid Line : Association"
    lp1.font.name = "Arial"
    lp1.font.size = Pt(7.5)
    lp1.font.color.rgb = COLOR_SUBTITLE

    lp2 = ltf.add_paragraph()
    lp2.text = "- - ▷ Dashed Arrow : «include» / «extend»"
    lp2.font.name = "Arial"
    lp2.font.size = Pt(7.5)
    lp2.font.color.rgb = COLOR_SUBTITLE

    lp3 = ltf.add_paragraph()
    lp3.text = "[  ] System Boundary  |  ( ) Use Case"
    lp3.font.name = "Arial"
    lp3.font.size = Pt(7.5)
    lp3.font.color.rgb = COLOR_SUBTITLE

    # --------------------------------------------------------------------------
    # 6. UML Associations & Relationships
    # --------------------------------------------------------------------------
    # Patient Associations (Solid Lines)
    add_association(p_conn, uc_reg_login["edge_left"])
    add_association(p_conn, uc_browse["edge_left"])
    add_association(p_conn, uc_book["edge_left"])
    add_association(p_conn, uc_video_pat["edge_left"])
    add_association(p_conn, uc_manage_app_pat["edge_left"])
    add_association(p_conn, uc_review["edge_left"])

    # Doctor Associations (Solid Lines)
    add_association(d_conn, uc_doc_login["edge_right"])
    add_association(d_conn, uc_doc_avail["edge_right"])
    add_association(d_conn, uc_doc_app["edge_right"])
    add_association(d_conn, uc_doc_video["edge_right"])

    # Admin Associations (Solid Lines)
    add_association(a_conn, uc_manage_users["edge_right"])
    add_association(a_conn, uc_monitor["edge_right"])

    # External System Association: Attend Video Consultation <--> Jitsi
    add_association(uc_video_pat["edge_right"], j_conn)

    # 1. Book Appointment <<include>> Check Availability
    # Points from Base UC (Book Appointment) to Included UC (Check Availability)
    add_relationship(
        uc_book["edge_right"],
        uc_check_avail["edge_left"],
        rel_type="include",
        label_offset_y=Pt(-11)
    )

    # 2. Cancel Appointment <<extend>> Manage Appointments
    # Points from Extending UC (Cancel Appointment) to Base UC (Manage Appointments)
    add_relationship(
        uc_cancel["edge_left"],
        uc_manage_app_pat["edge_right"],
        rel_type="extend",
        label_offset_y=Pt(-11)
    )

    # 3. Manage Users & Doctors <<include>> Verify Doctor Credentials
    # Points from Base UC (Manage Users & Doctors) to Included UC (Verify Credentials)
    add_relationship(
        uc_manage_users["edge_left"],
        uc_verify_cred["edge_right"],
        rel_type="include",
        label_offset_y=Pt(-11)
    )

    # Ensure output directory exists and save presentation
    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    prs.save(output_path)
    print(f"Presentation saved successfully to: {output_path}")


if __name__ == "__main__":
    out_dir = r"c:\Users\User\Desktop\Pendrive 2\project cse327\meetdoc1\diagrams"
    pptx_filename = "MeetDoc_Use_Case_Diagram.pptx"
    target_path = os.path.join(out_dir, pptx_filename)
    build_meetdoc_use_case_diagram(target_path)

    # Also save a copy to 'output/' folder for convenience
    output_backup_path = os.path.join(r"c:\Users\User\Desktop\Pendrive 2\project cse327\meetdoc1\output", pptx_filename)
    build_meetdoc_use_case_diagram(output_backup_path)

