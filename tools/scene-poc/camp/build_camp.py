"""Acampamento integrado: monta o ambiente uma vez e renderiza estados.

Uso: run-blender.sh build_camp.py <camp.json> <variante> <camera> <modo> <saida> [opções]

Modos:
  full    <saida.png>  estados=serraria:n2,caca:n1,...   render integral de uma combinação
  layers  <pasta>      [vagas=serraria:obra|n1|n2,caca:...] (padrão: todas as vagas e níveis)
          gera bg.png e, para cada vaga e nível: <vaga>-<nivel>-full.png (fundo + só esta construção),
          -r1.png (a mesma cena com a construção invisível à câmera: sombra e luz que ela lança) e
          -matte.png (cobertura da construção, com o ambiente como recorte). O compose.py transforma
          isso em camadas sombra/luz/sprite.
Opções: samples=N  res=0.5 (escala de resolução)
"""
import bpy, sys, os, json, time, math
sys.path.insert(0, os.path.dirname(__file__))
from mathutils import Vector
from lib_env import Env
import lib_proc as P

args = sys.argv[sys.argv.index('--') + 1:]
cfg_path, variant, cam_name, mode, out = args[:5]
opts = dict(a.split('=', 1) for a in args[5:])
cfg = json.load(open(cfg_path, encoding='utf-8'))
base_dir = os.path.dirname(cfg_path)
if 'samples' in opts: cfg['samples'] = int(opts['samples'])
if 'res' in opts: cfg['res_scale'] = float(opts['res'])

t0 = time.time()
env = Env(cfg, variant)
env.build()
build_time = time.time() - t0
prefabs = {}


def prefab(slot):
    f = cfg['slots'][slot]['prefab']
    if f not in prefabs:
        prefabs[f] = json.load(open(os.path.join(base_dir, f), encoding='utf-8'))
    return prefabs[f]


def items_for(pf, level):
    out = []
    for it in pf['levels'][level]:
        if it.get('t') == 'group': out += items_for_group(pf, it['g'])
        else: out.append(it)
    return out


def items_for_group(pf, g):
    out = []
    for it in pf['groups'][g]:
        if it.get('t') == 'group': out += items_for_group(pf, it['g'])
        else: out.append(it)
    return out


_built = {}


def build_slot(slot, level):
    """Constrói (uma vez) a coleção da vaga no nível pedido, fora da cena."""
    key = (slot, level)
    if key in _built: return _built[key]
    S = cfg['slots'][slot]
    coll = bpy.data.collections.new(f'{slot}-{level}')
    par = bpy.data.objects.new(f'vaga-{slot}-{level}', None)
    par.location = (S['x'], S['y'], env.height(S['x'], S['y']))
    par.rotation_euler = (0, 0, math.radians(S.get('rot', 0)))
    coll.objects.link(par)
    B = P.Builder(env, coll, par, seed=hash((slot, level)) % 10000)
    pf = prefab(slot)
    if pf.get('kind') == 'character':
        import lib_char
        lib_char.build(env, B, pf, level)
    else:
        for it in items_for(pf, level):
            if 'variants' in it and variant not in it['variants']: continue
            if 'not_variants' in it and variant in it['not_variants']: continue
            it = dict(it); t = it.pop('t', 'asset'); it.pop('variants', None); it.pop('not_variants', None); it.pop('note', None)
            if t == 'asset':
                B.asset(it['a'], it.get('at', (0, 0, 0)), it.get('rot', 0), it.get('s', 1), it.get('tilt', (0, 0)))
            else:
                P.PRIMS[t](B, **it)
    _built[key] = coll
    return coll


def link(coll):
    if coll.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(coll)


def unlink(coll):
    if coll.name in bpy.context.scene.collection.children: bpy.context.scene.collection.children.unlink(coll)


def set_cam_visible(coll, vis):
    for o in coll.all_objects:
        o.visible_camera = vis


timings = []


def render(path, label):
    s = time.time()
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    timings.append({'file': os.path.basename(path), 'label': label, 'seconds': round(time.time() - s, 2)})
    print('RENDER_OK', path, timings[-1]['seconds'])


def render_matte(path, coll):
    """Cobertura da construção: o ambiente vira recorte (holdout), fundo transparente, sem pós."""
    sc = bpy.context.scene
    lc = bpy.context.view_layer.layer_collection.children['ambiente']
    keep = (sc.eevee.taa_render_samples, sc.eevee.use_raytracing, sc.use_nodes, sc.render.film_transparent, sc.render.image_settings.color_mode)
    lc.holdout = True
    if env.fog_obj: env.fog_obj.hide_render = True
    sc.eevee.taa_render_samples = 32; sc.eevee.use_raytracing = False; sc.use_nodes = False
    sc.render.film_transparent = True; sc.render.image_settings.color_mode = 'RGBA'
    render(path, 'matte')
    lc.holdout = False
    if env.fog_obj: env.fog_obj.hide_render = False
    (sc.eevee.taa_render_samples, sc.eevee.use_raytracing, sc.use_nodes, sc.render.film_transparent, sc.render.image_settings.color_mode) = keep


def parse_states(s):
    res = {}
    for part in filter(None, s.split(',')):
        k, v = part.split(':'); res[k] = v
    return res


# pré-constrói tudo o que será usado antes de ajustar materiais e câmera
if mode == 'full':
    states = parse_states(opts.get('estados', ''))
    colls = [build_slot(k, v) for k, v in states.items() if v != 'vazio']
elif mode == 'layers':
    want = {}
    if 'vagas' in opts:
        for part in opts['vagas'].split(','):
            k, v = part.split(':'); want[k] = v.split('|')
    else:
        for k in cfg['slots']:
            if cfg['slots'][k].get('layer', True): want[k] = list(prefab(k)['levels'].keys())
    for k, lv in want.items():
        for v in lv: build_slot(k, v)
env.grade_materials()
env.camera(cam_name)
env.render_settings()
env.post()
setup_time = time.time() - t0

if mode == 'full':
    for c in colls: link(c)
    render(out, 'full')
elif mode == 'layers':
    os.makedirs(out, exist_ok=True)
    if opts.get('bg', '1') == '1': render(os.path.join(out, 'bg.png'), 'bg')
    for k, lv in want.items():
        for v in lv:
            c = build_slot(k, v); link(c)
            render(os.path.join(out, f'{k}-{v}-full.png'), 'full')
            set_cam_visible(c, False)
            render(os.path.join(out, f'{k}-{v}-r1.png'), 'r1')
            set_cam_visible(c, True)
            render_matte(os.path.join(out, f'{k}-{v}-matte.png'), c)
            unlink(c)
    meta = {'variant': variant, 'camera': cam_name, 'build_s': round(build_time, 1), 'setup_s': round(setup_time, 1),
            'total_s': round(time.time() - t0, 1), 'renders': timings,
            'slots': {k: {'x': cfg['slots'][k]['x'], 'y': cfg['slots'][k]['y'], 'levels': lv} for k, lv in want.items()},
            'camera_location': cfg['cameras'][cam_name]['location']}
    with open(os.path.join(out, f'meta-{"-".join(want) if "vagas" in opts else "all"}.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, indent=1, ensure_ascii=False)
print('TOTAL', round(time.time() - t0, 1), 's; montagem', round(build_time, 1), 's')
