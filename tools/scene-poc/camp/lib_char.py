"""Caseiro: personagem montado com peças CC0 do Quaternius e posado com a Universal Animation Library.

- corpo e roupa: Modular Character Outfits - Fantasy (Male_Peasant, glTF, esqueleto de 65 ossos padrão UE);
- cabeça, olhos e sobrancelhas: Universal Base Characters (Superhero_Male_FullBody; só a cabeça é mantida,
  como o leia-me do pacote de roupas recomenda);
- cabelo e barba: Universal Base Characters, Hairstyles "Rigged to Head Bone";
- pose: um quadro de uma ação da Universal Animation Library (FBX padrão UE, mesmos nomes de ossos),
  transferida osso a osso no espaço do mundo (o importador FBX e o glTF orientam os ossos de forma diferente,
  então copiar a ação direto não serve).
Sem animação: cada "nível" do personagem é uma pose parada (ação + quadro), posição e acessórios.
"""
import bpy, os, math
from mathutils import Vector, Matrix

A = 'D:/Projetos/LMUP-poc/assets'
OUTFIT = A + '/outfits/Modular Character Outfits - Fantasy[Standard]/Exports/glTF (Godot-Unreal)/Outfits/Male_Peasant.gltf'
BASE = A + '/characters/Universal Base Characters[Standard]/Base Characters/Godot - UE/Superhero_Male_FullBody.gltf'
HAIR = A + '/characters/Universal Base Characters[Standard]/Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)'
UAL = A + '/anim/Animation Library[Standard]/Unreal Engine/AL_Standard.fbx'
_src = {}


def _import(path, fn):
    before = set(bpy.data.objects)
    fn(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def _purge(objs):
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)


def ual_rig():
    """Importa a biblioteca de animação uma vez e devolve a armadura (fora de qualquer coleção da cena)."""
    if 'rig' in _src: return _src['rig']
    new = _import(UAL, lambda filepath: bpy.ops.import_scene.fbx(filepath=filepath, use_anim=True))
    rig = next(o for o in new if o.type == 'ARMATURE')
    _purge([o for o in new if o is not rig])
    for c in list(rig.users_collection): c.objects.unlink(rig)
    bpy.context.scene.collection.objects.link(rig)  # precisa estar na cena para avaliar a pose
    rig.hide_render = True; rig.hide_viewport = False
    _src['rig'] = rig
    return rig


def assemble(name='caseiro', hair=('Hair_SimpleParted', 'Hair_Beard'), outfit_tint=None):
    new = _import(OUTFIT, lambda filepath: bpy.ops.import_scene.gltf(filepath=filepath))
    ico = [o for o in new if o.name.startswith('Icosphere')]
    arm = next(o for o in new if o.type == 'ARMATURE'); arm.name = name
    parts = [o for o in new if o.type == 'MESH' and o not in ico]
    _purge(ico)
    # cabeça do personagem-base
    nb = _import(BASE, lambda filepath: bpy.ops.import_scene.gltf(filepath=filepath))
    bico = [o for o in nb if o.name.startswith('Icosphere')]
    barm = [o for o in nb if o.type == 'ARMATURE']
    for o in [o for o in nb if o.type == 'MESH' and o not in bico]:
        if o.name.lower().startswith('superhero'):
            keep = {o.vertex_groups[g].index for g in ('Head', 'neck_01') if g in o.vertex_groups}
            import bmesh
            bm = bmesh.new(); bm.from_mesh(o.data)
            dl = bm.verts.layers.deform.active
            kill = [v for v in bm.verts if sum(w for gi, w in v[dl].items() if gi in keep) < 0.5]
            bmesh.ops.delete(bm, geom=kill, context='VERTS'); bm.to_mesh(o.data); bm.free()
        parts.append(o)
    _purge(bico + barm)
    for h in hair:
        nh = _import(f'{HAIR}/{h}.gltf', lambda filepath: bpy.ops.import_scene.gltf(filepath=filepath))
        junk = [o for o in nh if o.type != 'MESH' or o.name.startswith('Icosphere')]
        parts += [o for o in nh if o not in junk]
        _purge(junk)
    for o in parts:
        mw = o.matrix_world.copy()
        o.parent = arm; o.matrix_world = mw
        mods = [m for m in o.modifiers if m.type == 'ARMATURE']
        if mods:
            for m in mods: m.object = arm
        else:
            o.parent_type = 'BONE'; o.parent_bone = 'Head'; o.matrix_world = mw
    if outfit_tint:
        for o in parts:
            for s in o.material_slots:
                if s.material and s.material.name.startswith('MI_Peasant') and not s.material.get('tinted'):
                    _tint(s.material, outfit_tint); s.material['tinted'] = 1
    return arm, parts


def _tint(m, rgb):
    nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    src = b.inputs['Base Color']
    if not src.is_linked: return
    mt = nt.nodes.new('ShaderNodeMix'); mt.data_type = 'RGBA'; mt.blend_type = 'MULTIPLY'; mt.inputs['Factor'].default_value = 1
    nt.links.new(src.links[0].from_socket, mt.inputs[6]); mt.inputs[7].default_value = (*rgb, 1)
    nt.links.new(mt.outputs[2], src)


def _order(arm):
    out = []
    def walk(b):
        out.append(b.name)
        for c in b.children: walk(c)
    for b in arm.data.bones:
        if b.parent is None: walk(b)
    return out


def pose(arm, action, frame, root_motion=False):
    """Copia a pose do quadro 'frame' da ação UAL para a armadura do caseiro (rotação de cada osso no mundo)."""
    rig = ual_rig()
    act = next(a for a in bpy.data.actions if a.name.endswith('|' + action) or a.name == action)
    rig.animation_data_create(); rig.animation_data.action = act
    if hasattr(act, 'slots') and len(act.slots) and rig.animation_data.action_slot is None:
        rig.animation_data.action_slot = act.slots[0]   # Blender 4.4+: ação com slots
    bpy.context.scene.frame_set(int(frame))
    bpy.context.view_layer.update()
    # alinha a escala: altura da pélvis em repouso
    s_h = (rig.matrix_world @ rig.data.bones['pelvis'].head_local).z
    t_h = (arm.matrix_world @ arm.data.bones['pelvis'].head_local).z
    k = t_h / s_h if s_h else 1.0
    for name in _order(arm):
        if name not in rig.pose.bones: continue
        sb, tb = rig.data.bones[name], arm.data.bones[name]
        Rs = (rig.matrix_world @ sb.matrix_local).to_quaternion()
        Ps = (rig.matrix_world @ rig.pose.bones[name].matrix).to_quaternion()
        Rt = (arm.matrix_world @ tb.matrix_local).to_quaternion()
        world_rot = (Ps @ Rs.inverted()) @ Rt
        pb = arm.pose.bones[name]
        cur = pb.matrix.copy()
        rot_arm = (arm.matrix_world.to_quaternion().inverted() @ world_rot).to_matrix().to_4x4()
        loc = cur.translation
        if name == 'pelvis':
            ps = rig.matrix_world @ rig.pose.bones[name].matrix.translation
            rs = rig.matrix_world @ sb.head_local
            off = (ps - rs) * k
            if not root_motion: off.x = off.y = 0
            loc = arm.matrix_world.inverted() @ ((arm.matrix_world @ tb.head_local) + off)
        pb.matrix = Matrix.Translation(loc) @ rot_arm
        bpy.context.view_layer.update()


def build(env, B, pf, level):
    """Usado pelo build_camp: cria o caseiro na vaga, na pose do nível pedido."""
    L = pf['levels'][level]
    arm, meshes = assemble(pf.get('name_id', 'caseiro'), tuple(pf.get('hair', ('Hair_SimpleParted', 'Hair_Beard'))), pf.get('outfit_tint'))
    for o in [arm] + meshes:
        for c in list(o.users_collection): c.objects.unlink(o)
        B.coll.objects.link(o)
    bpy.context.scene.collection.children.link(B.coll)
    arm.parent = B.parent
    arm.location = Vector(L.get('at', (0, 0, 0))); arm.rotation_euler = (0, 0, math.radians(L.get('rot', 0)))
    bpy.context.view_layer.update()
    pose(arm, L['action'], L.get('frame', 1))
    for it in L.get('props', []):
        it = dict(it); t = it.pop('t', 'asset')
        if t == 'asset':
            o = B.asset(it['a'], it.get('at', (0, 0, 0)), it.get('rot', 0), it.get('s', 1), it.get('tilt', (0, 0)))
            if it.get('bone'):
                # acessório preso à mão: parentesco de osso com deslocamento local
                mw = None
                o.parent = arm; o.parent_type = 'BONE'; o.parent_bone = it['bone']
                o.matrix_parent_inverse = Matrix.Identity(4)
                o.location = Vector(it.get('offset', (0, 0, 0)))
                o.rotation_euler = [math.radians(v) for v in it.get('orient', (0, 0, 0))]
        else:
            import lib_proc as P
            P.PRIMS[t](B, **it)
    bpy.context.scene.collection.children.unlink(B.coll)
    return arm


def look(arm, up_deg):
    """Ajuste fino do olhar: gira pescoço e cabeça em torno do eixo X do personagem (positivo = para cima)."""
    for name, k in (('neck_01', 0.4), ('Head', 0.6)):
        pb = arm.pose.bones[name]
        h = pb.matrix.translation.copy()
        R = Matrix.Rotation(math.radians(-up_deg * k), 4, 'X')
        pb.matrix = Matrix.Translation(h) @ R @ Matrix.Translation(-h) @ pb.matrix
        bpy.context.view_layer.update()
