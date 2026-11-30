"""Pipeline de ponta a ponta do acampamento (um comando, sem passo manual).

Uso: python tools/camp/pipeline.py <camp.json> <pasta_saida> [variantes=ermos,noite] [cameras=desktop,mobile]
                                   [combos=arquivo.json] [so_camadas=0|1] [webp_q=85]
Para cada variante e câmera:
  1. Blender (build_camp.py layers): fundo + cada vaga em cada nível -> raw/<v>/<cam>/
  2. compose.py extract: camadas sombra/luz/sprite recortadas, PNG e WebP, manifest.json -> camadas/<v>/<cam>/
  3. Blender (build_camp.py full): render integral de cada combinação de comparação -> integral/<v>/<cam>/
  4. compose.py combine + compare: composição a partir das camadas (PNG e WebP) e desvios -> comparacao/<v>/<cam>/
Grava relatorio.json com tempos de cada etapa, tamanhos e métricas.
"""
import sys, os, json, time, subprocess
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
import compose as K

ROOT = 'D:/Projetos/LMUP-poc'
cfg_path, out = sys.argv[1], sys.argv[2]
opts = dict(a.split('=', 1) for a in sys.argv[3:])
variants = opts.get('variantes', 'ermos,noite').split(',')
cams = opts.get('cameras', 'desktop,mobile').split(',')
q = int(opts.get('webp_q', 85))
combos = json.load(open(opts['combos'], encoding='utf-8')) if 'combos' in opts else {
    'A-misto': 'armazem:n2,caca:n1,serraria:obra,pedreira:n2,caseiro:parado',
    'B-misto': 'armazem:obra,caca:n2,serraria:n2,pedreira:n1',
    'C-tudo-n2': 'armazem:n2,caca:n2,serraria:n2,pedreira:n2,caseiro:falando',
    'D-tudo-n1': 'armazem:n1,caca:n1,serraria:n1,pedreira:n1,caseiro:na-serraria',
    'E-tudo-obra': 'armazem:obra,caca:obra,serraria:obra,pedreira:obra'}
blender = lambda *a: subprocess.run(['bash', f'{ROOT}/tools/run-blender.sh', f'{ROOT}/tools/camp/build_camp.py', cfg_path, *a],
                                    capture_output=True, text=True)
report = {'inicio': time.strftime('%Y-%m-%d %H:%M:%S'), 'webp_q': q, 'execucoes': []}


def log(msg):
    print(time.strftime('%H:%M:%S'), msg, flush=True)


for v in variants:
    for cam in cams:
        ent = {'variante': v, 'camera': cam}
        raw = f'{out}/raw/{v}/{cam}'; lay = f'{out}/camadas/{v}/{cam}'; integ = f'{out}/integral/{v}/{cam}'; cmpd = f'{out}/comparacao/{v}/{cam}'
        for d in (raw, lay, integ, cmpd): os.makedirs(d, exist_ok=True)
        s = time.time(); r = blender(v, cam, 'layers', raw)
        open(f'{raw}/blender.log', 'w', encoding='utf-8').write(r.stdout[-20000:] + r.stderr[-5000:])
        if r.returncode: raise SystemExit(f'falha no Blender (camadas {v}/{cam}); ver {raw}/blender.log')
        ent['camadas_s'] = round(time.time() - s, 1); log(f'{v}/{cam}: camadas em {ent["camadas_s"]} s')
        s = time.time(); man = K.extract(raw, lay, q); ent['extracao_s'] = round(time.time() - s, 1)
        sizes = {'png': 0, 'webp': 0}; n_files = 0
        for ext in sizes: sizes[ext] += man['bg'][ext]['bytes']
        for sl in man['slots'].values():
            for lv in sl['levels'].values():
                for k in lv.values():
                    n_files += 1
                    for ext in sizes: sizes[ext] += k['files'][ext]['bytes']
        ent['camadas'] = {'arquivos_por_formato': n_files + 1, 'bytes': sizes, 'bg_bytes': {e: man['bg'][e]['bytes'] for e in sizes}}
        bgp = K.load(f'{lay}/bg.png'); bgw = K.load(f'{lay}/bg.webp')
        ent['webp_fundo_vs_png'] = K.compare(bgw, bgp)
        if opts.get('so_camadas') == '1':
            report['execucoes'].append(ent); continue
        ent['comparacoes'] = {}
        for name, st in combos.items():
            s = time.time(); r = blender(v, cam, 'full', f'{integ}/{name}.png', f'estados={st.replace(",", ",")}')
            if r.returncode: raise SystemExit(f'falha no Blender (integral {name}); {r.stderr[-2000:]}')
            t_full = round(time.time() - s, 1)
            states = K.parse_states(st)
            s = time.time(); Cp = K.combine(lay, states, f'{cmpd}/{name}-composto.png', 'png'); t_comp = round(time.time() - s, 2)
            Cw = K.combine(lay, states, f'{cmpd}/{name}-composto-webp.png', 'webp')
            F = K.load(f'{integ}/{name}.png')
            Image.open(f'{integ}/{name}.png').save(f'{integ}/{name}.webp', 'WEBP', quality=q, method=6)
            Fw = K.load(f'{integ}/{name}.webp')
            ent['comparacoes'][name] = {'estados': st, 'integral_s': t_full, 'composicao_s': t_comp,
                                        'png_vs_integral': K.compare(Cp, F, f'{cmpd}/{name}-desvio.png'),
                                        'webp_vs_integral_webp': K.compare(Cw, Fw),
                                        'webp_vs_integral_png': K.compare(Cw, F)}
            log(f'{v}/{cam} {name}: {ent["comparacoes"][name]["png_vs_integral"]}')
        report['execucoes'].append(ent)
        json.dump(report, open(f'{out}/relatorio.json', 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
report['fim'] = time.strftime('%Y-%m-%d %H:%M:%S')
json.dump(report, open(f'{out}/relatorio.json', 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
log('fim')
