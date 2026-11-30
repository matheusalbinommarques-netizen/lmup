"""Monta as pranchas da avaliação a partir dos renders reais (sem retoque).
Uso: python make_sheets.py <pasta_lote> <pasta_avaliacao>"""
import sys, os, json
from PIL import Image, ImageDraw, ImageFont

lote, av = sys.argv[1], sys.argv[2]
img = os.path.join(av, 'img'); os.makedirs(img, exist_ok=True)
try:
    F = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 22); Fs = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 17)
except OSError:
    F = Fs = ImageFont.load_default()
NOMES = {'armazem': 'Armazém', 'caca': 'Campo de caça', 'serraria': 'Serraria', 'pedreira': 'Pedreira', 'caseiro': 'Caseiro', 'horta': 'Horta'}
NIV = {'obra': 'obra', 'n1': 'nível 1', 'n2': 'nível 2'}


def jpg(src, dst, w=None, q=86):
    im = Image.open(src).convert('RGB')
    if w and im.width > w: im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    im.save(os.path.join(img, dst), quality=q, optimize=True); return dst


def label(im, text, xy=(10, 8)):
    d = ImageDraw.Draw(im); x, y = xy
    b = d.textbbox((x, y), text, font=Fs); d.rectangle((b[0] - 6, b[1] - 4, b[2] + 6, b[3] + 4), fill=(16, 14, 12))
    d.text((x, y), text, font=Fs, fill=(240, 220, 170)); return im


# 1. visão geral (integral, todas no nível 2)
out = {}
for v in ('ermos', 'noite'):
    for c in ('desktop', 'mobile'):
        p = f'{lote}/integral/{v}/{c}/C-tudo-n2.png'
        if os.path.exists(p): out[f'geral-{v}-{c}'] = jpg(p, f'geral-{v}-{c}.jpg', 1600 if c == 'desktop' else 720)

# 2. cobertura: recorte de cada construção nos 3 níveis (desktop ermos, renders integrais)
man = json.load(open(f'{lote}/camadas/ermos/desktop/manifest.json', encoding='utf-8'))
src = {'obra': 'E-tudo-obra', 'n1': 'D-tudo-n1', 'n2': 'C-tudo-n2'}
cells = []
for s in ('serraria', 'caca', 'pedreira', 'armazem'):
    boxes = [man['slots'][s]['levels'][l]['sprite']['box'] for l in src if 'sprite' in man['slots'][s]['levels'].get(l, {})]
    x0 = min(b[0] for b in boxes); y0 = min(b[1] for b in boxes); x1 = max(b[2] for b in boxes); y1 = max(b[3] for b in boxes)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2; w = max(x1 - x0, (y1 - y0) * 1.5) * 1.12; h = w / 1.5
    box = (int(cx - w / 2), int(cy - h / 2), int(cx + w / 2), int(cy + h / 2))
    row = []
    for l, comb in src.items():
        im = Image.open(f'{lote}/integral/ermos/desktop/{comb}.png').convert('RGB').crop(box).resize((600, 400), Image.LANCZOS)
        row.append(label(im, f'{NOMES[s]} · {NIV[l]}'))
    cells.append(row)
sheet = Image.new('RGB', (600 * 3 + 8, 400 * 4 + 12), (14, 13, 12))
for i, row in enumerate(cells):
    for j, im in enumerate(row): sheet.paste(im, (j * 604, i * 404))
sheet.save(os.path.join(img, 'cobertura.jpg'), quality=86); out['cobertura'] = 'cobertura.jpg'

# 3. composição: integral | composto | desvio, por combinação
rel = json.load(open(f'{lote}/relatorio.json', encoding='utf-8'))
for ex in rel['execucoes']:
    v, c = ex['variante'], ex['camera']
    for name in ex.get('comparacoes', {}):
        a = f'{lote}/integral/{v}/{c}/{name}.png'; b = f'{lote}/comparacao/{v}/{c}/{name}-composto-webp.png'; h = f'{lote}/comparacao/{v}/{c}/{name}-desvio.png'
        ims = [Image.open(p).convert('RGB') for p in (a, b, h)]
        W = 800 if c == 'desktop' else 400
        ims = [im.resize((W, round(im.height * W / im.width)), Image.LANCZOS) for im in ims]
        for im, t in zip(ims, ('render integral', 'composto das camadas (WebP)', 'desvio (vermelho = maior)')): label(im, t)
        sh = Image.new('RGB', (W * 3 + 8, ims[0].height), (14, 13, 12))
        for k, im in enumerate(ims): sh.paste(im, (k * (W + 4), 0))
        fn = f'comp-{v}-{c}-{name}.jpg'; sh.save(os.path.join(img, fn), quality=84); out[f'comp-{v}-{c}-{name}'] = fn

# 4. estados: mesma câmera, 5 combinações compostas (só camadas)
for v in ('ermos', 'noite'):
    ex = next((e for e in rel['execucoes'] if e['variante'] == v and e['camera'] == 'desktop'), None)
    if not ex: continue
    names = list(ex['comparacoes'])
    ims = [label(Image.open(f'{lote}/comparacao/{v}/desktop/{n}-composto-webp.png').convert('RGB').resize((800, 450), Image.LANCZOS),
                 n + ': ' + ex['comparacoes'][n]['estados'].replace(',', ' · ')) for n in names]
    sh = Image.new('RGB', (1604, 454 * ((len(ims) + 1) // 2)), (14, 13, 12))
    for k, im in enumerate(ims): sh.paste(im, ((k % 2) * 804, (k // 2) * 454))
    sh.save(os.path.join(img, f'estados-{v}.jpg'), quality=84); out[f'estados-{v}'] = f'estados-{v}.jpg'

# 5. camadas de uma vaga (o que a web recebe)
lay = f'{lote}/camadas/ermos/desktop'
L = man['slots']['serraria']['levels']['n2']
parts = []
for k in ('sombra', 'luz', 'sprite'):
    if k not in L: continue
    im = Image.open(os.path.join(lay, L[k]['files']['png']['file'])).convert('RGBA')
    bgc = Image.new('RGBA', im.size, (255, 255, 255, 255) if k == 'sombra' else ((0, 0, 0, 255) if k == 'luz' else (90, 90, 96, 255)))
    if k == 'sprite':
        for yy in range(0, im.height, 16):
            for xx in range(0, im.width, 16):
                if (xx // 16 + yy // 16) % 2: ImageDraw.Draw(bgc).rectangle((xx, yy, xx + 15, yy + 15), fill=(120, 120, 126, 255))
    bgc.alpha_composite(im); parts.append((k, bgc.convert('RGB'), L[k]))
H = 300
row = [label(im.resize((round(im.width * H / im.height), H)), f'{k}: {e["files"]["webp"]["bytes"] // 1024 or 1} KB WebP') for k, im, e in parts]
sh = Image.new('RGB', (sum(r.width for r in row) + 8 * len(row), H), (14, 13, 12)); x = 0
for r in row: sh.paste(r, (x, 0)); x += r.width + 8
sh.save(os.path.join(img, 'camadas-serraria-n2.jpg'), quality=86); out['camadas'] = 'camadas-serraria-n2.jpg'

# 6. ampliação dos desvios (desktop ermos, tudo no nível 2): integral | composto PNG | desvio
V4 = os.path.dirname(lote)
I = Image.open(f'{lote}/integral/ermos/desktop/C-tudo-n2.png'); Cc = Image.open(f'{lote}/comparacao/ermos/desktop/C-tudo-n2-composto.png')
Hh = Image.open(f'{lote}/comparacao/ermos/desktop/C-tudo-n2-desvio.png')
rows = []
for s_ in ('serraria', 'pedreira', 'caca'):
    b = man['slots'][s_]['levels']['n2']['sprite']['box']; pad = 30
    b = (max(0, b[0] - pad), max(0, b[1] - pad), min(1600, b[2] + pad), min(900, b[3] + pad))
    w = b[2] - b[0]; h = b[3] - b[1]; k = 520 / w
    row = Image.new('RGB', (1568, int(h * k)), (14, 13, 12))
    for i, (im, t) in enumerate(((I, 'integral'), (Cc, 'composto (PNG)'), (Hh, 'desvio'))):
        row.paste(label(im.convert('RGB').crop(b).resize((520, int(h * k)), Image.LANCZOS), f'{NOMES[s_]} · {t}'), (i * 524, 0))
    rows.append(row)
sh = Image.new('RGB', (1568, sum(r.height for r in rows) + 8 * len(rows)), (14, 13, 12)); y = 0
for r in rows: sh.paste(r, (0, y)); y += r.height + 8
sh.save(os.path.join(img, 'zoom-desvios.jpg'), quality=88); out['zoom'] = 'zoom-desvios.jpg'
# 7. detalhes, incremento, ambiente, personagem
for v in ('ermos', 'noite'):
    p = f'{V4}/detalhe-{v}.png'
    if os.path.exists(p): out[f'detalhe-{v}'] = jpg(p, f'detalhe-{v}.jpg', 1600)
inc = f'{V4}/incremento'
if os.path.exists(f'{inc}/composto-com-horta.png'):
    a = label(Image.open(f'{lote}/comparacao/ermos/desktop/C-tudo-n2-composto.png').convert('RGB').resize((800, 450), Image.LANCZOS), 'antes: 4 construções + caseiro')
    b = label(Image.open(f'{inc}/composto-com-horta.png').convert('RGB').resize((800, 450), Image.LANCZOS), 'depois: + horta (vaga nova) e serraria nível 2 alterada')
    sh = Image.new('RGB', (1604, 450), (14, 13, 12)); sh.paste(a, (0, 0)); sh.paste(b, (804, 0)); sh.save(os.path.join(img, 'incremento.jpg'), quality=86)
    out['incremento'] = 'incremento.jpg'
amb = f'{V4}/ambiente2/composto-A.png'
if os.path.exists(amb):
    a = label(Image.open(f'{lote}/comparacao/ermos/desktop/A-misto-composto.png').convert('RGB').resize((800, 450), Image.LANCZOS), 'ambiente original')
    b = label(Image.open(amb).convert('RGB').resize((800, 450), Image.LANCZOS), 'ambiente alterado (árvore, pedra, cercas): tudo re-renderizado')
    sh = Image.new('RGB', (1604, 450), (14, 13, 12)); sh.paste(a, (0, 0)); sh.paste(b, (804, 0)); sh.save(os.path.join(img, 'ambiente2.jpg'), quality=86)
    out['ambiente2'] = 'ambiente2.jpg'
pdir = f'{V4}/personagem'
names = ['01-parado', '02-falando', '03-andando', '04-sentado', '05-ajoelhado', '06-interagindo']
if all(os.path.exists(f'{pdir}/{n}.png') for n in names):
    ims = [Image.open(f'{pdir}/{n}.png').convert('RGB').resize((360, 450), Image.LANCZOS) for n in names]
    sh = Image.new('RGB', (360 * 6, 450)); [sh.paste(im, (i * 360, 0)) for i, im in enumerate(ims)]; sh.save(os.path.join(img, 'caseiro-poses.jpg'), quality=86)
    out['caseiro-poses'] = 'caseiro-poses.jpg'
    ims = []
    for n in ('07-plano-falando', '08-retrato', '09-retrato-frente', '10-noite-fogueira', '11-noite-retrato'):
        if os.path.exists(f'{pdir}/{n}.png'):
            im = Image.open(f'{pdir}/{n}.png').convert('RGB'); ims.append(im.resize((round(im.width * 420 / im.height), 420), Image.LANCZOS))
    sh = Image.new('RGB', (sum(i.width for i in ims) + 4 * len(ims), 420), (14, 13, 12)); x = 0
    for im in ims: sh.paste(im, (x, 0)); x += im.width + 4
    sh.save(os.path.join(img, 'caseiro-retratos.jpg'), quality=86); out['caseiro-retratos'] = 'caseiro-retratos.jpg'
    # o mesmo caseiro no acampamento (recorte do render integral)
    cs = man['slots']['caseiro']['levels']
    crops = []
    for lv, comb in (('parado', 'A-misto'), ('falando', 'C-tudo-n2'), ('na-serraria', 'D-tudo-n1')):
        b = cs[lv]['sprite']['box']; cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
        bb = (int(cx - 90), int(cy - 70), int(cx + 90), int(cy + 70))
        crops.append(label(Image.open(f'{lote}/integral/ermos/desktop/{comb}.png').convert('RGB').crop(bb).resize((360, 280), Image.LANCZOS), lv))
    sh = Image.new('RGB', (360 * 3 + 8, 280), (14, 13, 12)); [sh.paste(c, (i * 364, 0)) for i, c in enumerate(crops)]
    sh.save(os.path.join(img, 'caseiro-no-acampamento.jpg'), quality=88); out['caseiro-acampamento'] = 'caseiro-no-acampamento.jpg'
json.dump(out, open(os.path.join(av, 'pranchas.json'), 'w', encoding='utf-8'), indent=1)
print(json.dumps(out, indent=1))
