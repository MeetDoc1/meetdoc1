import pptx
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

pptx_path = r'C:/Users/User/.gemini/antigravity/brain/71e53308-490e-421c-bf74-f987a0d2e1e2/.user_uploaded/media_1794820399379_f983a107.pptx'
prs = Presentation(pptx_path)

print(f"Total slides: {len(prs.slides)}")
print(f"Slide width: {prs.slide_width} ({prs.slide_width.inches} inches), height: {prs.slide_height} ({prs.slide_height.inches} inches)")

for i, slide in enumerate(prs.slides):
    print(f"\n================ SLIDE {i+1} ================")
    for s_idx, shape in enumerate(slide.shapes):
        info = f"[{s_idx}] Name: {shape.name}, Type: {shape.shape_type}"
        pos = f"Left: {shape.left}, Top: {shape.top}, Width: {shape.width}, Height: {shape.height}"
        print(f"  {info} | {pos}")
        
        # Check text
        if shape.has_text_frame:
            for p_idx, p in enumerate(shape.text_frame.paragraphs):
                text = p.text.strip()
                if text:
                    font_name = p.font.name if p.font else None
                    font_size = p.font.size.pt if p.font and p.font.size else None
                    print(f"    P{p_idx}: \"{text}\" (Font: {font_name}, Size: {font_size})")
                    
        # Check if it has line/fill color (like the red rounded rectangle)
        if hasattr(shape, 'line'):
            line_color = shape.line.color.rgb if shape.line and hasattr(shape.line.color, 'rgb') else None
            line_width = shape.line.width.pt if shape.line and shape.line.width else None
            print(f"    Line Color: {line_color}, Width: {line_width}")
            
        if shape.shape_type == MSO_SHAPE_TYPE.PICTURE:
            print(f"    Image: {shape.image.filename}, Content Type: {shape.image.content_type}, Size: {len(shape.image.blob)} bytes")

