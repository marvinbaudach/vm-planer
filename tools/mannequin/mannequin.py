# The shop-window mannequin beside the pilot form.
# blender -b -P mannequin.py -- <out dir> <job> [job ...]    see JOBS at the end; pack.py turns the frames into img/mannequin/
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
from mathutils import Vector, Euler
from sculpt import *
from head import PIVOT, head, turn
import jacket as J
S = bpy.context.scene


def mat(name, color, rough, metal=0, coat=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat
    return m


def suede(name, dark, light):
    """nap: brushed patches, fine grain and a soft sheen at the edges"""
    m = mat(name, dark, .95); t = m.node_tree; n = t.nodes; k = t.links; b = n['Principled BSDF']
    co = n.new('ShaderNodeTexCoord').outputs['Object']
    def noise(scale, detail):
        x = n.new('ShaderNodeTexNoise'); x.inputs['Scale'].default_value = scale; x.inputs['Detail'].default_value = detail; x.inputs['Roughness'].default_value = .62; k.new(co, x.inputs['Vector']); return x.outputs[0]
    ramp = n.new('ShaderNodeMapRange'); k.new(noise(1.7, 6), ramp.inputs[0]); ramp.inputs[1].default_value = .34; ramp.inputs[2].default_value = .68
    mix = n.new('ShaderNodeMix'); mix.data_type = 'RGBA'; k.new(ramp.outputs[0], mix.inputs['Factor']); mix.inputs[6].default_value = (*dark, 1); mix.inputs[7].default_value = (*light, 1)
    grain = n.new('ShaderNodeMapRange'); k.new(noise(38, 3), grain.inputs[0]); grain.inputs[1].default_value = .3; grain.inputs[2].default_value = .7; grain.inputs[3].default_value = .72; grain.inputs[4].default_value = 1.25
    mul = n.new('ShaderNodeVectorMath'); mul.operation = 'SCALE'; k.new(mix.outputs[2], mul.inputs[0]); k.new(grain.outputs[0], mul.inputs['Scale']); k.new(mul.outputs[0], b.inputs['Base Color'])
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .35; bump.inputs['Distance'].default_value = .02; k.new(noise(30, 4), bump.inputs['Height']); k.new(bump.outputs[0], b.inputs['Normal'])
    b.inputs['Sheen Weight'].default_value = .55; b.inputs['Sheen Roughness'].default_value = .45; b.inputs['Sheen Tint'].default_value = (.95, .62, .40, 1); b.inputs['Specular IOR Level'].default_value = .15
    return m


def soften(o, times, factor=.5):
    mod = o.modifiers.new('soft', 'SMOOTH'); mod.factor = factor; mod.iterations = times


cream = mat('cream', (.60, .495, .365), .60); cloth = suede('suede', (.040, .0180, .0108), (.080, .0365, .0210)); thread = mat('thread', (.22, .115, .055), .6)
copper = mat('button', (.42, .27, .17), .32, 1); black = mat('stand', (.020, .019, .018), .34, .6)
figure = bpy.data.objects.new('figure', None); S.collection.objects.link(figure)          # turns on the stand
joint = bpy.data.objects.new('joint', None); S.collection.objects.link(joint); joint.location = PIVOT; joint.parent = figure; joint.scale = (.93,) * 3

coat, body, whole = J.shapes()
top = mesh('head', head, (-1.2, -1.6, -.6), (1.2, 1.6, 2.7), .02, cream, joint); soften(top, 24)
parts = [mesh('jacket', lambda p: coat, J.LOW, J.HIGH, J.STEP, cloth), mesh('body', lambda p: body, J.LOW, J.HIGH, J.STEP, cream)]
soften(parts[0], 2); soften(parts[1], 16)
hand = mesh('hand', J.hand, (-.6, -.9, -2.1), (.6, .7, .9), .018, cream); soften(hand, 8)
hand.location = (2.42, -.44, -.12); hand.rotation_euler = Euler((-.14, .02, .55)); left = hand.copy(); S.collection.objects.link(left)
left.location.x *= -1; left.scale.x = -1; left.rotation_euler = Euler((-.10, -.02, -.48)); parts += [hand, left]
bpy.context.view_layer.update()
surface = J.Cloth(parts[0]); block = mesh('block', lambda p: whole, J.LOW, J.HIGH, J.STEP, cloth); bpy.context.view_layer.update()      # the jacket without its opening: the collar lies on it
rim, edge = J.collar(J.Cloth(block), cloth); bpy.data.objects.remove(block); parts.append(rim)
parts.append(J.stitches('stitches', J.seams(surface) + [edge], thread))
for z in J.BUTTONS: parts.append(J.button(*surface.on(-.02, z), copper))
for s in (-1, 1): parts.append(J.button(*surface.on(s * .98, 3.40), copper))
for o in parts: o.parent = figure

bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=.10, depth=1.8, location=(0, .05, -1.8)); rod = bpy.context.object
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=.19, depth=.22, location=(0, .05, -1.32)); bpy.context.object.data.materials.append(black); bpy.ops.object.shade_smooth_by_angle()
bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=1.35, depth=.10, location=(0, .05, -2.72)); plate = bpy.context.object
mod = plate.modifiers.new('b', 'BEVEL'); mod.width = .03; mod.segments = 3
for o in (rod, plate): o.data.materials.append(black); bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.shade_smooth_by_angle()


def area(loc, size, power, color, at=(0, 0, 4.6)):
    light = bpy.data.lights.new('l', 'AREA'); light.size = size; light.energy = power; light.color = color
    o = bpy.data.objects.new('l', light); o.location = loc; S.collection.objects.link(o); o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


spot = ((-7.5, -9.5, 15.5), 2.4, 3900, (1, .87, .69))      # the warm spot, from the front left above
chest = parts[1]                                         # the tip of the collar would throw a dark spot on the bare chest: the chest gets the same light without the collar in its way
for name, one, use in (('all but the chest', chest, 'receiver_collection'), ('all but the collar', rim, 'blocker_collection')):
    group = bpy.data.collections.new(name)
    for o in S.objects:
        if o.type == 'MESH' and o != one: group.objects.link(o)
    if use == 'receiver_collection': area(*spot).light_linking.receiver_collection = group
    else:
        only = bpy.data.collections.new('the chest'); only.objects.link(chest)
        light = area(*spot).light_linking; light.receiver_collection = only; light.blocker_collection = group
area((8, 7, 11), 3.0, 5200, (1, .80, .56))              # edge of light on the right
area((-9, 6, 8), 3.0, 1700, (1, .86, .70))              # and a quieter one on the left
area((8, -11, 4), 7.0, 380, (.92, .94, 1))
world = bpy.data.worlds.new('w'); S.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (1, .90, .78, 1); world.node_tree.nodes['Background'].inputs[1].default_value = .09

W, H = 640, 1200                                         # px of the whole picture
VIEW = 6.45                                              # units across
lens = bpy.data.cameras.new('c'); camera = bpy.data.objects.new('c', lens); S.collection.objects.link(camera); S.camera = camera
lens.sensor_fit = 'HORIZONTAL'; lens.sensor_width = 36; lens.lens = 36 * 44 / VIEW; camera.location = (0, -44, 6.4); camera.rotation_euler = (Vector((0, 0, 3.06)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
S.render.engine = 'CYCLES'; S.cycles.use_denoising = True; S.cycles.max_bounces = 5; S.render.film_transparent = True; S.render.use_persistent_data = True
S.render.threads_mode = 'FIXED'; S.render.threads = 5; S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'
S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'


HEADS = (15, 5)                                          # directions of the head: across, up and down
SINKS = 6                                                # steps of falling asleep
TURN = 40                                                # pictures of the turn on the stand
HEAD = (170, 0, 470, 430)                                # px, all the head ever covers
PACE = ((0, 7, 31, 39), (0, .20, .66, 1))                # picture and time: most pictures go to the fast part
SPIN = [(0, 0), (.13, -14), (.20, -10), (.66, 353), (.74, 369), (.83, 365), (.92, 359.4), (1, 360)]       # the body: winds up, turns, runs a little too far
LOOK = [(0, 0), (.13, 10), (.20, 10), (.36, -62), (.46, -70), (.58, 60), (.65, 16), (.73, -9), (.82, -4), (.92, .6), (1, 0)]  # the head on it: stays with the visitor, then comes round first


def soft(points, t):
    """a line through (time, value) without corners"""
    ts, vs = (np.array(v, 'd') for v in zip(*points)); m = np.gradient(vs, ts); m[0] = m[-1] = 0
    i = min(int(np.searchsorted(ts, t, 'right')) - 1, len(ts) - 2); h = ts[i + 1] - ts[i]; u = (t - ts[i]) / h
    return (2 * u ** 3 - 3 * u * u + 1) * vs[i] + (u ** 3 - 2 * u * u + u) * h * m[i] + (3 * u * u - 2 * u ** 3) * vs[i + 1] + (u ** 3 - u * u) * h * m[i + 1]


def shot(name, scale=100, samples=64, body=0, look=(0, 0, 0), box=None):
    if os.path.exists(f'{out}/{name}.png'): return
    figure.rotation_euler.z = math.radians(body); joint.rotation_euler = turn(*look)
    r = S.render; r.resolution_x, r.resolution_y, r.resolution_percentage, S.cycles.samples = W, H, scale, samples
    r.use_border = bool(box); r.use_crop_to_border = False
    if box: r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = box[0] / W, box[2] / W, 1 - box[3] / H, 1 - box[1] / H
    r.filepath = f'{out}/{name}.png'; bpy.ops.render.render(write_still=True)


def heads():
    """the head alone, cut out where the neck or the collar is in front of it: neighbouring pictures are moved over each other before they are blended"""
    for o in parts: o.is_holdout = True
    for row in range(HEADS[1]):
        for column in range(HEADS[0]): shot(f'h{row}{column:02d}', look=(column / 7 - 1, 1 - row / 2, 0), box=HEAD)
    for i in range(1, SINKS + 1): shot(f's{i}', look=(0, 0, i / SINKS), box=HEAD)
    for o in parts: o.is_holdout = False


def necks():
    """neck and collar with the shadow of the head, but without the head: soft shadows need fewer directions"""
    top.visible_camera = False
    for row in range(3):
        for column in range(5): shot(f'n{row}{column}', look=(column / 2 - 1, 1 - row, 0), box=HEAD)
    for i in (1, 2, 3): shot(f'm{i}', look=(0, 0, i / 3), box=HEAD)
    top.visible_camera = True


def turning(only=None):
    """the turn as a film, with the blur of the movement"""
    for f in range(-1, TURN + 1):
        t = float(np.interp(f, *PACE)); figure.rotation_euler.z = math.radians(soft(SPIN, t)); joint.rotation_euler = Euler((0, 0, math.radians(soft(LOOK, t))), 'YXZ')
        figure.keyframe_insert('rotation_euler', frame=f + 1); joint.keyframe_insert('rotation_euler', frame=f + 1)
    r = S.render; r.use_motion_blur = True; r.motion_blur_shutter = .8; r.use_border = False
    r.resolution_x, r.resolution_y, r.resolution_percentage, S.cycles.samples = W, H, 60, 64
    for f in only or range(TURN):
        if os.path.exists(f'{out}/t{f:02d}.png'): continue
        S.frame_set(f + 1); r.filepath = f'{out}/t{f:02d}.png'; bpy.ops.render.render(write_still=True)


out, jobs = sys.argv[sys.argv.index('--') + 1], sys.argv[sys.argv.index('--') + 2:]
JOBS = {
    'test': lambda: [shot('front', 100, 24), shot('left', 60, 24, 0, (-1, 0, 0)), shot('up', 60, 24, 0, (.6, 1, 0)), shot('asleep', 60, 24, 0, (0, 0, 1)), shot('back', 60, 24, 180)],
    'rest': lambda: shot('rest', samples=160), 'heads': heads, 'necks': necks, 'turn': turning, 'turn-test': lambda: turning(range(0, TURN, 3)),
}
for job in jobs: JOBS[job]()
