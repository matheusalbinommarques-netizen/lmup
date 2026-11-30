"""Peças simples geradas por código para o que os kits CC0 não têm (toras, pranchas, tenda, couros,
fogueira, blocos de pedra, cortes de rocha, cavalete, serra, guindaste, estacas, andaime).
Os materiais usam texturas dos próprios kits (Quaternius) e do Poly Haven, para manter a família visual.
Todas as coordenadas são locais à vaga (o objeto-pai da construção)."""
import bpy, bmesh, math, os, random
from mathutils import Vector, Matrix, Euler


class Builder:
    def __init__(self, env, coll, parent, seed=1):
        self.env = env; self.coll = coll; self.parent = parent
        self.rnd = random.Random(seed)
        self.variant = env.variant

    # ---------- utilidades ----------
    def link(self, obj):
        self.coll.objects.link(obj)
        obj.parent = self.parent
        return obj

    def mesh_obj(self, name, bm, mat, mats=None):
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
        for m in (mats or [mat]): me.materials.append(material(self.env, m))
        o = bpy.data.objects.new(name, me)
        return self.link(o)

    def asset(self, a, at, rot=0, scale=1, tilt=(0, 0)):
        o = self.env.instance(a, Vector(at), rot, scale, tuple(tilt), coll=self.coll)
        o.parent = self.parent
        return o


# ---------- materiais ----------
def _img(env, path, cs='sRGB'):
    key = os.path.basename(path)
    im = bpy.data.images.get(key)
    if not im:
        im = bpy.data.images.load(path); im.name = key
    im.colorspace_settings.name = cs
    return im


def _textured(env, name, base, normal=None, scale=1.0, tint=(1, 1, 1), rough=0.8, uv=False, nstr=0.6, hsv=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale,) * 3
    nt.links.new(tc.outputs['UV' if uv else 'Object'], mp.inputs['Vector'])
    ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = _img(env, base)
    if not uv: ti.projection = 'BOX'; ti.projection_blend = 0.25
    nt.links.new(mp.outputs['Vector'], ti.inputs['Vector'])
    col = ti.outputs['Color']
    if hsv:
        h = nt.nodes.new('ShaderNodeHueSaturation')
        h.inputs['Hue'].default_value, h.inputs['Saturation'].default_value, h.inputs['Value'].default_value = hsv
        nt.links.new(col, h.inputs['Color']); col = h.outputs['Color']
    mt = nt.nodes.new('ShaderNodeMix'); mt.data_type = 'RGBA'; mt.blend_type = 'MULTIPLY'; mt.inputs['Factor'].default_value = 1
    nt.links.new(col, mt.inputs[6]); mt.inputs[7].default_value = (*tint, 1)
    nt.links.new(mt.outputs[2], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = 0.25
    if normal:
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = _img(env, normal, 'Non-Color')
        if not uv: tn.projection = 'BOX'; tn.projection_blend = 0.25
        nt.links.new(mp.outputs['Vector'], tn.inputs['Vector'])
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = nstr
        nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m


WOOD_BANDS = {'p_wood': (0.72, 0.99, (1, 1, 1)), 'p_wood_dark': (0.42, 0.68, (0.85, 0.8, 0.75)), 'p_wood_raw': (0.72, 0.99, (1.18, 1.08, 0.9))}


def _wood_band(env, name):
    """Madeira com UV gerado por código e só a faixa de madeira da folha de recortes (T_WoodTrim),
    para que tábuas e esteios não peguem as faixas de pedra e metal da mesma textura."""
    lo, hi, tint = WOOD_BANDS[name]
    mk = lambda f: os.path.join(env.kits['megakit'], f)
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.78; b.inputs['Specular IOR Level'].default_value = 0.25
    tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1, hi - lo, 1); mp.inputs['Location'].default_value = (0, lo, 0)
    nt.links.new(tc.outputs['UV'], mp.inputs['Vector'])
    ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = _img(env, mk('T_WoodTrim_BaseColor.png'))
    nt.links.new(mp.outputs['Vector'], ti.inputs['Vector'])
    mt = nt.nodes.new('ShaderNodeMix'); mt.data_type = 'RGBA'; mt.blend_type = 'MULTIPLY'; mt.inputs['Factor'].default_value = 1
    nt.links.new(ti.outputs['Color'], mt.inputs[6]); mt.inputs[7].default_value = (*tint, 1); nt.links.new(mt.outputs[2], b.inputs['Base Color'])
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = _img(env, mk('T_WoodTrim_Normal.png'), 'Non-Color')
    nt.links.new(mp.outputs['Vector'], tn.inputs['Vector'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 0.6
    nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m


def _flat(name, color, rough=0.7, metal=0.0, emit=None, noise_amt=0.0, noise_scale=8.0, bump=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if noise_amt:
        tc = nt.nodes.new('ShaderNodeTexCoord')
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = noise_scale; n.inputs['Detail'].default_value = 6
        nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
        r = nt.nodes.new('ShaderNodeValToRGB')
        r.color_ramp.elements[0].color = (*[c * (1 - noise_amt) for c in color], 1)
        r.color_ramp.elements[1].color = (*[min(1, c * (1 + noise_amt)) for c in color], 1)
        nt.links.new(n.outputs['Fac'], r.inputs['Fac']); nt.links.new(r.outputs['Color'], b.inputs['Base Color'])
        if bump:
            bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump
            nt.links.new(n.outputs['Fac'], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    else:
        b.inputs['Base Color'].default_value = (*color, 1)
    if emit:
        b.inputs['Emission Color'].default_value = (*emit[:3], 1); b.inputs['Emission Strength'].default_value = emit[3]
    return m


def _endgrain(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.85
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])
    cmb = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(sep.outputs['Y'], cmb.inputs['X']); nt.links.new(sep.outputs['Z'], cmb.inputs['Y'])
    w = nt.nodes.new('ShaderNodeTexWave'); w.wave_type = 'RINGS'; w.inputs['Scale'].default_value = 9
    w.inputs['Distortion'].default_value = 3; w.inputs['Detail'].default_value = 2
    nt.links.new(cmb.outputs['Vector'], w.inputs['Vector'])
    r = nt.nodes.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].color = (0.42, 0.28, 0.15, 1); r.color_ramp.elements[1].color = (0.72, 0.55, 0.34, 1)
    nt.links.new(w.outputs['Fac'], r.inputs['Fac']); nt.links.new(r.outputs['Color'], b.inputs['Base Color'])
    return m


def _strata(name, tint):
    """Rocha cortada procedural: arenito em estratos horizontais, rachaduras por Voronoi e relevo; sem repetição."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.9
    tc = nt.nodes.new('ShaderNodeTexCoord')
    w = nt.nodes.new('ShaderNodeTexWave'); w.wave_type = 'BANDS'; w.bands_direction = 'Z'
    w.inputs['Scale'].default_value = 1.6; w.inputs['Distortion'].default_value = 4; w.inputs['Detail'].default_value = 3
    nt.links.new(tc.outputs['Object'], w.inputs['Vector'])
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 3.5; n.inputs['Detail'].default_value = 8
    nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
    vo = nt.nodes.new('ShaderNodeTexVoronoi'); vo.feature = 'DISTANCE_TO_EDGE'; vo.inputs['Scale'].default_value = 1.8
    nt.links.new(tc.outputs['Object'], vo.inputs['Vector'])
    r = nt.nodes.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].color = (0.42 * tint[0], 0.36 * tint[1], 0.29 * tint[2], 1)
    r.color_ramp.elements[1].color = (0.74 * tint[0], 0.66 * tint[1], 0.54 * tint[2], 1)
    mx = nt.nodes.new('ShaderNodeMath'); mx.operation = 'MULTIPLY_ADD'; mx.inputs[1].default_value = 0.55
    nt.links.new(w.outputs['Fac'], mx.inputs[0]); nt.links.new(n.outputs['Fac'], mx.inputs[2])
    sc = nt.nodes.new('ShaderNodeMath'); sc.operation = 'MULTIPLY'; sc.inputs[1].default_value = 0.75
    nt.links.new(mx.outputs[0], sc.inputs[0]); nt.links.new(sc.outputs[0], r.inputs['Fac'])
    crack = nt.nodes.new('ShaderNodeMapRange'); crack.inputs['From Min'].default_value = 0.0; crack.inputs['From Max'].default_value = 0.05
    crack.inputs['To Min'].default_value = 0.45; crack.inputs['To Max'].default_value = 1.0
    nt.links.new(vo.outputs['Distance'], crack.inputs['Value'])
    mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1
    nt.links.new(r.outputs['Color'], mul.inputs[6]); nt.links.new(crack.outputs['Result'], mul.inputs[7])
    nt.links.new(mul.outputs[2], b.inputs['Base Color'])
    bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.45
    hm = nt.nodes.new('ShaderNodeMath'); hm.operation = 'ADD'
    nt.links.new(n.outputs['Fac'], hm.inputs[0]); nt.links.new(crack.outputs['Result'], hm.inputs[1])
    nt.links.new(hm.outputs[0], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    return m


def _target(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.9
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])
    cmb = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(sep.outputs['X'], cmb.inputs['X']); nt.links.new(sep.outputs['Z'], cmb.inputs['Y'])
    ln = nt.nodes.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; nt.links.new(cmb.outputs['Vector'], ln.inputs[0])
    r = nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.interpolation = 'CONSTANT'
    cr = r.color_ramp
    cr.elements[0].position = 0.0; cr.elements[0].color = (0.75, 0.6, 0.15, 1)
    cr.elements[1].position = 0.12; cr.elements[1].color = (0.55, 0.08, 0.05, 1)
    e = cr.elements.new(0.24); e.color = (0.8, 0.72, 0.55, 1)
    e = cr.elements.new(0.36); e.color = (0.55, 0.08, 0.05, 1)
    e = cr.elements.new(0.46); e.color = (0.62, 0.5, 0.26, 1)
    nt.links.new(ln.outputs['Value'], r.inputs['Fac']); nt.links.new(r.outputs['Color'], b.inputs['Base Color'])
    return m


def material(env, key):
    m = bpy.data.materials.get(key)
    if m: return m
    K = env.kits; tex = env.cfg['textures']
    mk = lambda f: os.path.join(K['megakit'], f)
    nk = lambda f: os.path.join(K['nature'], f)
    pk = lambda f: os.path.join(K['props'], f)
    if key in WOOD_BANDS: m = _wood_band(env, key)
    elif key == 'p_bark': m = _textured(env, key, nk('Bark_NormalTree.png'), nk('Bark_NormalTree_Normal.png'), 1.0, (0.95, 0.9, 0.85), 0.9, uv=True, nstr=1.0)
    elif key == 'p_endgrain': m = _endgrain(key)
    elif key == 'p_stone': m = _textured(env, key, mk('T_RockTrim_BaseColor.png'), mk('T_RockTrim_Normal.png'), 0.7, (1.05, 1.0, 0.92), 0.85)
    elif key == 'p_rock': m = _strata(key, tuple(env.V.get('rock_tint', (1.0, 0.95, 0.85))))
    elif key == 'p_rock_old':
        rt = os.path.join(tex, 'rocky_terrain_02')
        m = _textured(env, key, os.path.join(rt, 'rocky_terrain_02_Diffuse_1k.jpg'), os.path.join(rt, 'rocky_terrain_02_nor_gl_1k.jpg'),
                      0.25, tuple(env.V.get('rock_tint', (1.0, 0.9, 0.78))), 0.9, nstr=1.0, hsv=env.V['ground'].get('hsv'))
    elif key == 'p_cloth': m = _flat(key, (0.6, 0.5, 0.36), 0.95, noise_amt=0.18, noise_scale=3, bump=0.15)
    elif key == 'p_hide': m = _flat(key, (0.36, 0.22, 0.12), 0.62, noise_amt=0.35, noise_scale=6, bump=0.25)
    elif key == 'p_hide_light': m = _flat(key, (0.55, 0.42, 0.28), 0.65, noise_amt=0.3, noise_scale=5, bump=0.2)
    elif key == 'p_meat': m = _flat(key, (0.32, 0.08, 0.06), 0.45, noise_amt=0.3)
    elif key == 'p_rope': m = _flat(key, (0.5, 0.4, 0.26), 0.9, noise_amt=0.2, noise_scale=40)
    elif key == 'p_metal': m = _flat(key, (0.45, 0.45, 0.47), 0.42, metal=0.9)
    elif key == 'p_fire':
        m = _flat(key, (1, 0.5, 0.15), 0.5, emit=(1.0, 0.42, 0.08, env.V.get('fire_strength', 18)))
    elif key == 'p_ember': m = _flat(key, (0.1, 0.05, 0.03), 0.9, emit=(1.0, 0.25, 0.05, env.V.get('fire_strength', 18) * 0.15))
    elif key == 'p_ash': m = _flat(key, (0.18, 0.17, 0.16), 0.95, noise_amt=0.4)
    elif key == 'p_soil': m = _flat(key, (0.2, 0.12, 0.07), 0.95, noise_amt=0.35, noise_scale=12, bump=0.4)
    elif key == 'p_sawdust': m = _flat(key, (0.68, 0.52, 0.32), 0.95, noise_amt=0.25, noise_scale=20, bump=0.3)
    elif key == 'p_rubble': m = _textured(env, key, mk('T_RockTrim_BaseColor.png'), mk('T_RockTrim_Normal.png'), 1.6, (0.9, 0.86, 0.8), 0.95)
    elif key == 'p_target': m = _target(key)
    elif key == 'p_straw': m = _flat(key, (0.72, 0.58, 0.28), 0.95, noise_amt=0.3, noise_scale=30, bump=0.3)
    else: raise KeyError(key)
    return m


# ---------- geometria ----------
def _orient(a, b):
    a, b = Vector(a), Vector(b); d = b - a
    q = d.to_track_quat('X', 'Z')
    return (a + b) / 2, q.to_euler(), d.length


def box(B, size, at, rot=(0, 0, 0), mat='p_wood', bevel=0.012, center=False, name='box'):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bm.normal_update(); uvl = bm.loops.layers.uv.new()
    uo = B.rnd.uniform(0, 4)
    for f in bm.faces:
        ax = max(range(3), key=lambda i: abs(f.normal[i]))
        oth = [i for i in range(3) if i != ax]
        ua = max(oth, key=lambda i: size[i]); va = oth[0] if oth[1] == ua else oth[1]
        span = min(1.0, size[va] / 0.6); off = B.rnd.uniform(0, 1 - span)
        for lp in f.loops:
            c = lp.vert.co
            lp[uvl].uv = (uo + c[ua] * 0.45, off + (c[va] / max(size[va], 1e-6) + 0.5) * span)
    o = B.mesh_obj(name, bm, mat)
    z = 0 if center else size[2] / 2
    o.location = Vector(at) + Vector((0, 0, z))
    o.rotation_euler = Euler([math.radians(r) for r in rot])
    if bevel:
        bv = o.modifiers.new('bv', 'BEVEL'); bv.width = bevel; bv.segments = 2; bv.limit_method = 'ANGLE'
    return o


def beam(B, a, b, w=0.16, mat='p_wood', h=None, name='viga'):
    c, e, L = _orient(a, b)
    o = box(B, (L, w, h or w), c, mat=mat, center=True, name=name)
    o.rotation_euler = e
    return o


def _cyl_bm(r1, r2, L, segs=10, uv_scale=1.0, band=False):
    """Cilindro ao longo de X, com UV cilíndrico (u = volta, v = comprimento) e tampas no material 1."""
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new()
    rings = []
    for k, x in enumerate((-L / 2, L / 2)):
        r = r1 if k == 0 else r2
        rings.append([bm.verts.new((x, r * math.cos(2 * math.pi * i / segs), r * math.sin(2 * math.pi * i / segs))) for i in range(segs)])
    circ = 2 * math.pi * max(r1, r2)
    for i in range(segs):
        j = (i + 1) % segs
        f = bm.faces.new((rings[0][i], rings[0][j], rings[1][j], rings[1][i]))
        f.smooth = True; f.material_index = 0
        u0, u1 = i / segs * circ * uv_scale, (i + 1) / segs * circ * uv_scale
        uvs = ((u0, 0), (u1, 0), (u1, L * uv_scale), (u0, L * uv_scale))
        if band:  # veio ao longo do comprimento, volta inteira dentro de 40% da faixa de madeira
            uvs = ((-L / 2 * 0.45, 0.3 + 0.4 * i / segs), (-L / 2 * 0.45, 0.3 + 0.4 * (i + 1) / segs), (L / 2 * 0.45, 0.3 + 0.4 * (i + 1) / segs), (L / 2 * 0.45, 0.3 + 0.4 * i / segs))
        for loop, uv in zip(f.loops, uvs):
            loop[uvl].uv = uv
    for k, ring in enumerate(rings):
        f = bm.faces.new(ring if k == 1 else list(reversed(ring)))
        f.material_index = 1
    return bm


def pole(B, a, b, r=0.06, mat='p_wood', segs=8, name='poste'):
    c, e, L = _orient(a, b)
    o = B.mesh_obj(name, _cyl_bm(r, r * 0.9, L, segs, band=mat in WOOD_BANDS), mat, [mat, mat])
    o.location = c; o.rotation_euler = e
    return o


def log(B, a, b, r=0.2, name='tora'):
    c, e, L = _orient(a, b)
    t = B.rnd.uniform(0.85, 1.0)
    o = B.mesh_obj(name, _cyl_bm(r, r * t, L, 12, 0.9), 'p_bark', ['p_bark', 'p_endgrain'])
    o.location = c; o.rotation_euler = e
    return o


def logpile(B, at, rot=0, L=4.0, r=0.22, rows=3, name='pilha'):
    """Pilha de toras em pirâmide, ao longo de X local da pilha, com estacas laterais."""
    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    for row in range(rows):
        n = rows - row + 1
        for i in range(n):
            y = (i - (n - 1) / 2) * 2 * r * 1.02
            z = r + row * r * 1.75
            dx = B.rnd.uniform(-0.25, 0.25); rr = r * B.rnd.uniform(0.85, 1.1)
            log(B, M @ Vector((-L / 2 + dx, y, z)), M @ Vector((L / 2 + dx, y, z)), rr, name)
    w = (rows + 1) * r * 1.02 + 0.1
    for sx in (-L * 0.3, L * 0.3):
        for sy in (-w, w):
            pole(B, M @ Vector((sx, sy, 0)), M @ Vector((sx, sy * 1.03, rows * r * 1.9)), 0.05, 'p_wood_dark')


def planks(B, at, rot=0, L=3.0, w=0.28, t=0.06, per=5, layers=4, name='tabuas'):
    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    z = 0.0
    for sx in (-L * 0.4, 0, L * 0.4):
        box(B, (0.08, per * (w + 0.02) + 0.1, 0.08), M @ Vector((sx, 0, 0)), (0, 0, rot), 'p_wood_dark')
    z = 0.08
    for k in range(layers):
        n = per - (1 if k == layers - 1 and B.rnd.random() < 0.5 else 0)
        for i in range(n):
            y = (i - (per - 1) / 2) * (w + 0.02)
            o = box(B, (L * B.rnd.uniform(0.96, 1.0), w, t), M @ Vector((B.rnd.uniform(-0.05, 0.05), y, z)), (0, 0, rot + B.rnd.uniform(-1.5, 1.5)), 'p_wood_raw', 0.006, name=name)
        z += t
        if k < layers - 1:
            for sx in (-L * 0.4, 0, L * 0.4):
                box(B, (0.05, per * (w + 0.02), 0.04), M @ Vector((sx, 0, z)), (0, 0, rot), 'p_wood_dark', 0.004)
            z += 0.04


def blocks(B, at, rot=0, nx=3, ny=2, nz=2, size=(0.9, 0.6, 0.5), gap=0.05, mat='p_stone', name='blocos', drop=0.3):
    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    for k in range(nz):
        for i in range(nx - (k if k else 0)):
            for j in range(ny):
                if k == nz - 1 and B.rnd.random() < drop: continue
                x = (i - (nx - 1 - k) / 2) * (size[0] + gap); y = (j - (ny - 1) / 2) * (size[1] + gap)
                s = [v * B.rnd.uniform(0.92, 1.05) for v in size]
                box(B, s, M @ Vector((x + B.rnd.uniform(-0.03, 0.03), y, k * (size[2] + 0.005))), (0, 0, rot + B.rnd.uniform(-3, 3)), mat, 0.03, name=name)


def tent(B, at, rot=0, L=3.2, W=2.6, H=2.0, mat='p_cloth', open_front=True, name='tenda'):
    """Tenda em A ao longo de X local; frente (x+) com abas abertas; postes, cumeeira, estacas e cordas."""
    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    bm = bmesh.new(); nx, nz = 8, 5
    for side in (-1, 1):
        grid = []
        for i in range(nx + 1):
            row = []
            x = -L / 2 + L * i / nx
            for j in range(nz + 1):
                t = j / nz
                y = side * (W / 2) * (1 - t); z = H * t
                sag = math.sin(math.pi * t) * math.sin(math.pi * i / nx) * 0.06
                row.append(bm.verts.new((x, y - side * sag, z - sag * 0.5)))
            grid.append(row)
        for i in range(nx):
            for j in range(nz):
                v = (grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1])
                bm.faces.new(v if side > 0 else tuple(reversed(v))).smooth = True
    back = [bm.verts.new((-L / 2, -W / 2, 0)), bm.verts.new((-L / 2, W / 2, 0)), bm.verts.new((-L / 2, 0, H))]
    bm.faces.new(back)
    if open_front:
        for side in (-1, 1):
            p0 = Vector((L / 2, side * W / 2, 0)); p1 = Vector((L / 2, 0, H)); p2 = Vector((L / 2 + 0.55, side * (W / 2 + 0.25), 0.05))
            bm.faces.new([bm.verts.new(p) for p in ((p0, p1, p2) if side > 0 else (p2, p1, p0))])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = B.mesh_obj(name, bm, mat)
    o.matrix_basis = M
    sol = o.modifiers.new('sol', 'SOLIDIFY'); sol.thickness = 0.03
    for x in (-L / 2 - 0.05, L / 2 + 0.05):
        pole(B, M @ Vector((x, 0, 0)), M @ Vector((x, 0, H + 0.25)), 0.045, 'p_wood_dark')
    pole(B, M @ Vector((-L / 2 - 0.2, 0, H + 0.02)), M @ Vector((L / 2 + 0.2, 0, H + 0.02)), 0.04, 'p_wood_dark')
    for x in (-L / 2 - 0.05, L / 2 + 0.05):
        g = M @ Vector((x + (0.9 if x > 0 else -0.9), 0, 0))
        pole(B, M @ Vector((x, 0, H + 0.2)), g, 0.012, 'p_rope')
        pole(B, g, g + Vector((0, 0, 0.25)), 0.03, 'p_wood_dark')
    for x in (-L / 2 + 0.2, 0, L / 2 - 0.2):
        for s in (-1, 1):
            p = M @ Vector((x, s * (W / 2 + 0.15), 0)); pole(B, p, p + Vector((0, 0, 0.2)), 0.025, 'p_wood_dark')
    return o


def hide_rack(B, at, rot=0, w=1.5, h=1.7, mat='p_hide', name='couro'):
    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    for x in (-w / 2, w / 2):
        pole(B, M @ Vector((x, 0, 0)), M @ Vector((x * 1.04, 0, h + 0.25)), 0.05, 'p_wood_dark')
    pole(B, M @ Vector((-w / 2 - 0.1, 0, h)), M @ Vector((w / 2 + 0.1, 0, h)), 0.04, 'p_wood_dark')
    pole(B, M @ Vector((-w / 2 - 0.1, 0, 0.35)), M @ Vector((w / 2 + 0.1, 0, 0.35)), 0.04, 'p_wood_dark')
    # couro: contorno irregular esticado no quadro
    bm = bmesh.new(); n = 22; cx, cz = 0, (h + 0.35) / 2; rx, rz = w * 0.38, (h - 0.35) * 0.42
    ring = []
    for i in range(n):
        a = 2 * math.pi * i / n
        k = 1 + 0.18 * math.sin(3 * a + B.rnd.uniform(0, 1)) + B.rnd.uniform(-0.07, 0.07)
        if i in (2, 9, 13, 20): k *= 1.35   # pernas do couro
        ring.append(bm.verts.new((cx + rx * k * math.cos(a), 0.02 * math.sin(2 * a), cz + rz * k * math.sin(a))))
    c = bm.verts.new((cx, 0.06, cz))
    for i in range(n): bm.faces.new((c, ring[i], ring[(i + 1) % n]))
    pts = [v.co.copy() for v in ring]
    o = B.mesh_obj(name, bm, mat); o.matrix_basis = M
    sol = o.modifiers.new('sol', 'SOLIDIFY'); sol.thickness = 0.015
    for i in range(0, n, 3):
        p = pts[i]
        tgt = Vector((max(-w / 2, min(w / 2, p.x * 1.25)), 0, h if p.z > cz + rz * 0.5 else (0.35 if p.z < cz - rz * 0.5 else p.z)))
        if abs(p.x) > rx * 0.6: tgt.x = w / 2 if p.x > 0 else -w / 2
        pole(B, M @ Vector(p), M @ tgt, 0.008, 'p_rope')
    return o


def drying_rack(B, at, rot=0, L=2.4, h=1.6, n=6, name='varal'):
    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    for x in (-L / 2, L / 2):
        pole(B, M @ Vector((x, -0.25, 0)), M @ Vector((x, 0, h + 0.1)), 0.045, 'p_wood_dark')
        pole(B, M @ Vector((x, 0.25, 0)), M @ Vector((x, 0, h + 0.1)), 0.045, 'p_wood_dark')
    pole(B, M @ Vector((-L / 2 - 0.15, 0, h)), M @ Vector((L / 2 + 0.15, 0, h)), 0.035, 'p_wood_dark')
    for i in range(n):
        x = -L / 2 + 0.25 + (L - 0.5) * i / max(1, n - 1)
        ln = B.rnd.uniform(0.35, 0.6)
        box(B, (0.12, 0.04, ln), M @ Vector((x, 0, h - ln - 0.04)), (0, 0, rot + B.rnd.uniform(-10, 10)), 'p_meat', 0.01)


def fire(B, at, r=0.55, lit=True, name='fogueira'):
    at = Vector(at)
    for i in range(10):
        a = 2 * math.pi * i / 10
        B.asset(B.rnd.choice(['nature/Pebble_Round_1', 'nature/Pebble_Round_3', 'nature/Pebble_Square_2']),
                at + Vector((r * math.cos(a), r * math.sin(a), 0)), B.rnd.uniform(0, 360), B.rnd.uniform(1.4, 2.0))
    box(B, (r * 1.5, r * 1.5, 0.03), at, (0, 0, 20), 'p_ash', 0, name='cinza')
    for i in range(4):
        a = math.pi / 2 * i + 0.4
        p0 = at + Vector((r * 0.75 * math.cos(a), r * 0.75 * math.sin(a), 0.05)); p1 = at + Vector((0, 0, 0.35))
        log(B, p0, p1, 0.06, 'lenha')
    if lit:
        bm = bmesh.new()
        for k in range(5):
            a = 2 * math.pi * k / 5; rr = 0.12
            base = Vector((rr * math.cos(a), rr * math.sin(a), 0.1)); hgt = B.rnd.uniform(0.5, 0.85)
            res = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.11, radius2=0.0, depth=hgt)
            bmesh.ops.translate(bm, vec=base + Vector((0, 0, hgt / 2)), verts=res['verts'])
        o = B.mesh_obj(name, bm, 'p_fire'); o.location = at
        lt = B.env.V.get('fire_light', 120)
        light(B, at + Vector((0, 0, 0.7)), lt, (1.0, 0.55, 0.22), 0.3)


def light(B, at, energy, color, radius=0.3, kind='POINT', name='luz'):
    ld = bpy.data.lights.new(name, kind); ld.energy = energy; ld.color = color; ld.shadow_soft_size = radius
    o = bpy.data.objects.new(name, ld); o.location = Vector(at)
    return B.link(o)


def target(B, at, rot=0, name='alvo'):
    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    for a in (-0.45, 0.45):
        pole(B, M @ Vector((a, 0.3, 0)), M @ Vector((a * 0.3, -0.05, 1.5)), 0.04, 'p_wood_dark')
    pole(B, M @ Vector((0, -0.6, 0)), M @ Vector((0, -0.05, 1.45)), 0.04, 'p_wood_dark')
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=0.55, radius2=0.55, depth=0.16)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'), verts=bm.verts)
    o = B.mesh_obj(name, bm, 'p_target'); o.matrix_basis = M @ Matrix.Translation((0, 0.05, 1.05)) @ Matrix.Rotation(math.radians(-12), 4, 'X')


def spear(B, a, b, name='lanca'):
    a, b = Vector(a), Vector(b)
    pole(B, a, b, 0.022, 'p_wood_dark', 6, name)
    d = (b - a).normalized()
    pole(B, b, b + d * 0.28, 0.035, 'p_metal', 4, 'ponta')


def bow(B, at, rot=0, L=1.4, name='arco'):
    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    pts = [M @ Vector((0.18 * math.sin(math.pi * i / 8), 0, L * i / 8)) for i in range(9)]
    for i in range(8): pole(B, pts[i], pts[i + 1], 0.02, 'p_wood_dark', 6, name)
    pole(B, pts[0], pts[-1], 0.004, 'p_rope', 4)


def sawhorse(B, at, rot=0, L=1.6, h=0.8, name='cavalete'):
    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    beam(B, M @ Vector((-L / 2, 0, h)), M @ Vector((L / 2, 0, h)), 0.14, 'p_wood_dark')
    for x in (-L / 2 + 0.15, L / 2 - 0.15):
        for s in (-1, 1):
            beam(B, M @ Vector((x, 0, h)), M @ Vector((x * 1.08, s * 0.35, 0)), 0.08, 'p_wood_dark')


def framesaw(B, at, rot=0, L=1.8, H=0.9, tilt=0, name='serra'):
    """Serra de quadro (traçador de duas pessoas), em pé, plano XZ local."""
    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rot), 4, 'Z') @ Matrix.Rotation(math.radians(tilt), 4, 'X')
    box(B, (L, 0.01, 0.12), M @ Vector((0, 0, 0)), (tilt, 0, rot), 'p_metal', 0.0, center=True, name=name)
    for x in (-L / 2, L / 2):
        beam(B, M @ Vector((x, 0, -0.2)), M @ Vector((x, 0, H)), 0.05, 'p_wood')
    beam(B, M @ Vector((0, 0, -0.05)), M @ Vector((0, 0, H * 0.55)), 0.05, 'p_wood')
    beam(B, M @ Vector((-L / 2, 0, H * 0.55)), M @ Vector((L / 2, 0, H * 0.55)), 0.04, 'p_wood')
    pole(B, M @ Vector((-L / 2, 0, H)), M @ Vector((L / 2, 0, H)), 0.008, 'p_rope')


def hoist(B, at, h=4.0, spread=1.6, load=True, name='tripe'):
    at = Vector(at); apex = at + Vector((0, 0, h))
    for i in range(3):
        a = 2 * math.pi * i / 3 + 0.3
        pole(B, at + Vector((spread * math.cos(a), spread * math.sin(a), 0)), apex + Vector((0, 0, 0.3)), 0.07, 'p_wood_dark')
    lift = h * 0.45
    pole(B, apex, at + Vector((0, 0, lift + 0.5)), 0.015, 'p_rope')
    box(B, (0.12, 0.12, 0.2), apex - Vector((0, 0, 0.25)), mat='p_wood_dark', center=True)
    if load:
        box(B, (0.8, 0.55, 0.5), at + Vector((0, 0, lift)), (0, 0, 12), 'p_stone', 0.03)
        for s in (-1, 1): pole(B, at + Vector((s * 0.4, 0, lift + 0.5)), at + Vector((0, 0, lift + 0.95)), 0.01, 'p_rope')


def crane(B, at, rot=0, h=5.5, boom=5.0, angle=38, name='guindaste'):
    """Guindaste de madeira: mastro, escoras, lança inclinada, cabo com bloco e sarilho com manivelas."""
    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    base = M @ Vector((0, 0, 0)); top = M @ Vector((0, 0, h))
    beam(B, base, top, 0.26, 'p_wood_dark')
    for a in (0, 120, 240):
        d = Matrix.Rotation(math.radians(a), 4, 'Z') @ Vector((1.8, 0, 0))
        beam(B, M @ d, M @ Vector((0, 0, h * 0.45)), 0.14, 'p_wood_dark')
        beam(B, M @ (d * 1.1), M @ Vector((0, 0, 0.12)), 0.18, 'p_wood_dark')
    tip = M @ Vector((boom * math.cos(math.radians(angle)), 0, h * 0.35 + boom * math.sin(math.radians(angle))))
    beam(B, M @ Vector((0, 0, h * 0.35)), tip, 0.2, 'p_wood_dark')
    pole(B, top, tip, 0.02, 'p_rope')
    drop = M @ Vector((boom * math.cos(math.radians(angle)), 0, 1.1))
    pole(B, tip, drop + Vector((0, 0, 0.55)), 0.02, 'p_rope')
    box(B, (1.0, 0.7, 0.55), drop, (0, 0, rot + 8), 'p_stone', 0.03)
    for s in (-1, 1): pole(B, drop + Vector((0, s * 0.35, 0.55)), drop + Vector((0, 0, 1.0)), 0.012, 'p_rope')
    # sarilho
    drum = M @ Vector((-0.7, 0, 0.9))
    pole(B, drum + Vector((0, -0.5, 0)), drum + Vector((0, 0.5, 0)), 0.16, 'p_wood', 10)
    for s in (-1, 1):
        beam(B, drum + Vector((0, s * 0.55, -0.9)), drum + Vector((0, s * 0.55, 0.15)), 0.1, 'p_wood_dark')
        beam(B, drum + Vector((0, s * 0.65, 0)), drum + Vector((0.25, s * 0.65, 0.35)), 0.05, 'p_wood_dark')
    pole(B, drum + Vector((0.1, 0, 0.15)), top, 0.016, 'p_rope')


def stakes(B, pts, h=0.45, rope=True, name='estaca'):
    P = [Vector((p[0], p[1], 0)) for p in pts]
    for p in P: pole(B, p, p + Vector((0, 0, h)), 0.03, 'p_wood_raw', 5, name)
    if rope:
        for i in range(len(P)):
            a, b = P[i] + Vector((0, 0, h * 0.85)), P[(i + 1) % len(P)] + Vector((0, 0, h * 0.85))
            pole(B, a, b, 0.006, 'p_rope', 4)


def mound(B, at, r=1.0, h=0.4, mat='p_sawdust', sx=1.0, name='monte'):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=8, radius=1)
    for v in bm.verts:
        v.co.z = max(v.co.z, 0) * h; v.co.x *= r * sx; v.co.y *= r
        n = B.rnd.uniform(0.9, 1.1); v.co.x *= n; v.co.y *= n
    for f in bm.faces: f.smooth = True
    o = B.mesh_obj(name, bm, mat); o.location = Vector(at) - Vector((0, 0, 0.02))
    return o


def rockcut(B, parts, mat='p_rock', name='corte'):
    """Bancadas de rocha cortada: caixas com faces planas, chanfro e leve deslocamento por ruído."""
    tex = bpy.data.textures.get('rocha_ruido') or bpy.data.textures.new('rocha_ruido', 'CLOUDS')
    tex.noise_scale = 0.6
    out = []
    for p in parts:
        o = box(B, p['size'], p['at'], (0, 0, p.get('rot', 0)), mat, 0, name=name)
        sd = o.modifiers.new('sd', 'SUBSURF'); sd.subdivision_type = 'SIMPLE'; sd.levels = sd.render_levels = 3
        dp = o.modifiers.new('dp', 'DISPLACE'); dp.texture = tex; dp.strength = p.get('rough', 0.12); dp.mid_level = 0.5
        bv = o.modifiers.new('bv', 'BEVEL'); bv.width = 0.05; bv.limit_method = 'ANGLE'
        out.append(o)
    return out


def scaffold(B, at, rot=0, L=4.0, H=3.0, depth=0.9, levels=2, name='andaime'):
    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    n = max(2, int(L / 1.8) + 1)
    xs = [-L / 2 + L * i / (n - 1) for i in range(n)]
    for x in xs:
        for y in (0, depth):
            pole(B, M @ Vector((x, y, 0)), M @ Vector((x, y, H)), 0.05, 'p_wood_raw', 6, name)
    for k in range(1, levels + 1):
        z = H * k / levels - 0.1
        for y in (0, depth): pole(B, M @ Vector((-L / 2 - 0.1, y, z)), M @ Vector((L / 2 + 0.1, y, z)), 0.04, 'p_wood_raw', 6)
        for i in range(3):
            box(B, (L, 0.25, 0.04), M @ Vector((0, 0.15 + i * 0.3, z + 0.04)), (0, 0, rot), 'p_wood_raw', 0.004)
    pole(B, M @ Vector((xs[0], 0, 0.2)), M @ Vector((xs[1], 0, H * 0.8)), 0.035, 'p_wood_raw', 6)


def rope(B, a, b, r=0.012, name='corda'):
    return pole(B, a, b, r, 'p_rope', 5, name)


def roof_boards(B, at, rot=0, width=4.0, depth=2.5, pitch=18, board=0.3, mat='p_wood', overhang=0.25, name='telhado'):
    """Água de telhado de tábuas: 'at' é o meio da aresta baixa; sobe para +Y local com a inclinação dada.
    Tábuas ao longo da descida, com folga, desalinhamento leve e duas terças por baixo."""
    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rot), 4, 'Z') @ Matrix.Rotation(math.radians(pitch), 4, 'X')
    n = int(width / board)
    for i in range(n):
        x = -width / 2 + (i + 0.5) * width / n
        ln = depth + overhang + B.rnd.uniform(-0.06, 0.06)
        o = box(B, (width / n - 0.025, ln, 0.05), (0, 0, 0), mat=mat, bevel=0.008, center=True, name=name)
        o.matrix_basis = M @ Matrix.Translation((x, ln / 2 - overhang, 0.09)) @ Matrix.Rotation(math.radians(B.rnd.uniform(-0.8, 0.8)), 4, 'Z')
    for yy in (0.15, depth * 0.5, depth - 0.2):
        o = box(B, (width + 0.3, 0.12, 0.12), (0, 0, 0), mat='p_wood_dark', bevel=0.01, center=True)
        o.matrix_basis = M @ Matrix.Translation((0, yy, 0.0))


def torch(B, at, h=2.0, energy=70, name='tocha'):
    """Tocha fincada: haste, chama emissiva e luz pontual."""
    at = Vector(at)
    pole(B, at, at + Vector((0, 0, h)), 0.04, 'p_wood_dark', 6, name)
    bm = bmesh.new()
    res = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.08, radius2=0.0, depth=0.3)
    bmesh.ops.translate(bm, vec=Vector((0, 0, 0.15)), verts=res['verts'])
    o = B.mesh_obj('chama', bm, 'p_fire'); o.location = at + Vector((0, 0, h))
    light(B, at + Vector((0, 0, h + 0.25)), energy, (1.0, 0.58, 0.25), 0.15)


def gable(B, at, rot=0, width=6.0, rise=1.8, t=0.12, mat='p_wood_dark', name='oitao'):
    """Empena triangular de tábuas: base de 'width' ao longo de Y local, centrada em 'at', subindo 'rise'."""
    bm = bmesh.new()
    pts = [(-t / 2, -width / 2, 0), (-t / 2, width / 2, 0), (-t / 2, 0, rise), (t / 2, -width / 2, 0), (t / 2, width / 2, 0), (t / 2, 0, rise)]
    v = [bm.verts.new(p) for p in pts]
    for f in ((0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)): bm.faces.new([v[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = B.mesh_obj(name, bm, mat); o.location = Vector(at); o.rotation_euler = (0, 0, math.radians(rot))
    for k in range(1, 6):
        y = -width / 2 + width * k / 6
        hz = rise * (1 - abs(y) / (width / 2))
        if hz > 0.2: beam(B, Vector(at) + Matrix.Rotation(math.radians(rot), 3, 'Z') @ Vector((t, y, 0)), Vector(at) + Matrix.Rotation(math.radians(rot), 3, 'Z') @ Vector((t, y, hz - 0.05)), 0.05, 'p_wood')
    return o


def post(B, at, h=2.6, w=0.2, mat='p_wood_dark', name='esteio'):
    """Esteio vertical com mão-francesa curta nos dois lados (X local)."""
    at = Vector(at)
    beam(B, at, at + Vector((0, 0, h)), w, mat, name=name)
    return at + Vector((0, 0, h))


PRIMS = dict(box=box, beam=beam, pole=pole, log=log, logpile=logpile, planks=planks, blocks=blocks, tent=tent,
             hide_rack=hide_rack, drying_rack=drying_rack, fire=fire, light=light, target=target, spear=spear, bow=bow,
             sawhorse=sawhorse, framesaw=framesaw, hoist=hoist, crane=crane, stakes=stakes, mound=mound,
             rockcut=rockcut, scaffold=scaffold, rope=rope, roof_boards=roof_boards, post=post, torch=torch, gable=gable)
