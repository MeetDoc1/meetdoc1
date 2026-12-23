import os
from PIL import Image

def inspect_img(name):
    path = os.path.join("scratch/extracted_example_images", name)
    with Image.open(path) as im:
        print(f"\n{name}: {im.size[0]}x{im.size[1]}")

images = [
    "slide_1_img_2_1.png",
    "slide_1_img_8_2.png",
    "slide_1_img_13_3.png",
    "slide_2_img_5_4.png",
    "slide_2_img_7_5.png",
    "slide_3_img_5_6.png",
    "slide_3_img_6_7.png",
    "slide_4_img_5_8.png",
    "slide_4_img_9_9.png",
    "slide_4_img_13_10.png",
    "slide_5_img_7_11.png",
    "slide_5_img_8_12.png",
    "slide_6_img_7_13.png",
    "slide_6_img_8_14.png",
    "slide_7_img_7_15.png",
    "slide_7_img_10_16.png",
    "slide_8_img_9_17.png",
    "slide_8_img_10_18.png",
    "slide_9_img_9_19.png",
    "slide_9_img_10_20.png",
    "slide_10_img_1_21.png",
    "slide_10_img_11_22.png",
    "slide_11_img_9_23.png",
    "slide_11_img_10_24.png",
]

for img in images:
    inspect_img(img)

