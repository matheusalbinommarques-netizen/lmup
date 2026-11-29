"""Monta uma prancha lado a lado: linhas = estilos, colunas = estados."""
import sys, os
from PIL import Image, ImageDraw
out_dir, rows, cols, cam, dest = sys.argv[1], sys.argv[2].split(','), sys.argv[3].split(','), sys.argv[4], sys.argv[5]
W = 800
ims = [[Image.open(os.path.join(out_dir, f'{c}-{r}-{cam}.png')).convert('RGB') for c in cols] for r in rows]
h = int(ims[0][0].height * W / ims[0][0].width)
sheet = Image.new('RGB', (W * len(cols), (h + 24) * len(rows)), (18, 18, 18)); d = ImageDraw.Draw(sheet)
for i, r in enumerate(rows):
    for j, c in enumerate(cols):
        sheet.paste(ims[i][j].resize((W, h)), (j * W, i * (h + 24) + 24)); d.text((j * W + 8, i * (h + 24) + 6), f'{r} / {c}', fill=(255, 220, 120))
sheet.save(dest, quality=88)
