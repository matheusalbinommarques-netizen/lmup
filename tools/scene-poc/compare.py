"""Compara renders: quanto da imagem muda entre dois estados e se duas execuções dão o mesmo resultado.
Uso: python compare.py a.png b.png [limiar=8]"""
import sys
from PIL import Image, ImageChops
a, b = Image.open(sys.argv[1]).convert('RGB'), Image.open(sys.argv[2]).convert('RGB')
thr = int(sys.argv[3]) if len(sys.argv) > 3 else 8
d = ImageChops.difference(a, b).convert('L')
mask = d.point(lambda v: 255 if v > thr else 0)
changed = sum(1 for v in mask.get_flattened_data() if v)
total = a.width * a.height
bbox = mask.getbbox()
print(f'pixels diferentes (> {thr}/255): {changed} de {total} ({100*changed/total:.3f}%); max {max(d.get_flattened_data())}; caixa {bbox}')
