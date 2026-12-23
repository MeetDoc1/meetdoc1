import os
import pptx
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

output_dir = os.path.abspath("scratch/extracted_example_images")
os.makedirs(output_dir, exist_ok=True)

prs = Presentation(r'C:/Users/User/.gemini/antigravity/brain/71e53308-490e-421c-bf74-f987a0d2e1e2/.user_uploaded/media_1794820399379_f983a107.pptx')

img_counter = 0
for slide_idx, slide in enumerate(prs.slides):
    print(f"\n--- Slide {slide_idx + 1} ---")
    slide_texts = []
    for shape in slide.shapes:
        if shape.has_text_frame:
            for p in shape.text_frame.paragraphs:
                txt = p.text.strip()
                if txt:
                    slide_texts.append(txt)
    print("Texts:", slide_texts)
    
    for shape_idx, shape in enumerate(slide.shapes):
        if shape.shape_type == MSO_SHAPE_TYPE.PICTURE:
            img_counter += 1
            img_filename = f"slide_{slide_idx+1}_img_{shape_idx+1}_{img_counter}.png"
            img_path = os.path.join(output_dir, img_filename)
            with open(img_path, "wb") as f:
                f.write(shape.image.blob)
            print(f"  Saved image: {img_filename} ({len(shape.image.blob)} bytes, left={shape.left}, top={shape.top}, w={shape.width}, h={shape.height})")

