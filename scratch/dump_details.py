import pptx
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

prs = Presentation('C:/Users/User/.gemini/antigravity/brain/71e53308-490e-421c-bf74-f987a0d2e1e2/.user_uploaded/media_1794820399379_f983a107.pptx')

for idx, slide in enumerate(prs.slides):
    print(f"\n==================== SLIDE {idx+1} ====================")
    for s_idx, s in enumerate(slide.shapes):
        txt = ""
        if s.has_text_frame:
            txt = " // ".join(p.text.strip() for p in s.text_frame.paragraphs if p.text.strip())
        
        line_color = None
        fill_type = None
        if hasattr(s, 'line') and s.line:
            try:
                line_color = s.line.color.rgb
            except:
                pass
        
        print(f"Shape #{s_idx}: name='{s.name}', type={s.shape_type}, pos=({s.left}, {s.top}, {s.width}, {s.height})")
        if txt:
            print(f"   Text: '{txt}'")
        if line_color:
            print(f"   Line Color: {line_color}")
        if s.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE:
            print(f"   AutoShapeType: {s.auto_shape_type}")

