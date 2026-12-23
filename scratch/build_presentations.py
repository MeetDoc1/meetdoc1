import os
from PIL import Image
import pptx
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

# Color Palette
COLOR_BG = RGBColor(255, 255, 255)            # Pure White
COLOR_NAVY = RGBColor(15, 23, 42)             # Slate 900
COLOR_TEAL = RGBColor(13, 148, 136)           # Teal 600
COLOR_SLATE = RGBColor(51, 65, 85)            # Slate 700
COLOR_MUTED = RGBColor(100, 116, 139)         # Slate 500
COLOR_CARD_BG = RGBColor(248, 250, 252)       # Slate 50
COLOR_BORDER = RGBColor(226, 232, 240)        # Slate 200
COLOR_RED = RGBColor(239, 68, 68)             # Red 500
COLOR_RED_BORDER = RGBColor(255, 0, 0)        # Pure Red
COLOR_WHITE = RGBColor(255, 255, 255)         # White
COLOR_DARK_HERO = RGBColor(15, 23, 42)        # Slate 900

FONT_NAME = "Segoe UI"


def create_title_slide(prs, title, subtitle, platform_badge):
    blank_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(blank_layout)

    # Background
    bg = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, Inches(13.333), Inches(7.5))
    bg.fill.solid()
    bg.fill.fore_color.rgb = RGBColor(248, 250, 252)
    bg.line.fill.background()

    # Top accent bar
    top_bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, Inches(13.333), Inches(0.12))
    top_bar.fill.solid()
    top_bar.fill.fore_color.rgb = COLOR_TEAL
    top_bar.line.fill.background()

    # Main Card
    main_card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), Inches(0.6), Inches(11.733), Inches(6.3))
    main_card.fill.solid()
    main_card.fill.fore_color.rgb = COLOR_WHITE
    main_card.line.color.rgb = COLOR_BORDER
    main_card.line.width = Pt(1.5)

    # Platform Chip Badge
    chip = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(1.3), Inches(1.0), Inches(3.2), Inches(0.42))
    chip.fill.solid()
    chip.fill.fore_color.rgb = RGBColor(240, 253, 250)
    chip.line.color.rgb = COLOR_TEAL
    chip.line.width = Pt(1)
    tf_chip = chip.text_frame
    tf_chip.vertical_anchor = MSO_ANCHOR.MIDDLE
    p_chip = tf_chip.paragraphs[0]
    p_chip.text = platform_badge.upper()
    p_chip.font.name = FONT_NAME
    p_chip.font.size = Pt(11)
    p_chip.font.bold = True
    p_chip.font.color.rgb = COLOR_TEAL
    p_chip.alignment = PP_ALIGN.CENTER

    # Project Title Box
    title_box = slide.shapes.add_textbox(Inches(1.2), Inches(1.55), Inches(10.9), Inches(1.8))
    tf = title_box.text_frame
    tf.word_wrap = True
    
    p1 = tf.paragraphs[0]
    p1.text = title
    p1.font.name = FONT_NAME
    p1.font.size = Pt(32)
    p1.font.bold = True
    p1.font.color.rgb = COLOR_NAVY
    p1.space_after = Pt(8)

    p2 = tf.add_paragraph()
    p2.text = subtitle
    p2.font.name = FONT_NAME
    p2.font.size = Pt(17)
    p2.font.color.rgb = COLOR_MUTED

    # Divider line
    div = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(1.3), Inches(3.5), Inches(10.7), Inches(0.02))
    div.fill.solid()
    div.fill.fore_color.rgb = COLOR_BORDER
    div.line.fill.background()

    # Academic Meta Card Left (Course & Instructor)
    c1 = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(1.3), Inches(3.8), Inches(5.1), Inches(2.6))
    c1.fill.solid()
    c1.fill.fore_color.rgb = COLOR_CARD_BG
    c1.line.color.rgb = COLOR_BORDER
    c1.line.width = Pt(1)

    tf_c1 = c1.text_frame
    tf_c1.word_wrap = True
    tf_c1.margin_left = Inches(0.3)
    tf_c1.margin_top = Inches(0.25)
    
    p = tf_c1.paragraphs[0]
    p.text = "ACADEMIC INFORMATION"
    p.font.name = FONT_NAME
    p.font.size = Pt(11)
    p.font.bold = True
    p.font.color.rgb = COLOR_TEAL
    p.space_after = Pt(8)

    p = tf_c1.add_paragraph()
    p.text = "Course: CSE327: Software Engineering (Section 4)"
    p.font.name = FONT_NAME
    p.font.size = Pt(13)
    p.font.bold = True
    p.font.color.rgb = COLOR_NAVY
    p.space_after = Pt(6)

    p = tf_c1.add_paragraph()
    p.text = "Instructor: Intisar Tahmid Naheen (ITN)"
    p.font.name = FONT_NAME
    p.font.size = Pt(13)
    p.font.bold = True
    p.font.color.rgb = COLOR_NAVY
    p.space_after = Pt(6)

    p = tf_c1.add_paragraph()
    p.text = "North South University\nDepartment of Electrical & Computer Engineering"
    p.font.name = FONT_NAME
    p.font.size = Pt(11)
    p.font.color.rgb = COLOR_MUTED

    # Academic Meta Card Right (Team Members)
    c2 = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(6.7), Inches(3.8), Inches(5.3), Inches(2.6))
    c2.fill.solid()
    c2.fill.fore_color.rgb = COLOR_CARD_BG
    c2.line.color.rgb = COLOR_BORDER
    c2.line.width = Pt(1)

    tf_c2 = c2.text_frame
    tf_c2.word_wrap = True
    tf_c2.margin_left = Inches(0.3)
    tf_c2.margin_top = Inches(0.25)

    p = tf_c2.paragraphs[0]
    p.text = "PROJECT TEAM MEMBERS"
    p.font.name = FONT_NAME
    p.font.size = Pt(11)
    p.font.bold = True
    p.font.color.rgb = COLOR_TEAL
    p.space_after = Pt(8)

    members = [
        ("Dewan Najmus Saqib", "2421129042"),
        ("Kamrul Hasan", "2411354642"),
        ("Mahin Ahmad", "2413417042")
    ]
    for name, student_id in members:
        p = tf_c2.add_paragraph()
        p.text = f"•  {name}  (ID: {student_id})"
        p.font.name = FONT_NAME
        p.font.size = Pt(13)
        p.font.bold = True
        p.font.color.rgb = COLOR_NAVY
        p.space_after = Pt(4)


def add_slide_header(slide, category_tag, slide_title, slide_subtitle):
    # Top accent bar
    top_bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, Inches(13.333), Inches(0.06))
    top_bar.fill.solid()
    top_bar.fill.fore_color.rgb = COLOR_TEAL
    top_bar.line.fill.background()

    # Header Textbox
    header_box = slide.shapes.add_textbox(Inches(0.8), Inches(0.28), Inches(11.733), Inches(0.95))
    tf = header_box.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0

    p_tag = tf.paragraphs[0]
    p_tag.text = category_tag.upper()
    p_tag.font.name = FONT_NAME
    p_tag.font.size = Pt(10)
    p_tag.font.bold = True
    p_tag.font.color.rgb = COLOR_TEAL
    p_tag.space_after = Pt(2)

    p_title = tf.add_paragraph()
    p_title.text = slide_title
    p_title.font.name = FONT_NAME
    p_title.font.size = Pt(22)
    p_title.font.bold = True
    p_title.font.color.rgb = COLOR_NAVY
    p_title.space_after = Pt(2)

    p_sub = tf.add_paragraph()
    p_sub.text = slide_subtitle
    p_sub.font.name = FONT_NAME
    p_sub.font.size = Pt(12)
    p_sub.font.color.rgb = COLOR_MUTED

    # Header bottom rule
    rule = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.8), Inches(1.28), Inches(11.733), Inches(0.015))
    rule.fill.solid()
    rule.fill.fore_color.rgb = COLOR_BORDER
    rule.line.fill.background()


def add_web_slide(prs, category_tag, title, subtitle, image_filename, annotations, is_wide_banner=False):
    blank_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(blank_layout)
    add_slide_header(slide, category_tag, title, subtitle)

    img_path = os.path.join('scratch/extracted_images', image_filename)
    with Image.open(img_path) as img:
        orig_w, orig_h = img.size
    aspect = orig_w / orig_h

    if is_wide_banner:
        # Wide banner format (e.g. Header bar): Image on top, explanations in 2 columns below
        max_w = Inches(11.733)
        max_h = Inches(1.6)
        scale = min(max_w / orig_w, max_h / orig_h)
        calc_w = Inches(orig_w * scale)
        calc_h = Inches(orig_h * scale)
        img_left = Inches(0.8) + (max_w - calc_w) / 2
        img_top = Inches(1.55)

        # Image border card
        border_box = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, img_left - Inches(0.04), img_top - Inches(0.04), calc_w + Inches(0.08), calc_h + Inches(0.08))
        border_box.fill.solid()
        border_box.fill.fore_color.rgb = COLOR_WHITE
        border_box.line.color.rgb = COLOR_BORDER
        border_box.line.width = Pt(1)

        pic = slide.shapes.add_picture(img_path, img_left, img_top, width=calc_w, height=calc_h)

        # Explanations below in cards
        card_w = Inches(5.7)
        card_h = Inches(3.6)
        card_top = Inches(3.4)

        for i, ann in enumerate(annotations):
            col_left = Inches(0.8) if i == 0 else Inches(6.833)
            card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, col_left, card_top, card_w, card_h)
            card.fill.solid()
            card.fill.fore_color.rgb = COLOR_CARD_BG
            card.line.color.rgb = COLOR_BORDER
            card.line.width = Pt(1)

            # Badge inside card
            badge = slide.shapes.add_shape(MSO_SHAPE.OVAL, col_left + Inches(0.35), card_top + Inches(0.4), Inches(0.42), Inches(0.42))
            badge.fill.solid()
            badge.fill.fore_color.rgb = COLOR_RED
            badge.line.color.rgb = COLOR_WHITE
            badge.line.width = Pt(1.5)
            tf_b = badge.text_frame
            tf_b.vertical_anchor = MSO_ANCHOR.MIDDLE
            p_b = tf_b.paragraphs[0]
            p_b.text = str(ann['badge'])
            p_b.font.name = FONT_NAME
            p_b.font.size = Pt(12)
            p_b.font.bold = True
            p_b.font.color.rgb = COLOR_WHITE
            p_b.alignment = PP_ALIGN.CENTER

            # Text inside card
            tb = slide.shapes.add_textbox(col_left + Inches(0.9), card_top + Inches(0.35), card_w - Inches(1.2), card_h - Inches(0.6))
            tf = tb.text_frame
            tf.word_wrap = True
            tf.margin_left = tf.margin_top = 0
            
            p_head = tf.paragraphs[0]
            p_head.text = ann['title']
            p_head.font.name = FONT_NAME
            p_head.font.size = Pt(16)
            p_head.font.bold = True
            p_head.font.color.rgb = COLOR_NAVY
            p_head.space_after = Pt(8)

            p_desc = tf.add_paragraph()
            p_desc.text = ann['desc']
            p_desc.font.name = FONT_NAME
            p_desc.font.size = Pt(13)
            p_desc.font.color.rgb = COLOR_SLATE
            p_desc.space_after = Pt(8)

            if 'details' in ann and ann['details']:
                p_det = tf.add_paragraph()
                p_det.text = ann['details']
                p_det.font.name = FONT_NAME
                p_det.font.size = Pt(12)
                p_det.font.color.rgb = COLOR_MUTED

            # Add Red Highlight Box on screenshot
            rx = img_left + Inches(ann['rel_x'] * (calc_w / Inches(1)))
            ry = img_top + Inches(ann['rel_y'] * (calc_h / Inches(1)))
            rw = Inches(ann['rel_w'] * (calc_w / Inches(1)))
            rh = Inches(ann['rel_h'] * (calc_h / Inches(1)))

            box = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, rx, ry, rw, rh)
            box.fill.background()
            box.line.color.rgb = COLOR_RED_BORDER
            box.line.width = Pt(3.5)

            # Badge on screenshot
            pic_badge = slide.shapes.add_shape(MSO_SHAPE.OVAL, rx - Inches(0.16), ry - Inches(0.16), Inches(0.36), Inches(0.36))
            pic_badge.fill.solid()
            pic_badge.fill.fore_color.rgb = COLOR_RED
            pic_badge.line.color.rgb = COLOR_WHITE
            pic_badge.line.width = Pt(1.5)
            tf_pb = pic_badge.text_frame
            tf_pb.vertical_anchor = MSO_ANCHOR.MIDDLE
            p_pb = tf_pb.paragraphs[0]
            p_pb.text = str(ann['badge'])
            p_pb.font.name = FONT_NAME
            p_pb.font.size = Pt(11)
            p_pb.font.bold = True
            p_pb.font.color.rgb = COLOR_WHITE
            p_pb.alignment = PP_ALIGN.CENTER

    else:
        # Standard landscape screenshot: Left side image (approx 8.0" wide), Right side explanation panel (approx 3.7" wide)
        max_w = Inches(8.0)
        max_h = Inches(5.6)
        scale = min(max_w / orig_w, max_h / orig_h)
        calc_w = Inches(orig_w * scale)
        calc_h = Inches(orig_h * scale)

        img_left = Inches(0.8)
        img_top = Inches(1.45) + (max_h - calc_h) / 2

        # Background card behind picture for a polished frame
        border_box = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, img_left - Inches(0.04), img_top - Inches(0.04), calc_w + Inches(0.08), calc_h + Inches(0.08))
        border_box.fill.solid()
        border_box.fill.fore_color.rgb = COLOR_WHITE
        border_box.line.color.rgb = COLOR_BORDER
        border_box.line.width = Pt(1)

        pic = slide.shapes.add_picture(img_path, img_left, img_top, width=calc_w, height=calc_h)

        # Right Panel for explanations
        panel_left = Inches(9.1)
        panel_top = Inches(1.45)
        panel_w = Inches(3.433)
        panel_h = Inches(5.6)

        num_ann = len(annotations)
        spacing = Inches(0.18)
        total_spacing = spacing * (num_ann - 1)
        item_h = (panel_h - total_spacing) / num_ann

        for i, ann in enumerate(annotations):
            card_y = panel_top + i * (item_h + spacing)
            card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, panel_left, card_y, panel_w, item_h)
            card.fill.solid()
            card.fill.fore_color.rgb = COLOR_CARD_BG
            card.line.color.rgb = COLOR_BORDER
            card.line.width = Pt(1)

            # Badge inside card
            badge = slide.shapes.add_shape(MSO_SHAPE.OVAL, panel_left + Inches(0.25), card_y + Inches(0.25), Inches(0.38), Inches(0.38))
            badge.fill.solid()
            badge.fill.fore_color.rgb = COLOR_RED
            badge.line.color.rgb = COLOR_WHITE
            badge.line.width = Pt(1.5)
            tf_b = badge.text_frame
            tf_b.vertical_anchor = MSO_ANCHOR.MIDDLE
            p_b = tf_b.paragraphs[0]
            p_b.text = str(ann['badge'])
            p_b.font.name = FONT_NAME
            p_b.font.size = Pt(11)
            p_b.font.bold = True
            p_b.font.color.rgb = COLOR_WHITE
            p_b.alignment = PP_ALIGN.CENTER

            # Text inside card
            tb = slide.shapes.add_textbox(panel_left + Inches(0.72), card_y + Inches(0.2), panel_w - Inches(0.9), item_h - Inches(0.35))
            tf = tb.text_frame
            tf.word_wrap = True
            tf.margin_left = tf.margin_top = 0

            p_head = tf.paragraphs[0]
            p_head.text = ann['title']
            p_head.font.name = FONT_NAME
            p_head.font.size = Pt(14)
            p_head.font.bold = True
            p_head.font.color.rgb = COLOR_NAVY
            p_head.space_after = Pt(4)

            p_desc = tf.add_paragraph()
            p_desc.text = ann['desc']
            p_desc.font.name = FONT_NAME
            p_desc.font.size = Pt(12)
            p_desc.font.color.rgb = COLOR_SLATE
            p_desc.space_after = Pt(4)

            if 'details' in ann and ann['details']:
                p_det = tf.add_paragraph()
                p_det.text = ann['details']
                p_det.font.name = FONT_NAME
                p_det.font.size = Pt(11)
                p_det.font.color.rgb = COLOR_MUTED

            # Add Red Highlight Box on screenshot
            rx = img_left + Inches(ann['rel_x'] * (calc_w / Inches(1)))
            ry = img_top + Inches(ann['rel_y'] * (calc_h / Inches(1)))
            rw = Inches(ann['rel_w'] * (calc_w / Inches(1)))
            rh = Inches(ann['rel_h'] * (calc_h / Inches(1)))

            box = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, rx, ry, rw, rh)
            box.fill.background()
            box.line.color.rgb = COLOR_RED_BORDER
            box.line.width = Pt(3.5)

            # Badge on screenshot
            pic_badge = slide.shapes.add_shape(MSO_SHAPE.OVAL, rx - Inches(0.15), ry - Inches(0.15), Inches(0.34), Inches(0.34))
            pic_badge.fill.solid()
            pic_badge.fill.fore_color.rgb = COLOR_RED
            pic_badge.line.color.rgb = COLOR_WHITE
            pic_badge.line.width = Pt(1.5)
            tf_pb = pic_badge.text_frame
            tf_pb.vertical_anchor = MSO_ANCHOR.MIDDLE
            p_pb = tf_pb.paragraphs[0]
            p_pb.text = str(ann['badge'])
            p_pb.font.name = FONT_NAME
            p_pb.font.size = Pt(11)
            p_pb.font.bold = True
            p_pb.font.color.rgb = COLOR_WHITE
            p_pb.alignment = PP_ALIGN.CENTER


def add_mobile_slide(prs, category_tag, title, subtitle, image_filename, annotations):
    blank_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(blank_layout)
    add_slide_header(slide, category_tag, title, subtitle)

    img_path = os.path.join('scratch/extracted_images', image_filename)
    with Image.open(img_path) as img:
        orig_w, orig_h = img.size
    aspect = orig_w / orig_h

    # Mobile portrait screenshot: Left side (width ~ 2.4", height ~ 5.6")
    max_w = Inches(2.7)
    max_h = Inches(5.6)
    scale = min(max_w / orig_w, max_h / orig_h)
    calc_w = Inches(orig_w * scale)
    calc_h = Inches(orig_h * scale)

    img_left = Inches(1.3)
    img_top = Inches(1.45) + (max_h - calc_h) / 2

    # Phone outline / border
    phone_card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, img_left - Inches(0.06), img_top - Inches(0.06), calc_w + Inches(0.12), calc_h + Inches(0.12))
    phone_card.fill.solid()
    phone_card.fill.fore_color.rgb = COLOR_NAVY
    phone_card.line.color.rgb = COLOR_BORDER
    phone_card.line.width = Pt(1)

    pic = slide.shapes.add_picture(img_path, img_left, img_top, width=calc_w, height=calc_h)

    # Explanations panel on the right (Width ~ 7.8")
    panel_left = Inches(4.5)
    panel_top = Inches(1.45)
    panel_w = Inches(8.0)
    panel_h = Inches(5.6)

    num_ann = len(annotations)
    spacing = Inches(0.22)
    total_spacing = spacing * (num_ann - 1)
    item_h = (panel_h - total_spacing) / num_ann

    for i, ann in enumerate(annotations):
        card_y = panel_top + i * (item_h + spacing)
        card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, panel_left, card_y, panel_w, item_h)
        card.fill.solid()
        card.fill.fore_color.rgb = COLOR_CARD_BG
        card.line.color.rgb = COLOR_BORDER
        card.line.width = Pt(1)

        # Badge inside card
        badge = slide.shapes.add_shape(MSO_SHAPE.OVAL, panel_left + Inches(0.3), card_y + Inches(0.3), Inches(0.42), Inches(0.42))
        badge.fill.solid()
        badge.fill.fore_color.rgb = COLOR_RED
        badge.line.color.rgb = COLOR_WHITE
        badge.line.width = Pt(1.5)
        tf_b = badge.text_frame
        tf_b.vertical_anchor = MSO_ANCHOR.MIDDLE
        p_b = tf_b.paragraphs[0]
        p_b.text = str(ann['badge'])
        p_b.font.name = FONT_NAME
        p_b.font.size = Pt(12)
        p_b.font.bold = True
        p_b.font.color.rgb = COLOR_WHITE
        p_b.alignment = PP_ALIGN.CENTER

        # Text inside card
        tb = slide.shapes.add_textbox(panel_left + Inches(0.9), card_y + Inches(0.25), panel_w - Inches(1.2), item_h - Inches(0.4))
        tf = tb.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_top = 0

        p_head = tf.paragraphs[0]
        p_head.text = ann['title']
        p_head.font.name = FONT_NAME
        p_head.font.size = Pt(16)
        p_head.font.bold = True
        p_head.font.color.rgb = COLOR_NAVY
        p_head.space_after = Pt(6)

        p_desc = tf.add_paragraph()
        p_desc.text = ann['desc']
        p_desc.font.name = FONT_NAME
        p_desc.font.size = Pt(13)
        p_desc.font.color.rgb = COLOR_SLATE
        p_desc.space_after = Pt(4)

        if 'details' in ann and ann['details']:
            p_det = tf.add_paragraph()
            p_det.text = ann['details']
            p_det.font.name = FONT_NAME
            p_det.font.size = Pt(12)
            p_det.font.color.rgb = COLOR_MUTED

        # Add Red Highlight Box on screenshot
        rx = img_left + Inches(ann['rel_x'] * (calc_w / Inches(1)))
        ry = img_top + Inches(ann['rel_y'] * (calc_h / Inches(1)))
        rw = Inches(ann['rel_w'] * (calc_w / Inches(1)))
        rh = Inches(ann['rel_h'] * (calc_h / Inches(1)))

        box = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, rx, ry, rw, rh)
        box.fill.background()
        box.line.color.rgb = COLOR_RED_BORDER
        box.line.width = Pt(3.5)

        # Badge on screenshot
        pic_badge = slide.shapes.add_shape(MSO_SHAPE.OVAL, rx - Inches(0.14), ry - Inches(0.14), Inches(0.32), Inches(0.32))
        pic_badge.fill.solid()
        pic_badge.fill.fore_color.rgb = COLOR_RED
        pic_badge.line.color.rgb = COLOR_WHITE
        pic_badge.line.width = Pt(1.5)
        tf_pb = pic_badge.text_frame
        tf_pb.vertical_anchor = MSO_ANCHOR.MIDDLE
        p_pb = tf_pb.paragraphs[0]
        p_pb.text = str(ann['badge'])
        p_pb.font.name = FONT_NAME
        p_pb.font.size = Pt(10)
        p_pb.font.bold = True
        p_pb.font.color.rgb = COLOR_WHITE
        p_pb.alignment = PP_ALIGN.CENTER


def generate_web_presentation():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)

    # Slide 1: Title Slide
    create_title_slide(
        prs,
        title="MeetDoc – Telehealth & AI Consultation Platform",
        subtitle="Web Application User Interface & Functional Architecture Walkthrough",
        platform_badge="Web Platform Edition"
    )

    # Slide 2: Landing Page - Hero & Navigation
    add_web_slide(
        prs,
        category_tag="Landing Page • Public Portal",
        title="Home Page: Hero Section & Primary Navigation",
        subtitle="Global header navigation and prominent medical service discovery triggers.",
        image_filename="slide_1_img_1_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Top Global Navigation Menu",
                "desc": "Enables visitors to navigate seamlessly between the home overview, doctor directory, platform workflow guide, and knowledge base.",
                "details": "Provides persistent routing across Home, Find Doctors, How It Works, About Us, and FAQ.",
                "rel_x": 0.28, "rel_y": 0.015, "rel_w": 0.70, "rel_h": 0.22
            },
            {
                "badge": 2,
                "title": "Direct Doctor & Specialty Search Bar",
                "desc": "Allows patients to immediately search certified doctors by name, specialty, or condition directly from the hero section.",
                "details": "Includes instant category chips (Cardiology, Pediatrics, General Medicine) for quick access.",
                "rel_x": 0.06, "rel_y": 0.50, "rel_w": 0.58, "rel_h": 0.32
            }
        ]
    )

    # Slide 3: Landing Page - Header Controls
    add_web_slide(
        prs,
        category_tag="Landing Page • Global Controls",
        title="Home Page: Header Controls, Localization & Access",
        subtitle="Language switcher, visual dark mode toggle, and multi-role authentication portals.",
        image_filename="slide_1_img_7_image.png",
        is_wide_banner=True,
        annotations=[
            {
                "badge": 1,
                "title": "Localization & Dark Mode Switch",
                "desc": "Allows patients to switch between English and Bengali, as well as toggle between light and dark visual themes with a single click.",
                "details": "Ensures accessibility and comfortable viewing across desktop, tablet, and varied lighting environments.",
                "rel_x": 0.65, "rel_y": 0.08, "rel_w": 0.17, "rel_h": 0.84
            },
            {
                "badge": 2,
                "title": "Multi-Persona Authentication Gateway",
                "desc": "Directs patients, doctors, and administrators to secure login or new patient registration dashboards.",
                "details": "Features distinct pathways for registered users to access their respective specialized workspaces.",
                "rel_x": 0.83, "rel_y": 0.08, "rel_w": 0.16, "rel_h": 0.84
            }
        ]
    )

    # Slide 4: Find Doctors Directory
    add_web_slide(
        prs,
        category_tag="Patient Portal • Provider Directory",
        title="Find Doctors Directory & Advanced Specialty Filtering",
        subtitle="Comprehensive medical practitioner registry with multi-criteria dynamic filtering.",
        image_filename="slide_1_img_12_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Multi-Criteria Specialty Filter",
                "desc": "Enables patients to filter doctors dynamically by medical specialty, availability, fee, and clinical rating.",
                "details": "Includes specialty dropdown matching all registered categories (e.g., Cardiology, Gastroenterology, Family Medicine).",
                "rel_x": 0.04, "rel_y": 0.16, "rel_w": 0.92, "rel_h": 0.18
            },
            {
                "badge": 2,
                "title": "Doctor Credentials & Instant Booking CTA",
                "desc": "Displays verified doctor credentials, consultation fees, and direct booking triggers to select available time slots.",
                "details": "Clicking 'Book Appointment' launches the dedicated date and 30-minute consultation slot picker.",
                "rel_x": 0.04, "rel_y": 0.38, "rel_w": 0.92, "rel_h": 0.58
            }
        ]
    )

    # Slide 5: How It Works
    add_web_slide(
        prs,
        category_tag="Landing Page • Educational Workflow",
        title="Platform Workflow: 'How It Works' Patient Guide",
        subtitle="Visual step-by-step guidance outlining the entire digital telemedicine consultation lifecycle.",
        image_filename="slide_2_img_4_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Four-Step Telehealth Journey",
                "desc": "Visualizes the complete consultation lifecycle from specialist discovery and slot reservation to video call and digital e-prescription receipt.",
                "details": "Steps: 1) Find Specialist, 2) Book 30-Min Slot, 3) Join Secure Video Call, 4) Receive Digital Prescription.",
                "rel_x": 0.05, "rel_y": 0.28, "rel_w": 0.90, "rel_h": 0.68
            }
        ]
    )

    # Slide 6: About Us
    add_web_slide(
        prs,
        category_tag="Landing Page • Organization",
        title="About Us: Mission, Vision & Healthcare Standards",
        subtitle="Institutional governance, clinical values, and technological mission statement.",
        image_filename="slide_2_img_6_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Vision Statement & Core Clinical Values",
                "desc": "Communicates MeetDoc's commitment to accessible telehealth, certified medical practitioners, and patient data privacy.",
                "details": "Highlighting ethical telemedicine governance, end-to-end encrypted video, and continuous platform auditing.",
                "rel_x": 0.06, "rel_y": 0.25, "rel_w": 0.88, "rel_h": 0.70
            }
        ]
    )

    # Slide 7: FAQ Page
    add_web_slide(
        prs,
        category_tag="Patient Portal • Support & Assistance",
        title="Knowledge Base & Frequently Asked Questions (FAQ)",
        subtitle="Instant self-service support portal addressing technical, medical, and appointment inquiries.",
        image_filename="slide_3_img_4_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Interactive Keyword Search & Accordions",
                "desc": "Provides an interactive keyword search and categorized expandable accordions answering frequent inquiries regarding appointments, payments, and video calls.",
                "details": "Categorized into General, Appointments, Consultations, and Privacy for intuitive self-service troubleshooting.",
                "rel_x": 0.08, "rel_y": 0.20, "rel_w": 0.84, "rel_h": 0.76
            }
        ]
    )

    # Slide 8: Cura AI Assistant
    add_web_slide(
        prs,
        category_tag="Patient Portal • Clinical AI Triage",
        title="Cura AI Assistant: Symptom Checker & Doctor Routing",
        subtitle="FastAPI and LangChain RAG-powered clinical chatbot providing condition overviews and doctor matching.",
        image_filename="slide_3_img_5_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Natural Language Symptom Input",
                "desc": "Allows patients to describe health symptoms conversationally to receive concise clinical condition overviews.",
                "details": "Delivers 2–4 sentence non-prescriptive medical overviews grounded in verified medical textbook retrieval.",
                "rel_x": 0.01, "rel_y": 0.78, "rel_w": 0.80, "rel_h": 0.20
            },
            {
                "badge": 2,
                "title": "Doctor Matching & Specialty Referral",
                "desc": "Recommends appropriate medical specialists and directly presents matching verified MeetDoc doctors ready for consultation.",
                "details": "Direct 'View Doctors' button automatically filters the Find Doctors directory to the recommended specialty.",
                "rel_x": 0.03, "rel_y": 0.28, "rel_w": 0.80, "rel_h": 0.46
            }
        ]
    )

    # Slide 9: Patient Appointments
    add_web_slide(
        prs,
        category_tag="Patient Portal • Consultation Hub",
        title="Patient Appointments: Lifecycle & Telehealth Access",
        subtitle="Complete ledger of upcoming, completed, and cancelled consultation sessions.",
        image_filename="slide_4_img_4_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Appointment Lifecycle Status Tabs",
                "desc": "Categorizes patient consultations into pending, upcoming, completed, and cancelled states for easy review.",
                "details": "Enables instant sorting and status tracking across all scheduled telemedicine encounters.",
                "rel_x": 0.02, "rel_y": 0.02, "rel_w": 0.52, "rel_h": 0.26
            },
            {
                "badge": 2,
                "title": "Consultation Action & Live Video Entry",
                "desc": "Provides real-time countdowns, one-click Jitsi video consultation launch, and appointment rescheduling controls.",
                "details": "Includes doctor credentials, scheduled time interval, and direct entry into encrypted video rooms.",
                "rel_x": 0.02, "rel_y": 0.32, "rel_w": 0.96, "rel_h": 0.64
            }
        ]
    )

    # Slide 10: Notifications Center
    add_web_slide(
        prs,
        category_tag="Patient Portal • Alerts & Communication",
        title="Notification Center: Real-Time Telehealth Updates",
        subtitle="Automated alerts for booking confirmations, schedule changes, and e-prescriptions.",
        image_filename="slide_4_img_8_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Automated Clinical Alert Stream",
                "desc": "Dispatches timely push notifications for appointment confirmations, doctor schedule adjustments, and newly issued digital prescriptions.",
                "details": "Features 'Mark all as read' controls, chronological sorting, and unread indicator counters.",
                "rel_x": 0.03, "rel_y": 0.03, "rel_w": 0.94, "rel_h": 0.94
            }
        ]
    )

    # Slide 11: Patient Profile & Settings
    add_web_slide(
        prs,
        category_tag="Patient Portal • Medical Records",
        title="Profile & Settings: Personal Health & Credentials",
        subtitle="Management of patient demographics, medical history, allergies, and emergency contacts.",
        image_filename="slide_4_img_12_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Comprehensive Medical Profile",
                "desc": "Enables patients to manage personal demographics, chronic conditions, known allergies, and emergency contact details for physician review.",
                "details": "Information is securely shared with consulting doctors upon joining telehealth sessions.",
                "rel_x": 0.03, "rel_y": 0.03, "rel_w": 0.94, "rel_h": 0.94
            }
        ]
    )

    # Slide 12: Doctor Schedule Management
    add_web_slide(
        prs,
        category_tag="Doctor Portal • Practice Management",
        title="Doctor Schedule: Weekly Availability & Slot Planner",
        subtitle="Flexible multi-interval scheduling system with strict 30-minute consultation slot generator.",
        image_filename="slide_5_img_6_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Multi-Interval Availability Planner",
                "desc": "Empowers doctors to configure flexible weekly working hours with multiple distinct intervals per day, strict 30-minute booking slots, and break buffers.",
                "details": "Allows configuring morning, afternoon, and evening blocks per weekday with instant slot preview.",
                "rel_x": 0.03, "rel_y": 0.10, "rel_w": 0.94, "rel_h": 0.86
            }
        ]
    )

    # Slide 13: Doctor Consultation History & SOAP Notes
    add_web_slide(
        prs,
        category_tag="Doctor Portal • Clinical Records",
        title="Consultation History: SOAP Clinical Notes & Rx",
        subtitle="Secure repository of completed patient visits, diagnostic records, and issued e-prescriptions.",
        image_filename="slide_5_img_7_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Clinical Visit Ledger & E-Prescription Archive",
                "desc": "Displays full historical consultation logs, diagnostic notes, prescribed medications, and dosage instructions for past patient encounters.",
                "details": "Enables reviewing prior diagnoses, digital signatures, and treatment timelines across patient visits.",
                "rel_x": 0.03, "rel_y": 0.10, "rel_w": 0.94, "rel_h": 0.86
            }
        ]
    )

    # Slide 14: Admin Review Moderation
    add_web_slide(
        prs,
        category_tag="Admin Portal • Quality Assurance",
        title="Admin Dashboard: Doctor Review & Rating Moderation",
        subtitle="Platform-wide review tracking, feedback moderation, and clinical service quality assurance.",
        image_filename="slide_6_img_6_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Doctor Feedback & Rating Audit",
                "desc": "Allows administrators to inspect patient ratings, review written clinical feedback, and maintain professional healthcare standards across the platform.",
                "details": "Includes doctor-by-doctor rating distributions, patient commentary, and flags for inappropriate content.",
                "rel_x": 0.03, "rel_y": 0.10, "rel_w": 0.94, "rel_h": 0.86
            }
        ]
    )

    # Slide 15: Admin Active Sessions & Video Audit
    add_web_slide(
        prs,
        category_tag="Admin Portal • Telehealth Supervision",
        title="Admin Dashboard: Active Sessions & Telehealth Audit",
        subtitle="Real-time monitoring of active consultations with super-admin Jitsi video inspection capabilities.",
        image_filename="slide_6_img_7_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Live Call Supervision & Super-Admin Join",
                "desc": "Enables authorized administrators to join active Jitsi video consultations in real-time to audit platform reliability and clinical compliance.",
                "details": "Provides real-time room status, participant duration metrics, and immediate telehealth quality auditing.",
                "rel_x": 0.84, "rel_y": 0.58, "rel_w": 0.15, "rel_h": 0.38
            }
        ]
    )

    output_path = "MeetDoc_Web_Presentation.pptx"
    prs.save(output_path)
    print(f"Generated Web presentation: {output_path} ({len(prs.slides)} slides)")


def generate_mobile_presentation():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)

    # Slide 1: Title Slide
    create_title_slide(
        prs,
        title="MeetDoc – Telehealth & AI Consultation Platform",
        subtitle="Flutter Mobile Application User Interface & Functional Architecture Walkthrough",
        platform_badge="Flutter Mobile Edition"
    )

    # Slide 2: Mobile Login & Role Switcher
    add_mobile_slide(
        prs,
        category_tag="Mobile Authentication • Access Gateway",
        title="Mobile Login: Fast Role Switcher & Authentication",
        subtitle="Streamlined credential login with instant multi-persona role switching for testing and demo access.",
        image_filename="slide_7_img_6_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "One-Touch Role Switching Chips",
                "desc": "Provides fast multi-persona demonstration and testing access across Patient, Doctor, and Admin roles without manual credential re-entry.",
                "details": "Instantly populates verified credentials and switches routing context between all three platform shells.",
                "rel_x": 0.04, "rel_y": 0.48, "rel_w": 0.92, "rel_h": 0.16
            },
            {
                "badge": 2,
                "title": "Secure Login & Credential Authentication",
                "desc": "Authenticates registered users securely into role-specific navigation shells and dashboards.",
                "details": "Includes email/password validation, session token persistence, and registration redirects.",
                "rel_x": 0.04, "rel_y": 0.66, "rel_w": 0.92, "rel_h": 0.22
            }
        ]
    )

    # Slide 3: Patient Doctor Search Tab
    add_mobile_slide(
        prs,
        category_tag="Patient Mobile • Provider Directory",
        title="Find Doctors: Mobile Search & Specialty Filter",
        subtitle="Thumb-friendly medical specialist directory with horizontal category chips and practitioner cards.",
        image_filename="slide_7_img_9_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Specialty Filter Chips & Search Field",
                "desc": "Allows patients to filter registered doctors by medical specialty (e.g., Cardiology, Dermatology, General Medicine) with horizontal chip selection.",
                "details": "Instant real-time search query matching doctor names, qualifications, and hospital affiliations.",
                "rel_x": 0.02, "rel_y": 0.12, "rel_w": 0.96, "rel_h": 0.12
            },
            {
                "badge": 2,
                "title": "Persistent Bottom Navigation Bar",
                "desc": "Offers instant one-thumb navigation between Doctor Search, Appointments, Cura AI Assistant, and Patient Profile.",
                "details": "Current active tab ('Find Doctors') is highlighted with the primary brand indicator.",
                "rel_x": 0.08, "rel_y": 0.89, "rel_w": 0.28, "rel_h": 0.09
            }
        ]
    )

    # Slide 4: Patient Appointments Tab
    add_mobile_slide(
        prs,
        category_tag="Patient Mobile • Appointments Hub",
        title="Appointments: Mobile Consultation Tracker",
        subtitle="Status-filtered ledger of upcoming, completed, and cancelled telehealth appointments.",
        image_filename="slide_8_img_8_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Consultation Status Segmented Tabs",
                "desc": "Keeps real-time track of all pending, confirmed, completed, and cancelled consultation bookings.",
                "details": "Allows switching views between 'Upcoming', 'Completed', and 'Cancelled' appointments with fluid animation.",
                "rel_x": 0.02, "rel_y": 0.12, "rel_w": 0.96, "rel_h": 0.08
            },
            {
                "badge": 2,
                "title": "Appointments Tab & Telehealth Entry Point",
                "desc": "Keeps patients informed with instant status badges, doctor details, and direct consultation entry triggers.",
                "details": "Active 'Appointments' bottom navigation tab provides fast access to countdown timers and video rooms.",
                "rel_x": 0.31, "rel_y": 0.88, "rel_w": 0.22, "rel_h": 0.09
            }
        ]
    )

    # Slide 5: Patient Cura AI Assistant
    add_mobile_slide(
        prs,
        category_tag="Patient Mobile • Clinical AI Triage",
        title="Cura AI Assistant: Conversational Health Triage",
        subtitle="On-device medical symptom assistant offering condition overviews and direct doctor referrals.",
        image_filename="slide_8_img_9_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Conversational Symptom Prompt Input",
                "desc": "Lets patients describe symptoms on mobile and triggers FastAPI RAG medical analysis for concise clinical overviews.",
                "details": "Includes real-time response generation, medical disclaimer, and session history preservation.",
                "rel_x": 0.02, "rel_y": 0.83, "rel_w": 0.96, "rel_h": 0.10
            },
            {
                "badge": 2,
                "title": "Intelligent Specialty Routing & Doctor Referral",
                "desc": "Recommends appropriate medical specialist and automatically filters the Doctor Directory to matching certified physicians.",
                "details": "Provides direct one-tap navigation to filtered doctor list with recommended specialist preselected.",
                "rel_x": 0.02, "rel_y": 0.36, "rel_w": 0.96, "rel_h": 0.24
            }
        ]
    )

    # Slide 6: Patient Profile
    add_mobile_slide(
        prs,
        category_tag="Patient Mobile • Health Records",
        title="Patient Profile: Medical Summary & Credentials",
        subtitle="Personal demographics, blood type, known allergies, and app settings.",
        image_filename="slide_9_img_8_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Mobile Health Passport & Allergies",
                "desc": "Stores patient contact info, emergency numbers, known allergies, and blood type accessible to consulting physicians.",
                "details": "Prepares clinical background data ready for transmission to doctor SOAP records during visits.",
                "rel_x": 0.02, "rel_y": 0.14, "rel_w": 0.96, "rel_h": 0.70
            },
            {
                "badge": 2,
                "title": "Profile Tab & Account Management",
                "desc": "Enables updating account credentials, theme preferences, and secure logout.",
                "details": "Bottom navigation 'Profile' tab provides one-tap access to user settings and security controls.",
                "rel_x": 0.78, "rel_y": 0.88, "rel_w": 0.20, "rel_h": 0.09
            }
        ]
    )

    # Slide 7: Doctor Calendar & Schedule
    add_mobile_slide(
        prs,
        category_tag="Doctor Mobile • Practice Management",
        title="Doctor Schedule: Mobile Availability Planner",
        subtitle="Day-by-day consultation hours configuration with multi-interval slot creation.",
        image_filename="slide_9_img_9_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Day & Time Slot Interval Management",
                "desc": "Doctor can view weekly working overview and configure daily consultation intervals with custom start and end times.",
                "details": "Doctors can add multiple separate time intervals for the same weekday to account for clinical rounds and breaks.",
                "rel_x": 0.02, "rel_y": 0.12, "rel_w": 0.96, "rel_h": 0.74
            },
            {
                "badge": 2,
                "title": "Schedule Tab Quick Access",
                "desc": "Direct access for doctors to toggle on-duty availability and view patient bookings.",
                "details": "Bottom navigation 'Calendar' tab provides quick entry to schedule setup and slot management.",
                "rel_x": 0.18, "rel_y": 0.88, "rel_w": 0.22, "rel_h": 0.09
            }
        ]
    )

    # Slide 8: Doctor Upcoming Appointments
    add_mobile_slide(
        prs,
        category_tag="Doctor Mobile • Patient Roster",
        title="Doctor Appointments: Daily Patient Queue",
        subtitle="Real-time consultation queue with patient cards, appointment times, and live call launch.",
        image_filename="slide_10_img_0_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Daily Consultation Queue & Patient Cards",
                "desc": "Shows upcoming daily consultations, patient names, appointment times, and direct consultation entry points.",
                "details": "Displays chief complaint, patient profile, and one-tap video consultation initiation button.",
                "rel_x": 0.02, "rel_y": 0.12, "rel_w": 0.96, "rel_h": 0.74
            },
            {
                "badge": 2,
                "title": "Doctor Appointments Tab",
                "desc": "Enables doctors to manage active patients and monitor consultation workflows on the go.",
                "details": "Bottom navigation 'Appointments' tab keeps the physician connected to today's telehealth workload.",
                "rel_x": 0.55, "rel_y": 0.88, "rel_w": 0.25, "rel_h": 0.09
            }
        ]
    )

    # Slide 9: Admin Overview & Analytics
    add_mobile_slide(
        prs,
        category_tag="Admin Mobile • Operations Intelligence",
        title="Admin Overview: Real-Time Platform Analytics",
        subtitle="Executive dashboard tracking active consultation volume, user metrics, and system health.",
        image_filename="slide_10_img_10_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Platform Analytics & Real-Time Throughput",
                "desc": "Displays real-time statistics on active doctor consultations, user registration metrics, and system throughput.",
                "details": "Summarizes total appointments, verified practitioners, and patient consultation completion rates.",
                "rel_x": 0.02, "rel_y": 0.12, "rel_w": 0.96, "rel_h": 0.74
            }
        ]
    )

    # Slide 10: Admin Doctor Management
    add_mobile_slide(
        prs,
        category_tag="Admin Mobile • Provider Compliance",
        title="Doctor Management: Certification & Oversight",
        subtitle="Verification status, license management, and instant suspension/activation controls.",
        image_filename="slide_11_img_8_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Physician Certification & Status Toggle",
                "desc": "Admin can inspect certification details for every registered doctor and suspend or reinstate access instantly.",
                "details": "Protects platform integrity by ensuring only certified and active practitioners can receive patient bookings.",
                "rel_x": 0.02, "rel_y": 0.12, "rel_w": 0.96, "rel_h": 0.74
            },
            {
                "badge": 2,
                "title": "Admin Doctor Directory Tab",
                "desc": "Provides rapid navigation across administrative control panels.",
                "details": "Bottom navigation tab grants instant access to doctor verification rosters.",
                "rel_x": 0.16, "rel_y": 0.88, "rel_w": 0.22, "rel_h": 0.09
            }
        ]
    )

    # Slide 11: Admin Live Telehealth Audit
    add_mobile_slide(
        prs,
        category_tag="Admin Mobile • Telehealth Governance",
        title="Appointment Tracking: Live Telehealth Supervision",
        subtitle="Ongoing consultation ledger with live super-admin video joining and compliance auditing.",
        image_filename="slide_11_img_9_image.png",
        annotations=[
            {
                "badge": 1,
                "title": "Live Consultation Supervision & Join Action",
                "desc": "Empowers administrators to supervise live telemedicine calls to verify doctor attendance and service quality.",
                "details": "Direct 'Join Call' trigger enters the active consultation room for compliance inspection.",
                "rel_x": 0.02, "rel_y": 0.16, "rel_w": 0.96, "rel_h": 0.70
            },
            {
                "badge": 2,
                "title": "Audit & Call Tracking Tab",
                "desc": "Centralized log of ongoing teleconsultations with live status tracking.",
                "details": "Bottom navigation tab allows administrators to monitor ongoing consultations across all hospital departments.",
                "rel_x": 0.36, "rel_y": 0.89, "rel_w": 0.22, "rel_h": 0.09
            }
        ]
    )

    output_path = "MeetDoc_Mobile_Presentation.pptx"
    prs.save(output_path)
    print(f"Generated Mobile presentation: {output_path} ({len(prs.slides)} slides)")


if __name__ == "__main__":
    generate_web_presentation()
    generate_mobile_presentation()
    print("ALL PRESENTATIONS GENERATED SUCCESSFULLY!")
