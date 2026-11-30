"""Inventário dos assets usados pelas cenas, com licença e origem.
Uso: python inventory.py <camp.json> <saida.json>"""
import sys, os, json, re, glob, hashlib

cfg_path, out = sys.argv[1], sys.argv[2]
base = os.path.dirname(cfg_path)
ROOT = 'D:/Projetos/LMUP-poc'
PACKS = {
 'megakit': {'pacote': 'Medieval Village MegaKit (Standard)', 'autor': 'Quaternius', 'licenca': 'CC0 1.0',
             'origem': 'https://opengameart.org/content/medieval-village-megakit', 'zip': 'downloads/megakit/medieval_village_megakitstandard.zip',
             'licenca_arquivo': 'assets/megakit/License_Standard.txt'},
 'nature': {'pacote': 'Stylized Nature MegaKit (Standard)', 'autor': 'Quaternius', 'licenca': 'CC0 1.0',
            'origem': 'https://opengameart.org/content/stylized-nature-megakit', 'zip': 'downloads/nature/stylized_nature_megakitstandard.zip',
            'licenca_arquivo': 'assets/nature/License_Standard.txt'},
 'props': {'pacote': 'Fantasy Props MegaKit (Standard)', 'autor': 'Quaternius', 'licenca': 'CC0 1.0',
           'origem': 'https://opengameart.org/content/fantasy-props-megakit', 'zip': 'downloads/props/fantasy_props_megakitstandard.zip',
           'licenca_arquivo': 'assets/props/License_Standard.txt'},
 'personagem': {'pacote': 'Universal Base Characters (Standard)', 'autor': 'Quaternius', 'licenca': 'CC0 1.0',
                'origem': 'https://quaternius.itch.io/universal-base-characters', 'zip': 'downloads/characters/Universal Base Characters[Standard].zip',
                'licenca_arquivo': 'assets/characters/Universal Base Characters[Standard]/License_Standard.txt',
                'usados': ['Superhero_Male_FullBody (só cabeça, olhos e sobrancelhas)', 'Hair_SimpleParted', 'Hair_Beard']},
 'roupas': {'pacote': 'Modular Character Outfits - Fantasy (Standard)', 'autor': 'Quaternius', 'licenca': 'CC0 1.0',
            'origem': 'https://quaternius.itch.io/modular-character-outfits-fantasy', 'zip': 'downloads/outfits/Modular Character Outfits - Fantasy[Standard].zip',
            'licenca_arquivo': 'assets/outfits/Modular Character Outfits - Fantasy[Standard]/License_Standard.txt', 'usados': ['Male_Peasant']},
 'animacao': {'pacote': 'Universal Animation Library (Standard)', 'autor': 'Quaternius', 'licenca': 'CC0 1.0',
              'origem': 'https://opengameart.org/content/universal-animation-library', 'zip': 'downloads/anim/universal_animation_librarystandard.zip',
              'licenca_arquivo': 'assets/anim/Animation Library[Standard]/License.txt',
              'usados': ['Idle_Loop', 'Idle_Talking_Loop', 'Walk_Loop', 'Sitting_Idle_Loop', 'Fixing_Kneeling', 'Interact', 'Idle_Torch_Loop']},
}
POLY = {'pacote': 'Poly Haven (texturas e céus HDRI)', 'autor': 'Poly Haven', 'licenca': 'CC0 1.0', 'origem': 'https://polyhaven.com'}

used = {}
def walk(x):
    if isinstance(x, dict):
        for k, v in x.items():
            if k in ('a', 'asset') and isinstance(v, str) and '/' in v: used.setdefault(v.split('/')[0], set()).add(v.split('/')[1])
            elif k == 'assets' and isinstance(v, list):
                for a in v: used.setdefault(a.split('/')[0], set()).add(a.split('/')[1])
            else: walk(v)
    elif isinstance(x, list):
        for v in x: walk(v)
cfg = json.load(open(cfg_path, encoding='utf-8')); walk(cfg)
for s in cfg['slots'].values(): walk(json.load(open(os.path.join(base, s['prefab']), encoding='utf-8')))
used.setdefault('nature', set()).update({'Pebble_Round_1', 'Pebble_Round_3', 'Pebble_Square_2'})  # anel da fogueira (lib_proc.fire)
code_tex = {'megakit': ['T_WoodTrim (madeira das peças por código)', 'T_RockTrim (blocos, rocha cortada, entulho)'],
            'nature': ['Bark_NormalTree (casca das toras)']}

def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for c in iter(lambda: f.read(1 << 20), b''): h.update(c)
    return h.hexdigest()

rows = []
for k, P in PACKS.items():
    z = os.path.join(ROOT, P['zip'])
    r = dict(P, chave=k, zip_bytes=os.path.getsize(z), zip_sha256=sha(z), licenca_confere=None)
    lf = os.path.join(ROOT, P['licenca_arquivo'])
    if os.path.exists(lf):
        t = open(lf, encoding='utf-8', errors='replace').read()
        r['licenca_confere'] = bool(re.search(r'CC0|Creative Commons Zero|public domain', t, re.I))
    if k in used: r['usados'] = sorted(used[k])
    if k in code_tex: r['texturas_em_pecas_por_codigo'] = code_tex[k]
    rows.append(r)
ph = sorted({os.path.basename(os.path.dirname(p)) for p in glob.glob(f'{ROOT}/downloads/polyhaven/*/*')})
rows.append(dict(POLY, chave='polyhaven', usados=ph, zip_bytes=sum(os.path.getsize(p) for p in glob.glob(f'{ROOT}/downloads/polyhaven/*/*'))))
rows.append({'chave': 'codigo', 'pacote': 'Peças geradas por código (tools/camp/lib_proc.py)', 'autor': 'esta prova', 'licenca': 'código próprio',
             'usados': ['toras e pilhas', 'pranchas', 'esteios, vigas e telhado de tábuas', 'cavalete e serra de traçar', 'tenda de lona',
                        'quadro de couro e varal', 'fogueira e tocha', 'alvo, lança, arco', 'blocos de pedra', 'bancadas de rocha cortada',
                        'tripé e guindaste', 'andaime', 'estacas com corda', 'montes de pó de serra e entulho']})
json.dump(rows, open(out, 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
for r in rows: print(r['chave'], r.get('licenca'), r.get('licenca_confere'), len(r.get('usados', [])), r.get('zip_bytes'))
