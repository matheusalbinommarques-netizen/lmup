"""Prancha do caseiro: o mesmo modelo em várias poses e enquadramentos, no ambiente do acampamento.

Uso: run-blender.sh char_sheet.py <camp.json> <variante> <pasta_saida> <poses.json> [samples=N] [so=id1,id2]
poses.json: {"poses": [{"id", "action", "frame", "rot", "cam": "corpo|retrato|plano", "props": [...]}]}
Para cada pose: <id>.png (fundo do ambiente) e, se "alpha": true, <id>-alpha.png (fundo transparente).
"""
import bpy, sys, os, json, time, math
sys.path.insert(0, os.path.dirname(__file__))
from mathutils import Vector, Matrix
from lib_env import Env
import lib_proc as P
import lib_char as C

args = sys.argv[sys.argv.index('--') + 1:]
cfg_path, variant, out, poses_path = args[:4]
opts = dict(a.split('=', 1) for a in args[4:])
cfg = json.load(open(cfg_path, encoding='utf-8'))
cfg['samples'] = int(opts.get('samples', 64))
spec = json.load(open(poses_path, encoding='utf-8'))
only = set(opts['so'].split(',')) if 'so' in opts else None
os.makedirs(out, exist_ok=True)
t0 = time.time()
env = Env(cfg, variant)
env.build()
spot = Vector(spec.get('spot', (0, 2.5, 0)))
spot.z = env.height(spot.x, spot.y)
coll = bpy.data.collections.new('caseiro'); bpy.context.scene.collection.children.link(coll)
par = bpy.data.objects.new('vaga-caseiro', None); par.location = spot; coll.objects.link(par)
B = P.Builder(env, coll, par, 3)
s = time.time()
arm, meshes = C.assemble('caseiro', tuple(spec.get('hair', ('Hair_SimpleParted', 'Hair_Beard'))), spec.get('outfit_tint'))
for o in [arm] + meshes:
    for c in list(o.users_collection): c.objects.unlink(o)
    coll.objects.link(o)
arm.parent = par
assemble_s = time.time() - s
for it in spec.get('set', []):   # cenário fixo da prancha (toco, fogueira...)
    it = dict(it); t = it.pop('t', 'asset')
    if t == 'asset': B.asset(it['a'], it.get('at', (0, 0, 0)), it.get('rot', 0), it.get('s', 1), tuple(it.get('tilt', (0, 0))))
    else: P.PRIMS[t](B, **it)
env.grade_materials()
env.render_settings()
sc = bpy.context.scene
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
env.post()
times = []
prop_objs = []


def frame_cam(kind, rot):
    F = spec['framings'][kind]
    yaw = math.radians(rot + F.get('yaw', 0))
    d = Vector((math.sin(yaw), -math.cos(yaw), 0))  # frente do personagem é -Y local
    tgt = spot + Vector((0, 0, F['target_z']))
    cam.location = tgt + d * F['dist'] + Vector((0, 0, F.get('up', 0)))
    cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = F['lens']
    cam.data.dof.use_dof = bool(F.get('fstop')); cam.data.dof.focus_distance = (tgt - cam.location).length
    cam.data.dof.aperture_fstop = F.get('fstop', 8)
    sc.render.resolution_x, sc.render.resolution_y = F['res']


for p in spec['poses']:
    if only and p['id'] not in only: continue
    for o in prop_objs: bpy.data.objects.remove(o, do_unlink=True)
    prop_objs.clear()
    for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
    arm.rotation_euler = (0, 0, math.radians(p.get('rot', 0)))
    arm.location = Vector(p.get('at', (0, 0, 0)))
    bpy.context.view_layer.update()
    if p.get('action'): C.pose(arm, p['action'], p.get('frame', 1))
    if p.get('look'): C.look(arm, p['look'])
    before = set(coll.objects)
    for it in p.get('props', []):
        it = dict(it)
        o = B.asset(it['a'], (0, 0, 0), 0, it.get('s', 1))
        o.parent = arm; o.parent_type = 'BONE'; o.parent_bone = it['bone']
        o.matrix_parent_inverse = Matrix.Identity(4)
        bone = arm.data.bones[it['bone']]
        o.matrix_parent_inverse = Matrix.Translation((0, -bone.length, 0))
        o.location = Vector(it.get('offset', (0, 0, 0)))
        o.rotation_euler = [math.radians(v) for v in it.get('orient', (0, 0, 0))]
    for it in p.get('objs', []):   # cenário só desta pose (toco para sentar, caixote...)
        it = dict(it); t = it.pop('t', 'asset')
        if t == 'asset': B.asset(it['a'], it.get('at', (0, 0, 0)), it.get('rot', 0), it.get('s', 1), tuple(it.get('tilt', (0, 0))))
        else: P.PRIMS[t](B, **it)
    for it in p.get('lights', []):
        P.light(B, it['at'], it['energy'], it['color'], it.get('radius', 0.2))
    prop_objs += [o for o in coll.objects if o not in before]
    env.grade_materials()
    frame_cam(p.get('cam', 'corpo'), p.get('rot', 0) + p.get('cam_yaw', 0))
    s = time.time()
    sc.render.filepath = os.path.join(out, p['id'] + '.png'); bpy.ops.render.render(write_still=True)
    times.append((p['id'], round(time.time() - s, 1)))
    if p.get('alpha'):
        lc = bpy.context.view_layer.layer_collection.children['ambiente']; lc.holdout = True
        if env.fog_obj: env.fog_obj.hide_render = True
        sc.render.film_transparent = True; sc.render.image_settings.color_mode = 'RGBA'; sc.use_nodes = False
        sc.render.filepath = os.path.join(out, p['id'] + '-alpha.png'); bpy.ops.render.render(write_still=True)
        lc.holdout = False; sc.render.film_transparent = False; sc.render.image_settings.color_mode = 'RGB'; sc.use_nodes = True
        if env.fog_obj: env.fog_obj.hide_render = False
json.dump({'assemble_s': round(assemble_s, 1), 'total_s': round(time.time() - t0, 1), 'renders': times},
          open(os.path.join(out, 'tempos-personagem.json'), 'w'), indent=1)
print('TOTAL', round(time.time() - t0, 1), times)
