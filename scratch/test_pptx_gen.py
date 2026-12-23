import pptx
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)

blank_layout = prs.slide_layouts[6]
slide = prs.slides.add_slide(blank_layout)

# Title
tb = slide.shapes.add_textbox(Inches(0.8), Inches(0.4), Inches(11.7), Inches(0.8))
tf = tb.text_frame
tf.word_wrap = True
p = tf.paragraphs[0]
p.text = "Home Page: Top Navigation Bar & Global Action Controls"
p.font.size = Pt(22)
p.font.bold = True
p.font.color.rgb = RGBColor(15, 23, 42)

# Picture
img_path = "scratch/extracted_example_images/slide_1_img_2_1.png"
pic = slide.shapes.add_picture(img_path, Inches(0.8), Inches(1.5), Inches(7.5), Inches(4.5))

# Red rounded rectangle
rect = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(3.5), Inches(1.7), Inches(4.5), Inches(0.8))
rect.fill.background()
rect.line.color.rgb = RGBColor(255, 0, 0)
rect.line.width = Pt(4)

# Badge
badge = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(3.3), Inches(1.55), Inches(0.35), Inches(0.35))
badge.fill.solid()
badge.fill.fore_color.rgb = RGBColor(220, 38, 38)
badge.line.color.rgb = RGBColor(255, 255, 255)
badge.line.width = Pt(1.5)
tf_b = badge.text_frame
tf_b.margin_left = tf_b.margin_right = tf_b.margin_top = tf_b.margin_bottom = 0
p_b = tf_b.paragraphs[0]
p_b.text = "1"
p_b.font.size = Pt(13)
p_b.font.bold = True
p_b.font.color.rgb = RGBColor(255, 255, 255)
p_b.alignment = PP_ALIGN.CENTER

# Explanation Card on Right
card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(8.8), Inches(1.5), Inches(3.7), Inches(5.0))
card.fill.solid()
card.fill.fore_color.rgb = RGBColor(248, 250, 252) # Light slate
card.line.color.rgb = RGBColor(226, 232, 240)
card.line.width = Pt(1)

tf_c = card.text_frame
tf_c.word_wrap = True
tf_c.margin_left = tf_c.margin_right = tf_c.margin_top = tf_c.margin_bottom = Inches(0.25)
p_c = tf_c.paragraphs[0]
p_c.text = "Highlighted Functional Groups:"
p_c.font.size = Pt(14)
p_c.font.bold = True
p_c.font.color.rgb = RGBColor(15, 23, 42)

p_item = tf_c.add_paragraph()
p_item.text = "\n[1] Top Navigation Bar"
p_item.font.size = Pt(12)
p_item.font.bold = True
p_item.font.color.rgb = RGBColor(13, 148, 136) # Teal

p_desc = tf_c.add_paragraph()
p_desc.text = "Allows users to seamlessly explore the website modules including Home, Provider Directory, Platform Workflow, About Us, and FAQ."
p_desc.font.size = Pt(11)
p_desc.font.color.rgb = RGBColor(51, 65, 85)

test_pptx = "scratch/test_out.pptx"
prs.save(test_pptx)
print("Saved test pptx to", test_pptx)

