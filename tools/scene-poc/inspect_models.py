# Importa cada glTF e registra dimensões e materiais (para padronizar escala e grade).
import bpy, sys, os, json
args = sys.argv[sys.argv.index('--') + 1:]
folder, names, out = args[0], args[1].split(','), args[2]
res = {}
for n in names:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(folder, n + '.gltf'))
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    import mathutils
    mn = mathutils.Vector((1e9,)*3); mx = mathutils.Vector((-1e9,)*3)
    for o in objs:
        for c in o.bound_box:
            w = o.matrix_world @ mathutils.Vector(c)
            mn = mathutils.Vector(map(min, mn, w)); mx = mathutils.Vector(map(max, mx, w))
    mats = sorted({s.material.name for o in objs for s in o.material_slots if s.material})
    res[n] = {'min': [round(v, 3) for v in mn], 'max': [round(v, 3) for v in mx], 'meshes': len(objs), 'materials': mats}
json.dump(res, open(out, 'w'), indent=1)
