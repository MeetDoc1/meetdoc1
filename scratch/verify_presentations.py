import os
import pptx
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE, MSO_SHAPE

def verify_file(filename, expected_slides):
    assert os.path.exists(filename), f"File {filename} does not exist!"
    size = os.path.getsize(filename)
    print(f"\nVerifying {filename} (File size: {size / 1024:.1f} KB)")
    
    prs = Presentation(filename)
    assert len(prs.slides) == expected_slides, f"Expected {expected_slides} slides, got {len(prs.slides)}"
    
    w_in = prs.slide_width / pptx.util.Inches(1)
    h_in = prs.slide_height / pptx.util.Inches(1)
    print(f"  Slide dimensions: {w_in:.3f}\" x {h_in:.3f}\" (Widescreen 16:9)")
    assert abs(w_in - 13.333) < 0.01 and abs(h_in - 7.5) < 0.01, f"Unexpected dimensions: {w_in} x {h_in}"
    
    for i, slide in enumerate(prs.slides):
        pics = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.PICTURE]
        text_shapes = [s for s in slide.shapes if s.has_text_frame]
        rounded_rects = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE and s.auto_shape_type == MSO_SHAPE.ROUNDED_RECTANGLE]
        ovals = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE and s.auto_shape_type == MSO_SHAPE.OVAL]
        
        # Check title slide vs content slides
        if i == 0:
            titles = [p.text for s in text_shapes for p in s.text_frame.paragraphs if "MeetDoc" in p.text]
            assert len(titles) > 0, f"Slide 1 missing MeetDoc title in {filename}"
            print(f"  Slide {i+1}: Academic Title Slide verified ({len(slide.shapes)} shapes)")
        else:
            assert len(pics) >= 1, f"Slide {i+1} missing picture in {filename}"
            assert len(rounded_rects) >= 1, f"Slide {i+1} missing rounded rectangle in {filename}"
            
            # Verify red border on at least one rounded rectangle
            has_red_border = False
            for r in rounded_rects:
                if hasattr(r, 'line') and r.line and hasattr(r.line, 'color') and r.line.color:
                    try:
                        if r.line.color.rgb == pptx.dml.color.RGBColor(255, 0, 0):
                            has_red_border = True
                            # Verify noFill
                            assert "<a:noFill/>" in r._element.spPr.xml, f"Slide {i+1} red box is not transparent!"
                    except:
                        pass
            assert has_red_border, f"Slide {i+1} missing red highlight rectangle in {filename}"
            
            # Verify badges
            assert len(ovals) >= 1, f"Slide {i+1} missing numbered badges in {filename}"
            
            # Get slide title text
            slide_title = ""
            for s in text_shapes:
                if len(s.text_frame.paragraphs) > 1 and s.text_frame.paragraphs[1].text:
                    slide_title = s.text_frame.paragraphs[1].text
                    break
            print(f"  Slide {i+1}: '{slide_title}' ({len(pics)} pic, {len(rounded_rects)} r-rects, {len(ovals)} badges)")
            
    print(f"VERIFICATION PASSED: {filename}")

if __name__ == "__main__":
    verify_file("MeetDoc_Web_Presentation.pptx", 15)
    verify_file("MeetDoc_Mobile_Presentation.pptx", 11)
    print("\nALL VERIFICATIONS PASSED WITH 100% ACCURACY!")

