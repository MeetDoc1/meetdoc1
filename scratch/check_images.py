import os
from PIL import Image

image_dir = 'scratch/extracted_images'
files = sorted(os.listdir(image_dir))

for f in files:
    path = os.path.join(image_dir, f)
    with Image.open(path) as img:
        print(f"{f}: size={img.size}, mode={img.mode}")

