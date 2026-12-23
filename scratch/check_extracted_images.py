import os
from PIL import Image

img_dir = os.path.abspath("scratch/extracted_example_images")
files = sorted(os.listdir(img_dir), key=lambda x: int(x.split('_')[1])*100 + int(x.split('_')[3]))

print(f"Total extracted images: {len(files)}")
for f in files:
    path = os.path.join(img_dir, f)
    with Image.open(path) as im:
        print(f"{f}: size={im.size}, mode={im.mode}")

