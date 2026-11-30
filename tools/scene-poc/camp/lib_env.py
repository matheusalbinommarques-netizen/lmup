"""Ambiente do acampamento: relevo, terreno, caminhos, vegetação, céu, névoa, luz, câmera e render.
Derivado de tools/build_env.py (rodada de ambiente), reorganizado em funções para que a mesma
cena possa ser montada uma vez e renderizada em vários estados na mesma sessão do Blender."""
import bpy, os, math, random
from mathutils import Vector, noise


def smooth(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


class Env:
    def __init__(self, cfg, variant):
        self.cfg = cfg
        self.V = cfg['variants'][variant]
        self.variant = variant
        self.seed = cfg.get('seed', 7)
        self.kits = cfg['kits']
        self.T = dict(cfg['terrain'], **self.V.get('terrain', {}))
        self.paths = cfg.get('paths', [])
        self.slots = cfg.get('slots', {})
        self._cache = {}

    # ---------- relevo ----------
    def height(self, x, y):
        T = self.T
        d = math.hypot(x - T.get('cx', 0), y - T.get('cy', 0))
        flat = smooth(T['flat_r0'], T['flat_r1'], d)
        p = Vector((x * T['freq'], y * T['freq'], self.seed * 0.37))
        h = noise.fractal(p, 0.9, 2.0, 4, noise_basis='PERLIN_ORIGINAL') * T['amp'] * flat
        ring = smooth(T['ring_r0'], T['ring_r1'], d)
        if ring > 0:
            q = Vector((x * T['ring_freq'], y * T['ring_freq'], 3.1))
            h += ring * T['ring_amp'] * (0.55 + 0.45 * noise.fractal(q, 0.7, 2.1, 5, noise_basis='PERLIN_ORIGINAL'))
        for m in T.get('mounds', []):
            dm = math.hypot((x - m['x']) / m.get('sx', 1), (y - m['y']) / m.get('sy', 1))
            k = 1 - smooth(m.get('r0', m['r'] * 0.15), m['r'], dm)
            if k > 0:
                q = Vector((x * 0.15, y * 0.15, 9.3))
                h += k * m['h'] * (0.8 + 0.35 * noise.noise(q))
        for c in T.get('cuts', []):
            # nicho escavado: piso plano dentro do retângulo, paredes íngremes na borda
            ex = max(c['x0'] - x, 0, x - c['x1']); ey = max(c['y0'] - y, 0, y - c['y1'])
            w = 1 - smooth(0, c.get('edge', 1.0), math.hypot(ex, ey))
            if w > 0:
                fl = c['z'] + c.get('slope', 0) * (y - c['y0'])
                h = h * (1 - w) + min(h, fl) * w
        return h

    def path_value(self, x, y):
        v = 0.0
        for p in self.paths:
            pts = p['points']; w = p.get('width', 2.0)
            d = min(seg_dist(x, y, *pts[i], *pts[i + 1]) for i in range(len(pts) - 1))
            j = noise.noise(Vector((x * 0.6, y * 0.6, 4.2))) * 0.35 * w
            v = max(v, 1 - smooth(w * 0.35 + j, w * 0.5 + 0.6 + j, d))
        return v

    def pad_value(self, x, y):
        v = 0.0
        for s in self.slots.values():
            r = s.get('pad', 0)
            if not r: continue
            d = math.hypot(x - s['x'], y - s['y'])
            j = noise.noise(Vector((x * 0.5, y * 0.5, 7.7))) * 0.8
            v = max(v, 1 - smooth(r * 0.7 + j, r + 0.8 + j, d))
        return v

    def blocked(self, x, y, avoid):
        if any(abs(x - a[0]) < a[2] and abs(y - a[1]) < a[3] for a in avoid): return True
        for s in self.slots.values():
            if math.hypot(x - s['x'], y - s['y']) < s.get('clear', 0): return True
        for p in self.paths:
            pts = p['points']; w = p.get('width', 2.0)
            if min(seg_dist(x, y, *pts[i], *pts[i + 1]) for i in range(len(pts) - 1)) < w * 0.5 + 0.3: return True
        return False

    # ---------- construção da cena ----------
    def build(self):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.scene = bpy.context.scene
        self.root = bpy.data.collections.new('ambiente'); self.scene.collection.children.link(self.root)
        self.fog_obj = None
        self.terrain(); self.instances(); self.scatter(); self.world(); self.sun()

    def terrain(self):
        T = self.T
        bpy.ops.mesh.primitive_grid_add(x_subdivisions=T['subdiv'], y_subdivisions=T['subdiv'], size=T['size'])
        g = bpy.context.object; g.name = 'terreno'
        me = g.data
        attr = me.color_attributes.new('mascara', 'FLOAT_COLOR', 'POINT')
        for i, v in enumerate(me.vertices):
            x, y = v.co.x, v.co.y
            pv = self.path_value(x, y) if abs(x) < 60 and abs(y) < 60 else 0
            pd = self.pad_value(x, y) if abs(x) < 60 and abs(y) < 60 else 0
            v.co.z = self.height(x, y) - pv * 0.06
            attr.data[i].color = (pv, pd, 0, 1)
        for poly in me.polygons: poly.use_smooth = True
        for c in list(g.users_collection): c.objects.unlink(g)
        self.root.objects.link(g)
        self.terrain_obj = g
        G = self.V['ground']
        gm = bpy.data.materials.new('terreno'); gm.use_nodes = True; nt = gm.node_tree
        bsdf = nt.nodes['Principled BSDF']
        coord = nt.nodes.new('ShaderNodeTexCoord')
        texdir = self.cfg['textures']

        def tex(name, scale):
            d = os.path.join(texdir, name); out = {}
            for m, cs in (('Diffuse', 'sRGB'), ('nor_gl', 'Non-Color'), ('Rough', 'Non-Color')):
                n = nt.nodes.new('ShaderNodeTexImage')
                n.image = bpy.data.images.load(os.path.join(d, f'{name}_{m}_1k.jpg')); n.image.colorspace_settings.name = cs
                n.projection = 'BOX'; n.projection_blend = 0.3
                sc = nt.nodes.new('ShaderNodeMapping'); sc.inputs['Scale'].default_value = (scale,) * 3
                nt.links.new(coord.outputs['Object'], sc.inputs['Vector']); nt.links.new(sc.outputs['Vector'], n.inputs['Vector'])
                out[m] = n.outputs['Color']
            return out

        def mix(x, y, fac):
            m = nt.nodes.new('ShaderNodeMix'); m.data_type = 'RGBA'
            nt.links.new(fac, m.inputs['Factor']); nt.links.new(x, m.inputs[6]); nt.links.new(y, m.inputs[7])
            return m.outputs[2]

        a = tex(G['tex_a'], G['scale_a']); b = tex(G['tex_b'], G['scale_b'])
        msk = nt.nodes.new('ShaderNodeTexNoise'); msk.inputs['Scale'].default_value = G.get('mask_scale', 0.06); msk.inputs['Detail'].default_value = 6
        nt.links.new(coord.outputs['Object'], msk.inputs['Vector'])
        mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.42; mr.inputs['From Max'].default_value = 0.58
        nt.links.new(msk.outputs['Fac'], mr.inputs['Value'])
        geo = nt.nodes.new('ShaderNodeNewGeometry'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Normal'], sep.inputs['Vector'])
        slope = nt.nodes.new('ShaderNodeMapRange'); slope.inputs['From Min'].default_value = 0.93; slope.inputs['From Max'].default_value = 0.80
        nt.links.new(sep.outputs['Z'], slope.inputs['Value'])
        mx = nt.nodes.new('ShaderNodeMath'); mx.operation = 'MAXIMUM'
        nt.links.new(mr.outputs['Result'], mx.inputs[0]); nt.links.new(slope.outputs['Result'], mx.inputs[1])
        col = mix(a['Diffuse'], b['Diffuse'], mx.outputs[0])
        rough = mix(a['Rough'], b['Rough'], mx.outputs[0]); nrm = mix(a['nor_gl'], b['nor_gl'], mx.outputs[0])
        # caminhos e chão batido das vagas (máscara por vértice)
        at = nt.nodes.new('ShaderNodeVertexColor'); at.layer_name = 'mascara'
        sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(at.outputs['Color'], sp.inputs['Color'])
        if G.get('tex_path'):
            pth = tex(G['tex_path'], G.get('scale_path', 0.5))
            tinted = nt.nodes.new('ShaderNodeMix'); tinted.data_type = 'RGBA'; tinted.blend_type = 'MULTIPLY'; tinted.inputs['Factor'].default_value = 1
            nt.links.new(pth['Diffuse'], tinted.inputs[6]); tinted.inputs[7].default_value = (*G.get('path_tint', [1, 1, 1]), 1)
            pm = nt.nodes.new('ShaderNodeMath'); pm.operation = 'MAXIMUM'
            pad_k = nt.nodes.new('ShaderNodeMath'); pad_k.operation = 'MULTIPLY'; pad_k.inputs[1].default_value = G.get('pad_strength', 0.75)
            nt.links.new(sp.outputs['Green'], pad_k.inputs[0])
            nt.links.new(sp.outputs['Red'], pm.inputs[0]); nt.links.new(pad_k.outputs[0], pm.inputs[1])
            col = mix(col, tinted.outputs[2], pm.outputs[0]); rough = mix(rough, pth['Rough'], pm.outputs[0]); nrm = mix(nrm, pth['nor_gl'], pm.outputs[0])
        hsv = nt.nodes.new('ShaderNodeHueSaturation')
        hsv.inputs['Hue'].default_value, hsv.inputs['Saturation'].default_value, hsv.inputs['Value'].default_value = G.get('hsv', [0.5, 1, 1])
        nt.links.new(col, hsv.inputs['Color'])
        tint = nt.nodes.new('ShaderNodeMix'); tint.data_type = 'RGBA'; tint.blend_type = 'MULTIPLY'; tint.inputs['Factor'].default_value = 1
        nt.links.new(hsv.outputs['Color'], tint.inputs[6]); tint.inputs[7].default_value = (*G.get('tint', [1, 1, 1]), 1)
        nt.links.new(tint.outputs[2], bsdf.inputs['Base Color']); nt.links.new(rough, bsdf.inputs['Roughness'])
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = G.get('normal', 0.6)
        nt.links.new(nrm, nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
        bsdf.inputs['Specular IOR Level'].default_value = 0.2
        me.materials.append(gm)

    # ---------- peças de kit ----------
    def load(self, asset):
        if asset in self._cache: return self._cache[asset]
        kit, name = asset.split('/')
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(self.kits[kit], name + '.gltf'))
        new = [o for o in bpy.data.objects if o not in before]
        coll = bpy.data.collections.new('src_' + name)
        for o in new:
            for c in o.users_collection: c.objects.unlink(o)
            coll.objects.link(o)
        self._cache[asset] = coll
        return coll

    def instance(self, asset, loc, rot_z=0, scale=1, tilt=(0, 0), coll=None, name=None):
        inst = bpy.data.objects.new(name or asset, None)
        inst.instance_type = 'COLLECTION'; inst.instance_collection = self.load(asset)
        inst.location = loc
        inst.rotation_euler = (math.radians(tilt[0]), math.radians(tilt[1]), math.radians(rot_z))
        s = scale if isinstance(scale, (list, tuple)) else (scale,) * 3
        inst.scale = s
        (coll or self.root).objects.link(inst)
        return inst

    def instances(self):
        for p in self.cfg.get('common', []) + self.V.get('extra', []):
            x, y = p.get('x', 0), p.get('y', 0)
            self.instance(p['asset'], (x, y, self.height(x, y) + p.get('z', 0)), p.get('rot', 0), p.get('scale', 1), tuple(p.get('tilt', (0, 0))))

    def scatter(self):
        groups = self.cfg.get('scatter', []) + self.V.get('scatter', [])
        for k, sc in enumerate(groups):
            rnd = random.Random(self.seed * 100 + k)
            pts = []; tries = 0
            avoid = sc.get('avoid', [])
            while len(pts) < sc['count'] and tries < sc['count'] * 60:
                tries += 1
                x = rnd.uniform(*sc['x']); y = rnd.uniform(*sc['y'])
                if not sc.get('ignore_layout') and self.blocked(x, y, avoid): continue
                if sc.get('ignore_layout') and any(abs(x - a[0]) < a[2] and abs(y - a[1]) < a[3] for a in avoid): continue
                if sc.get('clump'):
                    n = noise.noise(Vector((x * sc['clump'], y * sc['clump'], k * 1.7)))
                    if n < sc.get('clump_min', 0.0): continue
                md = sc.get('min_dist', 0)
                if md and any((x - px) ** 2 + (y - py) ** 2 < md * md for px, py in pts): continue
                pts.append((x, y))
            for x, y in pts:
                self.instance(rnd.choice(sc['assets']), (x, y, self.height(x, y) + sc.get('sink', 0)), rnd.uniform(0, 360), rnd.uniform(*sc.get('scale', [1, 1])))

    def world(self):
        W = self.V['world']; scene = self.scene
        world = bpy.data.worlds.new('mundo'); world.use_nodes = True; scene.world = world
        wn = world.node_tree
        bg = wn.nodes['Background']; env = wn.nodes.new('ShaderNodeTexEnvironment')
        env.image = bpy.data.images.load(W['hdri'])
        mp = wn.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, 0, math.radians(W.get('rotation', 0)))
        tc = wn.nodes.new('ShaderNodeTexCoord')
        wn.links.new(tc.outputs['Generated'], mp.inputs['Vector']); wn.links.new(mp.outputs['Vector'], env.inputs['Vector'])
        wn.links.new(env.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = W['strength']
        if W.get('fog_density'):
            fb = W.get('fog_box', [260, 260, 30])
            bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 20, fb[2] / 2 - 2))
            box = bpy.context.object; box.name = 'neblina'; box.scale = fb
            for c in list(box.users_collection): c.objects.unlink(box)
            self.root.objects.link(box)
            fm = bpy.data.materials.new('neblina'); fm.use_nodes = True; fnt = fm.node_tree
            fnt.nodes.remove(fnt.nodes['Principled BSDF'])
            vol = fnt.nodes.new('ShaderNodeVolumePrincipled')
            vol.inputs['Density'].default_value = W['fog_density']
            vol.inputs['Color'].default_value = (*W.get('fog_color', [0.8, 0.8, 0.8]), 1)
            vol.inputs['Anisotropy'].default_value = W.get('fog_anisotropy', 0.4)
            fnt.links.new(vol.outputs['Volume'], fnt.nodes['Material Output'].inputs['Volume'])
            box.data.materials.append(fm)
            self.fog_obj = box

    def sun(self):
        L = self.V['sun']
        s = bpy.data.objects.new('sol', bpy.data.lights.new('sol', 'SUN'))
        s.data.energy = L['energy']; s.data.color = L['color']; s.data.angle = math.radians(L.get('softness', 1.5))
        s.rotation_euler = [math.radians(x) for x in L['rotation']]
        self.root.objects.link(s)
        for i, lp in enumerate(self.V.get('lights', [])):
            ld = bpy.data.lights.new(f'luz{i}', lp.get('type', 'POINT'))
            ld.energy = lp['energy']; ld.color = lp['color']; ld.shadow_soft_size = lp.get('radius', 0.3)
            lo = bpy.data.objects.new(f'luz{i}', ld); lo.location = lp['location']; self.root.objects.link(lo)

    # ---------- materiais do kit por variante ----------
    def grade_materials(self):
        V = self.V
        for m in bpy.data.materials:
            if m.get('graded') or not m.use_nodes: continue
            base = m.name.split('.')[0]
            nt2 = m.node_tree
            b2 = next((n for n in nt2.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if not b2: continue
            m['graded'] = 1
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

    # ---------- câmera e render ----------
    def camera(self, cam_name):
        C = self.cfg['cameras'][cam_name]; scene = self.scene
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
        cam.location = C['location']
        tgt = Vector(C['target']); d = tgt - Vector(C['location'])
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        if C.get('roll'): cam.rotation_euler.rotate_axis('Z', math.radians(C['roll']))
        cam.data.lens = C.get('lens', 50)
        cam.data.clip_end = 1000
        if C.get('shift'): cam.data.shift_x, cam.data.shift_y = C['shift']
        if C.get('dof'):
            cam.data.dof.use_dof = True; cam.data.dof.focus_distance = d.length; cam.data.dof.aperture_fstop = C['dof']
        scene.collection.objects.link(cam); scene.camera = cam
        r = C['resolution']; scale = self.cfg.get('res_scale', 1.0)
        scene.render.resolution_x, scene.render.resolution_y = int(r[0] * scale), int(r[1] * scale)
        scene.render.resolution_percentage = 100
        return cam

    def render_settings(self, samples=None):
        R = self.V.get('render', {}); scene = self.scene
        scene.render.engine = 'BLENDER_EEVEE_NEXT'
        ee = scene.eevee
        ee.taa_render_samples = samples or self.cfg.get('samples') or R.get('samples', 96)
        ee.use_raytracing = R.get('raytracing', True)
        ee.use_fast_gi = R.get('fast_gi', True); ee.fast_gi_distance = R.get('fast_gi_distance', 4.0)
        ee.use_shadows = True
        ee.shadow_ray_count = R.get('shadow_rays', 2); ee.shadow_step_count = R.get('shadow_steps', 8)
        ee.volumetric_end = R.get('volumetric_end', 160); ee.volumetric_tile_size = R.get('volumetric_tile', '8')
        ee.volumetric_samples = R.get('volumetric_samples', 64); ee.use_volumetric_shadows = R.get('volumetric_shadows', True)
        scene.view_settings.view_transform = 'AgX'
        scene.view_settings.look = R.get('look', 'AgX - Medium High Contrast')
        scene.view_settings.exposure = R.get('exposure', 0)
        scene.render.image_settings.file_format = 'PNG'
        scene.render.image_settings.color_depth = '8'
        scene.render.image_settings.color_mode = 'RGB'

    def post(self):
        P = self.V.get('post', {}); scene = self.scene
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
