"""Monta e renderiza uma cena do LMUP a partir de um arquivo JSON, sem trabalho manual.

Uso: run-blender.sh build_scene.py <cena.json> <estado> <estilo> <saida.png> [camera]
- cena.json: terreno, luz, câmeras, peças comuns e peças de cada estado.
- estado: chave em "states" (ex.: obra, pronta). As peças de "common" entram sempre.
- estilo: chave em "styles" (ex.: pbr, toon, gravura).
Todas as peças vêm dos kits CC0 do Quaternius (glTF). Nenhuma geometria é modelada aqui
além do chão (um plano).
"""
import bpy, sys, os, json, math, random

args = sys.argv[sys.argv.index('--') + 1:]
cfg_path, state, style, out = args[:4]
cam_name = args[4] if len(args) > 4 else 'main'
cfg = json.load(open(cfg_path, encoding='utf-8'))
kits = cfg['kits']
random.seed(cfg.get('seed', 1))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
_cache = {}

def load(asset):
    """Importa um asset uma vez e devolve a lista de objetos-modelo (ocultos)."""
    if asset in _cache:
        return _cache[asset]
    kit, name = asset.split('/')
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(kits[kit], name + '.gltf'))
    new = [o for o in bpy.data.objects if o not in before]
    coll = bpy.data.collections.new('src_' + name)
    for o in new:
        for c in o.users_collection:
            c.objects.unlink(o)
        coll.objects.link(o)
    _cache[asset] = (coll, new)
    return _cache[asset]

def place(p, parent_coll):
    coll, _ = load(p['asset'])
    inst = bpy.data.objects.new(p['asset'], None)
    inst.instance_type = 'COLLECTION'
    inst.instance_collection = coll
    inst.location = (p.get('x', 0), p.get('y', 0), p.get('z', 0))
    inst.rotation_euler = (0, 0, math.radians(p.get('rot', 0)))
    s = p.get('scale', 1)
    inst.scale = (s, s, s)
    parent_coll.objects.link(inst)

scene_coll = bpy.data.collections.new('cena')
scene.collection.children.link(scene_coll)
for p in cfg['common']:
    place(p, scene_coll)
for p in cfg['states'][state]:
    place(p, scene_coll)
# Peças espalhadas por regra (vegetação, pedras): posições sorteadas com semente fixa.
for sc in cfg.get('scatter', []):
    for i in range(sc['count']):
        for _ in range(50):
            x = random.uniform(*sc['x']); y = random.uniform(*sc['y'])
            if not any(abs(x - k[0]) < k[2] and abs(y - k[1]) < k[3] for k in sc.get('avoid', [])):
                break
        place({'asset': random.choice(sc['assets']), 'x': x, 'y': y, 'rot': random.uniform(0, 360),
               'scale': random.uniform(*sc.get('scale', [1, 1]))}, scene_coll)

# Padronização de materiais por código: tingir (multiplicar) a cor base de materiais do kit.
for m in bpy.data.materials:
    tint = cfg.get('material_tints', {}).get(m.name.split('.')[0])
    if not tint or not m.use_nodes: continue
    nt = m.node_tree
    b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not b: continue
    src = b.inputs['Base Color']
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0; mix.inputs[7].default_value = (*tint, 1)
    if src.is_linked:
        nt.links.new(src.links[0].from_socket, mix.inputs[6])
    else:
        mix.inputs[6].default_value = src.default_value
    nt.links.new(mix.outputs[2], src)

# Matiz, saturação e valor por material (ex.: folhas outonais do kit -> verde seco do bioma).
for m in bpy.data.materials:
    hsv = cfg.get('material_hsv', {}).get(m.name.split('.')[0])
    if not hsv or not m.use_nodes: continue
    nt = m.node_tree
    b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not b or not b.inputs['Base Color'].is_linked: continue
    src = b.inputs['Base Color']; frm = src.links[0].from_socket
    h = nt.nodes.new('ShaderNodeHueSaturation')
    h.inputs['Hue'].default_value, h.inputs['Saturation'].default_value, h.inputs['Value'].default_value = hsv
    nt.links.new(frm, h.inputs['Color']); nt.links.new(h.outputs['Color'], src)

# Chão: um plano com a cor do bioma e ruído suave.
g = cfg['ground']
bpy.ops.mesh.primitive_plane_add(size=g['size'], location=(0, 0, 0))
ground = bpy.context.object
gm = bpy.data.materials.new('chao'); gm.use_nodes = True
nt = gm.node_tree; bsdf = nt.nodes['Principled BSDF']
noise = nt.nodes.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = g.get('noise', 0.35)
ramp = nt.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].color = (*g['color_a'], 1); ramp.color_ramp.elements[1].color = (*g['color_b'], 1)
nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac']); nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
bsdf.inputs['Roughness'].default_value = 1.0
ground.data.materials.append(gm)

# Luz: sol de fim de tarde e céu frio (regra da bíblia de arte: luz quente, sombra fria).
L = dict(cfg['light'], **cfg['styles'][style].get('light', {}))
sun = bpy.data.objects.new('sol', bpy.data.lights.new('sol', 'SUN'))
sun.data.energy = L['sun_energy']; sun.data.color = L['sun_color']; sun.data.angle = math.radians(L.get('sun_softness', 3))
sun.rotation_euler = [math.radians(a) for a in L['sun_rotation']]
scene.collection.objects.link(sun)
world = bpy.data.worlds.new('mundo'); world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (*L['sky_color'], 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = L['sky_strength']
scene.world = world

# Câmera fixa (definida no JSON; a mesma para todos os estados).
C = cfg['cameras'][cam_name]
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
cam.location = C['location']; cam.rotation_euler = [math.radians(a) for a in C['rotation']]
if C.get('ortho'):
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = C['ortho_scale']
else:
    cam.data.lens = C.get('lens', 50)
scene.collection.objects.link(cam); scene.camera = cam
scene.render.resolution_x, scene.render.resolution_y = C['resolution']
scene.render.resolution_percentage = 100

# Estilo: aplicado igual a tudo, por código.
S = cfg['styles'][style]
scene.render.engine = 'BLENDER_EEVEE_NEXT'
scene.eevee.taa_render_samples = S.get('samples', 64)
scene.view_settings.view_transform = S.get('view_transform', 'AgX')
scene.view_settings.look = S.get('look', 'None')
if S.get('toon'):
    # Sombreamento em faixas: cada material vira Shader-to-RGB + rampa constante, mantendo a cor
    # e a transparência (folhas em cartas) do kit.
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        nt = m.node_tree
        b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        outn = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None)
        if not b or not outn: continue
        src = b.inputs['Base Color']
        def color_into(sock):
            if src.is_linked: nt.links.new(src.links[0].from_socket, sock)
            else: sock.default_value = src.default_value
        diff = nt.nodes.new('ShaderNodeBsdfDiffuse'); color_into(diff.inputs['Color'])
        s2r = nt.nodes.new('ShaderNodeShaderToRGB'); nt.links.new(diff.outputs[0], s2r.inputs[0])
        ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.interpolation = 'CONSTANT'
        ramp.color_ramp.elements[0].color = (*S['shadow_tint'], 1)
        e = ramp.color_ramp.elements[1]; e.position = S.get('band', 0.25); e.color = (1, 1, 1, 1)
        nt.links.new(s2r.outputs['Color'], ramp.inputs['Fac'])
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0; color_into(mix.inputs[6])
        nt.links.new(ramp.outputs['Color'], mix.inputs[7])
        emi = nt.nodes.new('ShaderNodeEmission'); nt.links.new(mix.outputs[2], emi.inputs['Color'])
        final = emi.outputs[0]
        alpha = b.inputs['Alpha']
        if alpha.is_linked:
            tr = nt.nodes.new('ShaderNodeBsdfTransparent'); ms = nt.nodes.new('ShaderNodeMixShader')
            nt.links.new(alpha.links[0].from_socket, ms.inputs['Fac'])
            nt.links.new(tr.outputs[0], ms.inputs[1]); nt.links.new(final, ms.inputs[2]); final = ms.outputs[0]
        nt.links.new(final, outn.inputs['Surface'])

# Pós-produção no compositor, igual para todas as imagens (sem IA): contorno, cor e vinheta.
post = S.get('outline') or S.get('grade') or S.get('fog')
if post:
    scene.use_nodes = True
    t = scene.node_tree; rl = t.nodes['Render Layers']; comp = t.nodes['Composite']
    last = rl.outputs['Image']
    if S.get('outline'):
        # Contorno por bordas de normal e profundidade (respeita a transparência das folhas).
        scene.view_layers[0].use_pass_normal = True; scene.view_layers[0].use_pass_z = True
        sob_n = t.nodes.new('CompositorNodeFilter'); sob_n.filter_type = 'SOBEL'
        t.links.new(rl.outputs['Normal'], sob_n.inputs['Image'])
        bw_n = t.nodes.new('CompositorNodeRGBToBW'); t.links.new(sob_n.outputs['Image'], bw_n.inputs['Image'])
        norm = t.nodes.new('CompositorNodeNormalize'); t.links.new(rl.outputs['Depth'], norm.inputs[0])
        sob_z = t.nodes.new('CompositorNodeFilter'); sob_z.filter_type = 'SOBEL'
        t.links.new(norm.outputs[0], sob_z.inputs['Image'])
        bw_z = t.nodes.new('CompositorNodeRGBToBW'); t.links.new(sob_z.outputs['Image'], bw_z.inputs['Image'])
        zmul = t.nodes.new('CompositorNodeMath'); zmul.operation = 'MULTIPLY'; zmul.inputs[1].default_value = 25
        t.links.new(bw_z.outputs[0], zmul.inputs[0])
        mx = t.nodes.new('CompositorNodeMath'); mx.operation = 'MAXIMUM'
        t.links.new(bw_n.outputs[0], mx.inputs[0]); t.links.new(zmul.outputs[0], mx.inputs[1])
        thr = t.nodes.new('CompositorNodeValToRGB')
        thr.color_ramp.elements[0].position = S.get('edge_low', 0.35); thr.color_ramp.elements[0].color = (1, 1, 1, 1)
        thr.color_ramp.elements[1].position = S.get('edge_high', 0.8); thr.color_ramp.elements[1].color = (*S.get('outline_color', (0.08, 0.06, 0.05)), 1)
        t.links.new(mx.outputs[0], thr.inputs['Fac'])
        mul = t.nodes.new('CompositorNodeMixRGB'); mul.blend_type = 'MULTIPLY'; mul.inputs['Fac'].default_value = S['outline']
        t.links.new(last, mul.inputs[1]); t.links.new(thr.outputs['Image'], mul.inputs[2]); last = mul.outputs['Image']
    if S.get('fog'):
        F = S['fog']; scene.view_layers[0].use_pass_mist = True
        scene.world.mist_settings.start = F['start']; scene.world.mist_settings.depth = F['depth']
        fm = t.nodes.new('CompositorNodeMixRGB'); fm.blend_type = 'MIX'
        fmul = t.nodes.new('CompositorNodeMath'); fmul.operation = 'MULTIPLY'; fmul.inputs[1].default_value = F['amount']
        t.links.new(rl.outputs['Mist'], fmul.inputs[0]); t.links.new(fmul.outputs[0], fm.inputs['Fac'])
        t.links.new(last, fm.inputs[1]); fm.inputs[2].default_value = (*F['color'], 1); last = fm.outputs['Image']
    G = S.get('grade')
    if G:
        cb = t.nodes.new('CompositorNodeColorBalance'); cb.correction_method = 'LIFT_GAMMA_GAIN'
        cb.lift = G['lift']; cb.gamma = G['gamma']; cb.gain = G['gain']
        t.links.new(last, cb.inputs['Image']); last = cb.outputs['Image']
        hs = t.nodes.new('CompositorNodeHueSat'); hs.inputs['Saturation'].default_value = G.get('saturation', 1)
        t.links.new(last, hs.inputs['Image']); last = hs.outputs['Image']
        if G.get('vignette'):
            el = t.nodes.new('CompositorNodeEllipseMask'); el.width = 0.95; el.height = 0.9
            bl = t.nodes.new('CompositorNodeBlur'); bl.size_x = bl.size_y = 200; bl.filter_type = 'GAUSS'
            t.links.new(el.outputs['Mask'], bl.inputs['Image'])
            mv = t.nodes.new('CompositorNodeMixRGB'); mv.blend_type = 'MULTIPLY'; mv.inputs['Fac'].default_value = G['vignette']
            t.links.new(last, mv.inputs[1]); t.links.new(bl.outputs['Image'], mv.inputs[2]); last = mv.outputs['Image']
    t.links.new(last, comp.inputs['Image'])
scene.render.film_transparent = False
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
print('RENDER_OK', out)
