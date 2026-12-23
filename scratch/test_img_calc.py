import os
from PIL import Image

def get_image_info(path):
    with Image.open(path) as img:
        return img.size

img_p = 'scratch/extracted_images/slide_1_img_1_image.png'
print("Image size:", get_image_info(img_p))

