"""Monta a cena com ambiente construído (terreno com relevo, céu HDRI, vegetação distribuída,
atmosfera e luz) e renderiza. Tudo vem do JSON e de assets CC0; nada é modelado à mão.

Uso: run-blender.sh build_env.py <ambiente.json> <variante> <estado> <saida.png> [camera]

Garantias mantidas da prova anterior:
- a construção usa as mesmas peças e posições (estados no JSON);
- a câmera e o ambiente são idênticos entre estados (só a construção muda);
- sorteios com semente fixa e relevo por função determinística (mathutils.noise).
"""
import bpy, sys, os, json, math, random
from mathutils import Vector, noise

args = sys.argv[sys.argv.index('--') + 1:]
cfg_path, variant, state, out = args[:4]
cam_name = args[4] if len(args) > 4 else 'hero'
cfg = json.load(open(cfg_path, encoding='utf-8'))
V = cfg['variants'][variant]
kits = cfg['kits']
seed = cfg.get('seed', 7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
root = bpy.data.collections.new('cena'); scene.collection.children.link(root)

# ---------- Relevo: função determinística, plana perto da construção ----------
T = V['terrain']
def smooth(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)

def height(x, y):
    d = math.hypot(x - T.get('cx', 0), y - T.get('cy', 0))
    flat = smooth(T['flat_r0'], T['flat_r1'], d)
    p = Vector((x * T['freq'], y * T['freq'], seed * 0.37))
    h = noise.fractal(p, 0.9, 2.0, 4, noise_basis='PERLIN_ORIGINAL') * T['amp'] * flat
    ring = smooth(T['ring_r0'], T['ring_r1'], d)
    if ring > 0:
        q = Vector((x * T['ring_freq'], y * T['ring_freq'], 3.1))
        h += ring * T['ring_amp'] * (0.55 + 0.45 * noise.fractal(q, 0.7, 2.1, 5, noise_basis='PERLIN_ORIGINAL'))
    return h

bpy.ops.mesh.primitive_grid_add(x_subdivisions=T['subdiv'], y_subdivisions=T['subdiv'], size=T['size'])
ground = bpy.context.object; ground.name = 'terreno'
for v in ground.data.vertices:
    v.co.z = height(v.co.x, v.co.y)
for poly in ground.data.polygons:
    poly.use_smooth = True
for c in list(ground.users_collection): c.objects.unlink(ground)
root.objects.link(ground)

# Material do terreno: duas texturas CC0 misturadas por máscara de ruído; rocha nas encostas.
def tex_nodes(nt, name, scale, mapping):
    d = os.path.join(cfg['textures'], name)
    out = {}
    for m, cs in (('Diffuse', 'sRGB'), ('nor_gl', 'Non-Color'), ('Rough', 'Non-Color')):
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = bpy.data.images.load(os.path.join(d, f'{name}_{m}_1k.jpg'))
        n.image.colorspace_settings.name = cs
        sc = nt.nodes.new('ShaderNodeMapping'); sc.inputs['Scale'].default_value = (scale, scale, scale)
        nt.links.new(mapping, sc.inputs['Vector']); nt.links.new(sc.outputs['Vector'], n.inputs['Vector'])
        out[m] = n
    return out

G = V['ground']
gm = bpy.data.materials.new('terreno'); gm.use_nodes = True; nt = gm.node_tree
bsdf = nt.nodes['Principled BSDF']
coord = nt.nodes.new('ShaderNodeTexCoord')
a = tex_nodes(nt, G['tex_a'], G['scale_a'], coord.outputs['Object'])
b = tex_nodes(nt, G['tex_b'], G['scale_b'], coord.outputs['Object'])
msk = nt.nodes.new('ShaderNodeTexNoise'); msk.inputs['Scale'].default_value = G.get('mask_scale', 0.06)
msk.inputs['Detail'].default_value = 6
nt.links.new(coord.outputs['Object'], msk.inputs['Vector'])
mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.42; mr.inputs['From Max'].default_value = 0.58
nt.links.new(msk.outputs['Fac'], mr.inputs['Value'])
# encosta: normal Z baixo -> mais da textura B (rocha)
geo = nt.nodes.new('ShaderNodeNewGeometry')
sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Normal'], sep.inputs['Vector'])
slope = nt.nodes.new('ShaderNodeMapRange'); slope.inputs['From Min'].default_value = 0.93; slope.inputs['From Max'].default_value = 0.80
nt.links.new(sep.outputs['Z'], slope.inputs['Value'])
mx = nt.nodes.new('ShaderNodeMath'); mx.operation = 'MAXIMUM'
nt.links.new(mr.outputs['Result'], mx.inputs[0]); nt.links.new(slope.outputs['Result'], mx.inputs[1])
def mixc(x, y, fac, dtype='RGBA'):
    m = nt.nodes.new('ShaderNodeMix'); m.data_type = dtype
    nt.links.new(fac, m.inputs['Factor'])
    i = (6, 7) if dtype == 'RGBA' else (2, 3)
    nt.links.new(x, m.inputs[i[0]]); nt.links.new(y, m.inputs[i[1]])
    return m.outputs[2] if dtype == 'RGBA' else m.outputs[0]
col = mixc(a['Diffuse'].outputs['Color'], b['Diffuse'].outputs['Color'], mx.outputs[0])
hsv = nt.nodes.new('ShaderNodeHueSaturation')
hsv.inputs['Hue'].default_value, hsv.inputs['Saturation'].default_value, hsv.inputs['Value'].default_value = G.get('hsv', [0.5, 1, 1])
nt.links.new(col, hsv.inputs['Color'])
tint = nt.nodes.new('ShaderNodeMix'); tint.data_type = 'RGBA'; tint.blend_type = 'MULTIPLY'; tint.inputs['Factor'].default_value = 1
nt.links.new(hsv.outputs['Color'], tint.inputs[6]); tint.inputs[7].default_value = (*G.get('tint', [1, 1, 1]), 1)
nt.links.new(tint.outputs[2], bsdf.inputs['Base Color'])
rough = mixc(a['Rough'].outputs['Color'], b['Rough'].outputs['Color'], mx.outputs[0])
nt.links.new(rough, bsdf.inputs['Roughness'])
nrm = mixc(a['nor_gl'].outputs['Color'], b['nor_gl'].outputs['Color'], mx.outputs[0])
nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = G.get('normal', 0.6)
nt.links.new(nrm, nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
bsdf.inputs['Specular IOR Level'].default_value = 0.2
ground.data.materials.append(gm)

# ---------- Peças do kit (construção, acessórios) ----------
_cache = {}
def load(asset):
    if asset in _cache: return _cache[asset]
    kit, name = asset.split('/')
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(kits[kit], name + '.gltf'))
    new = [o for o in bpy.data.objects if o not in before]
    coll = bpy.data.collections.new('src_' + name)
    for o in new:
        for c in o.users_collection: c.objects.unlink(o)
        coll.objects.link(o)
    _cache[asset] = coll
    return coll

def place(p, on_ground=True):
    coll = load(p['asset'])
    inst = bpy.data.objects.new(p['asset'], None)
    inst.instance_type = 'COLLECTION'; inst.instance_collection = coll
    x, y = p.get('x', 0), p.get('y', 0)
    z = p.get('z', 0) + (height(x, y) if on_ground and 'z' not in p else 0)
    inst.location = (x, y, z)
    inst.rotation_euler = (p.get('tilt', 0), 0, math.radians(p.get('rot', 0)))
    s = p.get('scale', 1); inst.scale = (s, s, s)
    root.objects.link(inst)

for p in cfg['common']: place(p)
for p in cfg['states'][state]: place(p, on_ground=False)
for p in V.get('extra', []): place(p)

# Vegetação e pedras: amostragem com distância mínima, densidade por ruído (manchas),
# zonas proibidas e altura do relevo. Sementes fixas.
for k, sc in enumerate(V['scatter']):
    rnd = random.Random(seed * 100 + k)
    pts = []
    tries = 0
    while len(pts) < sc['count'] and tries < sc['count'] * 60:
        tries += 1
        x = rnd.uniform(*sc['x']); y = rnd.uniform(*sc['y'])
        if any(abs(x - a[0]) < a[2] and abs(y - a[1]) < a[3] for a in sc.get('avoid', [])): continue
        if sc.get('clump'):
            n = noise.noise(Vector((x * sc['clump'], y * sc['clump'], k * 1.7)))
            if n < sc.get('clump_min', 0.0): continue
        md = sc.get('min_dist', 0)
        if md and any((x - px) ** 2 + (y - py) ** 2 < md * md for px, py in pts): continue
        pts.append((x, y))
    for x, y in pts:
        place({'asset': rnd.choice(sc['assets']), 'x': x, 'y': y, 'rot': rnd.uniform(0, 360),
               'scale': rnd.uniform(*sc.get('scale', [1, 1])), 'z': height(x, y) + sc.get('sink', 0)}, on_ground=False)

# ---------- Materiais do kit por variante ----------
for m in bpy.data.materials:
    base = m.name.split('.')[0]
    if not m.use_nodes: continue
    nt2 = m.node_tree
    b2 = next((n for n in nt2.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not b2: continue
    h = V.get('material_hsv', {}).get(base)
    if h and b2.inputs['Base Color'].is_linked:
        src = b2.inputs['Base Color']; frm = src.links[0].from_socket
        hn = nt2.nodes.new('ShaderNodeHueSaturation')
        hn.inputs['Hue'].default_value, hn.inputs['Saturation'].default_value, hn.inputs['Value'].default_value = h
        nt2.links.new(frm, hn.inputs['Color']); nt2.links.new(hn.outputs['Color'], src)
    tn = V.get('material_tint', {}).get(base)
    if tn:
        src = b2.inputs['Base Color']
        mt = nt2.nodes.new('ShaderNodeMix'); mt.data_type = 'RGBA'; mt.blend_type = 'MULTIPLY'
        mt.inputs['Factor'].default_value = 1.0; mt.inputs[7].default_value = (*tn, 1)
        if src.is_linked: nt2.links.new(src.links[0].from_socket, mt.inputs[6])
        else: mt.inputs[6].default_value = src.default_value
        nt2.links.new(mt.outputs[2], src)
    e = V.get('emissive', {}).get(base)
    if e:
        b2.inputs['Emission Color'].default_value = (*e[:3], 1); b2.inputs['Emission Strength'].default_value = e[3]

# ---------- Céu, atmosfera e luz ----------
W = V['world']
world = bpy.data.worlds.new('mundo'); world.use_nodes = True; scene.world = world
wn = world.node_tree
bg = wn.nodes['Background']; env = wn.nodes.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(W['hdri'])
mp = wn.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, 0, math.radians(W.get('rotation', 0)))
tc = wn.nodes.new('ShaderNodeTexCoord')
wn.links.new(tc.outputs['Generated'], mp.inputs['Vector']); wn.links.new(mp.outputs['Vector'], env.inputs['Vector'])
wn.links.new(env.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = W['strength']
if W.get('fog_density'):
    # Névoa como caixa de volume limitada (no EEVEE 4.2+ o volume do mundo é infinito e apaga o céu).
    fb = W.get('fog_box', [260, 260, 30])
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 20, fb[2] / 2 - 2))
    box = bpy.context.object; box.name = 'neblina'; box.scale = fb
    for c in list(box.users_collection): c.objects.unlink(box)
    root.objects.link(box)
    fm = bpy.data.materials.new('neblina'); fm.use_nodes = True; fnt = fm.node_tree
    fnt.nodes.remove(fnt.nodes['Principled BSDF'])
    vol = fnt.nodes.new('ShaderNodeVolumePrincipled')
    vol.inputs['Density'].default_value = W['fog_density']
    vol.inputs['Color'].default_value = (*W.get('fog_color', [0.8, 0.8, 0.8]), 1)
    vol.inputs['Anisotropy'].default_value = W.get('fog_anisotropy', 0.4)
    if W.get('fog_height'):
        # mais densa perto do chão: densidade cai com a altura (coordenada do objeto)
        tc2 = fnt.nodes.new('ShaderNodeTexCoord'); sx = fnt.nodes.new('ShaderNodeSeparateXYZ')
        fnt.links.new(tc2.outputs['Object'], sx.inputs['Vector'])
        mr2 = fnt.nodes.new('ShaderNodeMapRange'); mr2.inputs['From Min'].default_value = -0.5
        mr2.inputs['From Max'].default_value = -0.5 + W['fog_height']
        mr2.inputs['To Min'].default_value = W['fog_density']; mr2.inputs['To Max'].default_value = W['fog_density'] * 0.15
        fnt.links.new(sx.outputs['Z'], mr2.inputs['Value']); fnt.links.new(mr2.outputs['Result'], vol.inputs['Density'])
    fnt.links.new(vol.outputs['Volume'], fnt.nodes['Material Output'].inputs['Volume'])
    box.data.materials.append(fm)

L = V['sun']
sun = bpy.data.objects.new('sol', bpy.data.lights.new('sol', 'SUN'))
sun.data.energy = L['energy']; sun.data.color = L['color']; sun.data.angle = math.radians(L.get('softness', 1.5))
sun.rotation_euler = [math.radians(x) for x in L['rotation']]
root.objects.link(sun)
for i, lp in enumerate(V.get('lights', [])):
    ld = bpy.data.lights.new(f'luz{i}', lp.get('type', 'POINT'))
    ld.energy = lp['energy']; ld.color = lp['color']; ld.shadow_soft_size = lp.get('radius', 0.3)
    lo = bpy.data.objects.new(f'luz{i}', ld); lo.location = lp['location']; root.objects.link(lo)

# ---------- Câmera ----------
C = cfg['cameras'][cam_name]
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
cam.location = C['location']
tgt = Vector(C['target']); d = tgt - Vector(C['location'])
cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
cam.data.lens = C.get('lens', 50)
if C.get('dof'):
    cam.data.dof.use_dof = True; cam.data.dof.focus_distance = d.length; cam.data.dof.aperture_fstop = C['dof']
root.objects.link(cam); scene.camera = cam
scene.render.resolution_x, scene.render.resolution_y = C['resolution']
scene.render.resolution_percentage = 100

# ---------- Render (EEVEE com raytracing, sombras suaves, volumes) ----------
R = V.get('render', {})
scene.render.engine = 'BLENDER_EEVEE_NEXT'
ee = scene.eevee
ee.taa_render_samples = R.get('samples', 96)
ee.use_raytracing = R.get('raytracing', True)
ee.use_fast_gi = R.get('fast_gi', True)
ee.fast_gi_distance = R.get('fast_gi_distance', 4.0)
ee.use_shadows = True
ee.shadow_ray_count = R.get('shadow_rays', 2); ee.shadow_step_count = R.get('shadow_steps', 8)
ee.volumetric_end = R.get('volumetric_end', 160); ee.volumetric_tile_size = R.get('volumetric_tile', '8')
ee.volumetric_samples = R.get('volumetric_samples', 64)
ee.use_volumetric_shadows = R.get('volumetric_shadows', True)
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = R.get('look', 'AgX - Medium High Contrast')
scene.view_settings.exposure = R.get('exposure', 0)

P = V.get('post', {})
if P:
    scene.use_nodes = True
    t = scene.node_tree; rl = t.nodes['Render Layers']; comp = t.nodes['Composite']; last = rl.outputs['Image']
    if P.get('glare'):
        gl = t.nodes.new('CompositorNodeGlare'); gl.glare_type = 'FOG_GLOW'; gl.quality = 'HIGH'
        gl.threshold = P['glare'].get('threshold', 1.0); gl.size = P['glare'].get('size', 7)
        t.links.new(last, gl.inputs['Image']); last = gl.outputs['Image']
    if P.get('grade'):
        g = P['grade']; cb = t.nodes.new('CompositorNodeColorBalance'); cb.correction_method = 'LIFT_GAMMA_GAIN'
        cb.lift, cb.gamma, cb.gain = g['lift'], g['gamma'], g['gain']
        t.links.new(last, cb.inputs['Image']); last = cb.outputs['Image']
    if P.get('vignette'):
        el = t.nodes.new('CompositorNodeEllipseMask'); el.width = 1.0; el.height = 0.95
        bl = t.nodes.new('CompositorNodeBlur'); bl.size_x = bl.size_y = 250; bl.filter_type = 'GAUSS'
        t.links.new(el.outputs['Mask'], bl.inputs['Image'])
        mv = t.nodes.new('CompositorNodeMixRGB'); mv.blend_type = 'MULTIPLY'; mv.inputs['Fac'].default_value = P['vignette']
        t.links.new(last, mv.inputs[1]); t.links.new(bl.outputs['Image'], mv.inputs[2]); last = mv.outputs['Image']
    t.links.new(last, comp.inputs['Image'])

scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
print('RENDER_OK', out)
