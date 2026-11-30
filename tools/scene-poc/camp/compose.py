"""Composição em camadas: extrai, de cada render de vaga, três camadas recortadas e compõe combinações.

Para cada vaga e nível (a partir de bg.png, <v>-<n>-full.png, -r1.png, -matte.png):
  sombra  (RGB, multiplicar)  S = r1 / bg, limitado a 1          -> sombra e oclusão que a construção lança
  luz     (RGB, somar)        L = max(r1 - bg, 0) + brilho fora da máscara (fogo, janelas, bloom)
  sprite  (RGBA, sobrepor)    cor = (full - (1 - a) * r1) / a, alfa a = cobertura (matte)
Composição de qualquer combinação: C = bg * produto(S) + soma(L); depois os sprites, do fundo para a frente.
Tudo em 8 bits e no espaço de exibição (o mesmo das imagens que a web vai receber), e cada camada é
gravada recortada na sua caixa, com o deslocamento no manifesto.

Uso:
  python compose.py extract <pasta_raw> <pasta_saida> [webp_q=85]
  python compose.py combine <pasta_saida> <estados vaga:nivel,...> <saida.png> [fonte=png|webp]
  python compose.py compare <a.png> <b.png> <heatmap.png>     (imprime métricas em JSON)
"""
import sys, os, json, glob, hashlib, math
import numpy as np
from PIL import Image

EPS = 1.0 / 255


def load(p, mode='RGB'):
    return np.asarray(Image.open(p).convert(mode), dtype=np.float32) / 255.0


def save(arr, p, mode='RGB', webp_q=None):
    im = Image.fromarray(np.clip(np.round(arr * 255), 0, 255).astype(np.uint8), mode)
    if p.endswith('.webp'):
        im.save(p, 'WEBP', quality=webp_q or 85, method=6, alpha_quality=100, exact=True)
    else:
        im.save(p, optimize=True)
    return p


def bbox(mask, pad=2):
    ys, xs = np.nonzero(mask)
    if len(xs) == 0: return None
    h, w = mask.shape
    return [max(0, int(xs.min()) - pad), max(0, int(ys.min()) - pad), min(w, int(xs.max()) + 1 + pad), min(h, int(ys.max()) + 1 + pad)]


def sha(p):
    return hashlib.sha256(open(p, 'rb').read()).hexdigest()[:16]


def extract(raw, out, webp_q=85):
    os.makedirs(out, exist_ok=True)
    bg = load(os.path.join(raw, 'bg.png'))
    H, W = bg.shape[:2]
    metas = [json.load(open(f, encoding='utf-8')) for f in glob.glob(os.path.join(raw, 'meta-*.json'))]
    cam = metas[0]['camera_location'] if metas else [0, -40, 15]
    slots = {}
    for m in metas: slots.update(m['slots'])
    man = {'size': [W, H], 'camera': metas[0]['camera'] if metas else '', 'variant': metas[0]['variant'] if metas else '',
           'bg': {}, 'slots': {}}
    for ext in ('png', 'webp'):
        p = save(bg, os.path.join(out, f'bg.{ext}'), webp_q=webp_q)
        man['bg'][ext] = {'file': os.path.basename(p), 'bytes': os.path.getsize(p), 'sha256': sha(p)}
    for sname, s in slots.items():
        dist = math.hypot(s['x'] - cam[0], s['y'] - cam[1])
        man['slots'][sname] = {'order_distance': round(dist, 2), 'levels': {}}
        for lv in s['levels']:
            full = load(os.path.join(raw, f'{sname}-{lv}-full.png'))
            r1 = load(os.path.join(raw, f'{sname}-{lv}-r1.png'))
            a = load(os.path.join(raw, f'{sname}-{lv}-matte.png'), 'RGBA')[..., 3:4]
            # Fora da construção (alfa 0) a imagem integral já mostra o chão com a sombra, a oclusão e a luz
            # que ela causa (inclusive AO e GI de tela, que o passe r1 perde). O r1 só estima o chão
            # escondido sob as bordas semitransparentes.
            env = np.where(a <= EPS, full, r1)
            S = np.where(bg > EPS, np.clip(env / np.maximum(bg, EPS), 0, 1), 1.0)
            L = np.clip(env - bg, 0, 1)
            pre = full - (1 - a) * r1
            col = np.where(a > EPS, np.clip(pre / np.maximum(a, EPS), 0, 1), 0)
            rgba = np.concatenate([col, a], axis=2)
            ent = {}
            for kind, arr, mask, mode in (('sombra', S, (S < 1 - EPS * 1.5).any(2), 'RGB'),
                                          ('luz', L, (L > EPS * 1.5).any(2), 'RGB'),
                                          ('sprite', rgba, a[..., 0] > EPS * 0.5, 'RGBA')):
                bb = bbox(mask)
                if not bb: continue
                crop = arr[bb[1]:bb[3], bb[0]:bb[2]]
                ent[kind] = {'box': bb, 'files': {}}
                for ext in ('png', 'webp'):
                    p = save(crop, os.path.join(out, f'{sname}-{lv}-{kind}.{ext}'), mode, webp_q)
                    ent[kind]['files'][ext] = {'file': os.path.basename(p), 'bytes': os.path.getsize(p), 'sha256': sha(p)}
            man['slots'][sname]['levels'][lv] = ent
    json.dump(man, open(os.path.join(out, 'manifest.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    return man


def combine(out, states, dest=None, fonte='png'):
    man = json.load(open(os.path.join(out, 'manifest.json'), encoding='utf-8'))
    C = load(os.path.join(out, man['bg'][fonte]['file']))
    chosen = [(s, l) for s, l in states.items() if l != 'vazio' and l in man['slots'].get(s, {}).get('levels', {})]
    chosen.sort(key=lambda sl: -man['slots'][sl[0]]['order_distance'])
    layers = [man['slots'][s]['levels'][l] for s, l in chosen]
    for ent in layers:
        if 'sombra' in ent:
            x0, y0, x1, y1 = ent['sombra']['box']; C[y0:y1, x0:x1] *= load(os.path.join(out, ent['sombra']['files'][fonte]['file']))
    for ent in layers:
        if 'luz' in ent:
            x0, y0, x1, y1 = ent['luz']['box']; C[y0:y1, x0:x1] += load(os.path.join(out, ent['luz']['files'][fonte]['file']))
    C = np.clip(C, 0, 1)
    for ent in layers:
        if 'sprite' in ent:
            x0, y0, x1, y1 = ent['sprite']['box']
            sp = load(os.path.join(out, ent['sprite']['files'][fonte]['file']), 'RGBA')
            a = sp[..., 3:4]
            C[y0:y1, x0:x1] = C[y0:y1, x0:x1] * (1 - a) + sp[..., :3] * a
    if dest: save(C, dest)
    return C


def compare(a, b, heat=None, thr=8):
    A = load(a) if isinstance(a, str) else a
    Bm = load(b) if isinstance(b, str) else b
    d = np.abs(A - Bm).max(axis=2) * 255
    over = d > thr
    res = {'pct_over_thr': round(float(over.mean() * 100), 3), 'thr': thr, 'mean_abs': round(float(d.mean()), 3),
           'p99': round(float(np.percentile(d, 99)), 2), 'p999': round(float(np.percentile(d, 99.9)), 2), 'max': round(float(d.max()), 1),
           'box_over_thr': bbox(over, 0)}
    if heat:
        base = (Bm.mean(axis=2, keepdims=True) * 0.35)
        hm = np.clip(d / 32.0, 0, 1)[..., None]
        col = np.concatenate([hm, hm * 0.25, 1 - hm * 0.0 - 0.75 * (hm > 0)], axis=2) * (hm > 0.01)
        img = np.where(hm > 0.01, np.clip(base + col * 0.9, 0, 1), base)
        save(img, heat)
    return res


def parse_states(s):
    return dict(p.split(':') for p in s.split(',') if p)


if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'extract':
        q = int(sys.argv[4].split('=')[1]) if len(sys.argv) > 4 else 85
        m = extract(sys.argv[2], sys.argv[3], q)
        print(json.dumps({k: list(v['levels']) for k, v in m['slots'].items()}))
    elif cmd == 'combine':
        fonte = sys.argv[5].split('=')[1] if len(sys.argv) > 5 else 'png'
        combine(sys.argv[2], parse_states(sys.argv[3]), sys.argv[4], fonte)
    elif cmd == 'compare':
        print(json.dumps(compare(sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else None)))
