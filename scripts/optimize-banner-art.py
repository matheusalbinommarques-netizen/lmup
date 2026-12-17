"""Regenerates the light copies of the approved paintings used in Hoje and Missões.

The originals (static/art/approved/paintings) are kept untouched; they weigh
about 2 MB each and were downloaded whole for a 144 px banner and a darkened
card background. Requires Pillow with WebP support.
Usage: python scripts/optimize-banner-art.py
"""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent.parent
paintings = root / "static/art/approved/paintings"
for source, target, width in (
    ("01_Hoje_Vedria_panorama", "vedria-banner", 1916),
    ("04_Cartao_Projetos", "projetos-cartao", 1000),
):
    image = Image.open(paintings / f"{source}.webp").convert("RGB")
    if image.width != width:
        height = round(image.height * width / image.width)
        image = image.resize((width, height), Image.LANCZOS)
    file = root / f"static/art/ui/{target}.webp"
    image.save(file, "WEBP", quality=82, method=6)
    print(f"{file.relative_to(root)}: {image.size[0]}x{image.size[1]}, {file.stat().st_size // 1024} KB")
