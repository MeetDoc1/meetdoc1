import pptx
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

prs = Presentation('C:/Users/User/.gemini/antigravity/brain/71e53308-490e-421c-bf74-f987a0d2e1e2/.user_uploaded/media_1794820399379_f983a107.pptx')

for idx, slide in enumerate(prs.slides):
    # Find all pictures on this slide
    pics = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.PICTURE]
    # Find all rounded rectangles with red border
    red_rects = []
    for s in slide.shapes:
        if s.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE and s.auto_shape_type == pptx.enum.shapes.MSO_SHAPE.ROUNDED_RECTANGLE:
            red_rects.append(s)
    
    print(f"\n--- Slide {idx+1}: {len(pics)} pictures, {len(red_rects)} rounded rectangles ---")
    for r in red_rects:
        # Check which picture it overlaps
        rx, ry, rw, rh = r.left, r.top, r.width, r.height
        matched_pic = None
        for p in pics:
            px, py, pw, ph = p.left, p.top, p.width, p.height
            if (rx >= px - 100000 and rx + rw <= px + pw + 100000 and
                ry >= py - 100000 and ry + rh <= py + ph + 100000):
                matched_pic = p
                break
        if matched_pic:
            px, py, pw, ph = matched_pic.left, matched_pic.top, matched_pic.width, matched_pic.height
            rel_x = (rx - px) / pw
            rel_y = (ry - py) / ph
            rel_w = rw / pw
            rel_h = rh / ph
            print(f"  Rect '{r.name}': on pic '{matched_pic.name}', rel pos: (x={rel_x:.3f}, y={rel_y:.3f}, w={rel_w:.3f}, h={rel_h:.3f})")
        else:
            print(f"  Rect '{r.name}' not matched to pic: pos=({rx}, {ry}, {rw}, {rh})")

