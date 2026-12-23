import pptx
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

prs = Presentation(r'C:/Users/User/.gemini/antigravity/brain/71e53308-490e-421c-bf74-f987a0d2e1e2/.user_uploaded/media_1794820399379_f983a107.pptx')

for i, slide in enumerate(prs.slides):
    print(f"\n================ SLIDE {i+1} ================")
    for s in slide.shapes:
        if "Rounded" in s.name or (hasattr(s, 'line') and s.line and hasattr(s.line.color, 'rgb') and str(s.line.color.rgb) == 'FF0000'):
            print(f"Red Box: {s.name}, L={s.left}, T={s.top}, W={s.width}, H={s.height}, LineW={s.line.width.pt if s.line.width else None}")
        elif "Oval" in s.name or (s.has_text_frame and s.text.strip().isdigit()):
            print(f"Badge: {s.name}, Text='{s.text.strip()}', L={s.left}, T={s.top}, W={s.width}, H={s.height}")
        elif s.has_text_frame and len(s.text.strip()) > 3:
            print(f"Text: '{s.text.strip()[:60]}...', L={s.left}, T={s.top}")

