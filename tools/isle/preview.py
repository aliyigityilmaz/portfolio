"""Render preview sheets of the models: blender -b tools/isle/isle-models.blend -P tools/isle/preview.py -- outdir"""
import bpy, sys, math, os
from mathutils import Vector
out = sys.argv[sys.argv.index('--') + 1]
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sh = sc.display.shading
sh.light = 'STUDIO'; sh.color_type = 'VERTEX'; sh.show_shadows = True; sh.show_cavity = False
sc.display.shading.background_type = 'VIEWPORT' if hasattr(sc.display.shading, 'background_type') else None
sc.render.film_transparent = False
sc.world = bpy.data.worlds.new('w'); sc.world.color = (0.55, 0.7, 0.85)
sc.render.resolution_x, sc.render.resolution_y = 900, 900
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 60
def shoot(names, name, yaw=0.5, pitch=0.15, pad=1.25):
    obs = [o for o in bpy.data.objects if o.type == 'MESH']
    for o in obs: o.hide_render = o.name not in names
    pts = [o.matrix_world @ Vector(c) for o in obs if o.name in names for c in o.bound_box]
    mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)])
    c = (mn + mx) / 2; r = (mx - mn).length / 2 * pad
    d = r / math.tan(cam.data.angle / 2)
    cam.location = c + Vector((math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch))) * d
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(out, name + '.png'); bpy.ops.render.render(write_still=True)
hero = [n for n in bpy.data.objects.keys() if n.startswith('hero_')]
sc.view_settings.view_transform = 'Standard'
shoot(hero, 'hero_front', yaw=0.0, pitch=0.05, pad=1.0)
shoot(hero, 'hero_34', yaw=0.6, pitch=0.2, pad=1.0)
shoot(['hero_head'], 'hero_face', yaw=0.25, pitch=0.05, pad=0.85)
shoot(hero, 'hero_back', yaw=2.6, pitch=0.2, pad=1.0)
only = sys.argv[sys.argv.index('--') + 2:] if len(sys.argv) > sys.argv.index('--') + 2 else None
for n in (only or ['tree_0', 'tree_2', 'pine_0', 'palm', 'rock_0', 'cottage', 'turtle', 'slime_0', 'lighthouse', 'temple_base', 'sky_island', 'coin', 'shard', 'cloud_0', 'bush_1', 'flower_2', 'sign', 'pillar_broken']):
    shoot([n], n, yaw=0.6, pitch=0.3)
