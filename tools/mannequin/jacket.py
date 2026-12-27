# The suede trucker jacket and the body inside it. Front pieces (flaps, placket, yoke) are drawn in the plane of the front (x, z) and laid on the surface.
import math, random
import bpy, bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from sculpt import *

BAND = .58        # height of the waistband
YOKE = 3.95       # the seam across the chest
SHOULDER, ELBOW, WRIST = (1.74, .14, 4.40), (2.24, .20, 2.35), (2.38, -.36, .10)
LOW, HIGH, STEP = (-3.7, -2.0, -1.4), (3.7, 2.0, 7.0), .025
FLAP = [(.50, 3.90), (1.46, 3.90), (1.46, 3.40), (.98, 3.16), (.50, 3.40)]
BUTTONS = (.29, 1.14, 1.92, 2.70, 3.48, 4.22)
SEAMS = [[(.62, 3.26), (.70, 1.9), (.60, BAND)], [(1.36, 3.34), (1.28, 1.9), (1.05, BAND)]]     # from the pocket to the band
BACK_SEAMS = [[(1.12, YOKE), (.98, 2.2), (.80, BAND)]]


def profile(z, points):
    """a soft line through (z, value) pairs"""
    zs, vs = zip(*points); fine = np.arange(-3, 8, .02); line = np.interp(fine, zs, vs)
    for _ in range(3): line = np.convolve(np.pad(line, 8, 'edge'), np.ones(17) / 17, 'valid')
    return np.interp(z, fine, line).astype('f')


def torso(p):
    x, y, z = p
    a = profile(z, [(-1.4, 1.40), (-.6, 1.47), (0, 1.45), (1, 1.42), (2.4, 1.70), (3.6, 1.98), (4.2, 1.96), (4.6, 1.84), (4.9, 1.58), (5.15, 1.22), (5.4, .94), (5.75, .72), (6.4, .62)])
    b = profile(z, [(-1.4, .90), (-.6, 1.02), (0, .98), (1, .96), (2.4, 1.10), (3.5, 1.20), (4.3, 1.08), (4.9, .86), (5.4, .68), (5.8, .62), (6.4, .60)])
    c = profile(z, [(-.6, .04), (1, .02), (2.4, -.03), (3.5, -.08), (4.4, .06), (5.3, .20), (6.4, .16)])
    d = ((np.abs(x / a) ** 2.45 + np.abs((y - c) / b) ** 2.45) ** (1 / 2.45) - 1) * np.minimum(a, b)
    gx, gy, gz = np.gradient(d, STEP)
    return d / np.maximum(np.sqrt(gx * gx + gy * gy + gz * gz), .35)


def waves(p, freq, seed):
    """soft random hills, about -1..1"""
    r = np.random.default_rng(seed); out = 0
    for _ in range(7):
        k = r.normal(size=3); k *= freq * r.uniform(.6, 1.4) / np.linalg.norm(k)
        out = out + np.sin(p[0] * k[0] + p[1] * k[1] + p[2] * k[2] + r.uniform(0, 6.28)).astype('f')
    return out / 3.2


def bell(v, at, width): return np.exp(-((v - at) / width) ** 2)


def inside(x, z, points):
    """signed distance to a convex outline in the front plane, negative inside; points clockwise"""
    d = None
    for (x0, z0), (x1, z1) in zip(points, points[1:] + points[:1]):
        n = math.hypot(x1 - x0, z1 - z0); e = ((x - x0) * (z0 - z1) + (z - z0) * (x1 - x0)) / n
        d = e if d is None else np.maximum(d, e)
    return d


def along(x, z, line):
    """distance to a line of points in the front plane"""
    d = None
    for (x0, z0), (x1, z1) in zip(line, line[1:]):
        dx, dz = x1 - x0, z1 - z0; t = np.clip(((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz), 0, 1)
        e = np.hypot(x - x0 - t * dx, z - z0 - t * dz); d = e if d is None else np.minimum(d, e)
    return d


def armhole(z): return 1.80 + .10 * np.sin((z - 3.3) * 1.5)


def shapes():
    """the fields of the jacket and of the body inside it, on one grid"""
    axes = [np.arange(LOW[i], HIGH[i], STEP, dtype='f') for i in range(3)]
    p = np.meshgrid(*axes, indexing='ij', sparse=True); x, y, z = p; ax = np.abs(x); q = (ax, y, z); front = y < 0
    core = torso(p)
    # sleeves: s runs down the arm, 0..1..2
    arm = join(capsule(q, SHOULDER, ELBOW, .66, .53), capsule(q, ELBOW, WRIST, .53, .43), .16)
    s = np.where(z > ELBOW[2], (SHOULDER[2] - z) / (SHOULDER[2] - ELBOW[2]), 1 + (ELBOW[2] - z) / (ELBOW[2] - WRIST[2]))
    side = np.sign(x)
    bend = waves((x * 1.0, y, z * .6), 1.5, 3)
    lean = (y - .2) * side
    crease = 1 - np.abs(np.sin(s * 7.0 + lean * 2.6 + bend * 1.9)) ** .8          # sharp valleys between soft hills, slanting around the arm
    fine = 1 - np.abs(np.sin(s * 11.0 - lean * 3.1 + 1.6 * waves(p, 1.9, 4) + 1)) ** .8
    inner = smooth(.75, -.45, y)
    arm = arm + .075 * bell(s, 1.03, .26) * inner * (crease - .3) + .050 * bell(s, 1.62, .20) * (fine - .3) + .030 * bell(s, .50, .30) * (crease - .3) + .022 * waves(p, 2.1, 5)
    cuff = smooth(1.795, 1.815, s); arm = arm - .045 * cuff + .05 * bell(s, 1.80, .012)
    # the torso: pulls from the armpit, falls loosely on to the band
    r = np.hypot(ax - 1.95, z - 3.35); angle = np.arctan2(3.35 - z, 1.95 - ax)
    pull = (1 - np.abs(np.sin(angle * 5.2 + side * .6 + .5 * waves(p, 1.6, 8))) ** .8) * bell(r, .75, .55) * smooth(.2, .6, r)
    loose = bell(z, BAND + .42, .42) * (.050 + .030 * np.sin(x * 5.2 + 1.2 * waves(p, 1.3, 9)))
    coat = core - .14 - loose * (z > BAND) + .085 * pull + .016 * waves(p, 2.4, 11)
    # pieces laid on: every edge is a small step
    coat = coat - .035 * smooth(YOKE - .012, YOKE + .012, z) * smooth(1.86, 1.66, ax) - .03 * smooth(BAND + .012, BAND - .012, z)
    coat = np.where(front, coat - .050 * smooth(.185, .165, x) * smooth(-.75, -.17, x), coat)          # the left front lies over the right one
    flap = inside(ax, z, FLAP); coat = np.where(front, coat - .065 * smooth(.012, -.012, flap), coat)
    for line in SEAMS: coat = np.where(front, coat + .030 * bell(along(ax, z, line), 0, .028), coat)
    for line in BACK_SEAMS: coat = np.where(front, coat, coat + .030 * bell(along(ax, z, line), 0, .028))
    coat = coat + .05 * bell(z, BAND, .022)
    all_ = join(coat, arm, .10 + .22 * smooth(2.9, 3.7, z))
    hole = bell(ax - armhole(z), 0, .030) * smooth(3.2, 3.5, z) * (np.abs(arm - coat) < .5)
    all_ = all_ + .028 * hole - .020 * smooth(armhole(z) + .02, armhole(z) - .02, ax) * smooth(3.2, 3.6, z)
    all_ = np.maximum(np.maximum(all_, -z), z - 5.34 - .10 * y)                                                                         # hem
    whole = all_
    # neck opening: round at the back, a narrow V at the front
    neck = capsule(p, (0, .22, 5.35), (0, .10, 7), .80, .84)
    v = np.maximum(np.maximum(ax - .07 - .24 * smooth(4.45, 4.95, z) - .60 * smooth(4.93, 5.15, z), 4.45 - z), np.maximum(y - .1, -(core + .30)))
    all_ = cut(all_, np.minimum(neck, v), .04)
    # hollow cuffs
    all_ = cut(all_, capsule(q, (2.33, -.12, .80), (2.41, -.46, -.4), .37, .37), .03)
    hip = cut(core + .04, ellipsoid(p, (0, .04, -3.05), (4.2, 3.4, 2.15)), .5)
    body = join(np.where(z < 0, hip, core + .16), capsule(p, (0, .22, 5.2), (0, .08, 7.1), .54, .47), .55)
    return all_, body, whole


def hand(p):
    """a calm hand without lines, the palm towards the leg; the origin is the wrist"""
    x, y, z = p
    d = join(capsule(p, (0, 0, .7), (0, 0, -.10), .30, .25), ellipsoid(p, (-.01, -.01, -.62), (.155, .345, .52)), .22)
    for k, (at, long) in enumerate(((-.235, .74), (-.08, .84), (.08, .79), (.23, .62))):
        knuckle = (-.02, at, -.98 + .05 * abs(k - 1)); middle = (-.06, at * .96 - .02, knuckle[2] - long * .5); tip = (-.20, at * .90 - .02, knuckle[2] - long)
        d = join(d, np.minimum(capsule(p, knuckle, middle, .092, .086), capsule(p, middle, tip, .086, .070)), .05)
    thumb = np.minimum(capsule(p, (-.03, -.22, -.40), (-.12, -.38, -.82), .115, .092), capsule(p, (-.12, -.38, -.82), (-.20, -.36, -1.18), .092, .070))
    return join(d, thumb, .16)


class Cloth:
    """The finished surface of the jacket, to lay stitches, buttons and the collar on."""
    def __init__(self, o):
        self.tree = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get())

    def on(self, x, z, back=False):
        way = -1 if back else 1
        at, n, _, _ = self.tree.ray_cast(Vector((x, -5 * way, z)), Vector((0, way, 0)))
        return at, n

    def lift(self, point, above):
        """the point, at least this far above the surface"""
        at, n, _, _ = self.tree.find_nearest(point); d = (point - at).dot(n)
        return point if d >= above else point + n * (above - d)


def stitches(name, lines, m, long=.062, gap=.036, thick=.0095):
    """lines: [[(point, normal), ...], ...]; a thread that comes out and goes in again"""
    ball = bmesh.new(); bmesh.ops.create_uvsphere(ball, u_segments=8, v_segments=6, radius=1); ball.verts.ensure_lookup_table()
    shape = np.array([v.co for v in ball.verts], 'f'); faces = [[v.index for v in f.verts] for f in ball.faces]; ball.free()
    verts, polys = [], []
    for line in lines:
        walked = 0
        for (a, n), (b, _) in zip(line, line[1:]):
            step = (b - a).length; walked += step
            if walked < long + gap or step == 0: continue
            walked = 0; along_ = (b - a).normalized(); side = n.cross(along_).normalized(); up = along_.cross(side)
            base = len(verts) * len(shape); at = b + up * thick * .35
            verts.append(np.array(at, 'f') + shape[:, :1] * np.array(along_, 'f') * long / 2 + shape[:, 1:2] * np.array(side, 'f') * thick + shape[:, 2:] * np.array(up, 'f') * thick)
            polys += [[base + i for i in f] for f in faces]
    data = bpy.data.meshes.new(name); data.from_pydata(np.concatenate(verts).tolist(), [], polys); data.shade_smooth(); data.materials.append(m)
    o = bpy.data.objects.new(name, data); bpy.context.scene.collection.objects.link(o)
    return o


def dense(line, step=.008):
    out = []
    for (x0, z0), (x1, z1) in zip(line, line[1:]):
        n = max(int(math.hypot(x1 - x0, z1 - z0) / step), 1); out += [(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n) for i in range(n)]
    return out


def seams(cloth):
    """every line that is stitched, as points on the jacket"""
    front, back = [], []
    for s in (-1, 1):
        inset = [(FLAP[0][0] + .06, FLAP[0][1]), (FLAP[4][0] + .06, FLAP[4][1] + .035), (FLAP[3][0], FLAP[3][1] + .068), (FLAP[2][0] - .06, FLAP[2][1] + .035), (FLAP[1][0] - .06, FLAP[1][1])]
        front.append([(s * x, z) for x, z in inset])
        for line in SEAMS: front.append([(s * (x + .055), z) for x, z in line])
        for line in BACK_SEAMS: back.append([(s * (x - .055), z) for x, z in line])
        hole = [(s * (float(armhole(z)) - .075), z) for z in np.arange(3.55, 5.02, .05)]; front.append(hole); back.append(hole)
    yoke = [(-1.72, YOKE + .06), (1.72, YOKE + .06)]; back.append(yoke); front += [[(-1.72, YOKE + .06), (-.2, YOKE + .06)], [(.2, YOKE + .06), (1.72, YOKE + .06)]]
    for z in (BAND - .06, .07): front.append([(-1.45, z), (1.45, z)]); back.append([(-1.45, z), (1.45, z)])
    front += [[(.115, .1), (.115, 4.5)], [(-.20, .1), (-.20, 4.45)]]
    lines = []
    for group, behind in ((front, False), (back, True)):
        for line in group:
            hits = [cloth.on(x, z, behind) for x, z in dense(line)]; lines.append([h for h in hits if h[0]])
    # around the cuffs
    for s in (-1, 1):
        for z in (.63, .22):
            t = (z - .10) / (ELBOW[2] - .10); mid = Vector((s * (WRIST[0] + (ELBOW[0] - WRIST[0]) * t), WRIST[1] + (ELBOW[1] - WRIST[1]) * t, z)); ring = []
            for i in range(420):
                a = i / 420 * 2 * math.pi; way = Vector((math.cos(a), math.sin(a), 0)); at, n, _, _ = cloth.tree.ray_cast(mid + way * 3, -way)
                if at and (at - mid).length < .8: ring.append((at, n))
            lines.append(ring)
    return lines


def button(at, n, metal, size=.115):
    """a jeans button: a raised rim and a dome in the middle"""
    ring = [(0, .050), (.30, .046), (.44, .030), (.58, .028), (.74, .050), (.90, .056), (1, .040), (1, 0)]
    count = 40; verts, faces = [], []; turn = n.to_track_quat('Z', 'Y')
    for r, h in ring: verts += [at + turn @ Vector((math.cos(i / count * 6.28319) * r * size, math.sin(i / count * 6.28319) * r * size, h * size / .115 + .004)) for i in range(count)]
    for k in range(len(ring) - 1): faces += [(k * count + i, (k + 1) * count + i, (k + 1) * count + (i + 1) % count, k * count + (i + 1) % count) for i in range(count)]
    data = bpy.data.meshes.new('button'); data.from_pydata(verts, [], faces); data.shade_smooth(); data.materials.append(metal)
    o = bpy.data.objects.new('button', data); bpy.context.scene.collection.objects.link(o)
    return o


# one half of the collar, from the middle of the back to the front: foot of the stand, fold, outer edge
COLLAR = [((0, 1.00, 5.42), (0, 1.02, 6.06), (0, 1.36, 5.36)), ((.55, .86, 5.42), (.60, .86, 6.02), (.86, 1.16, 5.30)), ((.86, .36, 5.40), (.93, .34, 5.86), (1.42, .46, 5.20)),
          ((.80, -.22, 5.24), (.90, -.24, 5.62), (1.56, -.40, 4.98)), ((.55, -.62, 5.00), (.62, -.66, 5.32), (1.44, -.90, 4.70)), ((.24, -.86, 4.74), (.30, -.92, 5.00), (1.16, -1.16, 4.36))]


def collar(cloth, m):
    """the turned-down collar with its points; returns it and the line to stitch"""
    half = [[Vector(v) for v in row] for row in COLLAR]; ends = [[Vector((-v.x, v.y, v.z)) for v in half[1]]] + half + [[2 * a - b for a, b in zip(half[-1], half[-2])]]
    line = []
    for i in range(1, len(ends) - 2):          # Catmull-Rom
        for k in range(8):
            t = k / 8; a, b, c, d = ends[i - 1:i + 3]
            line.append([.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3) for j in range(3)])
    line.append(half[-1]); line = [[Vector((-v.x, v.y, v.z)) for v in row] for row in line[:0:-1]] + line
    grid = []
    for foot, fold, edge in line:
        out = Vector((edge.x - fold.x, edge.y - fold.y, 0)).normalized(); row = [foot.lerp(fold, k / 4) for k in range(4)]
        for k in range(11):
            t = k / 10; at = fold.lerp(edge, t) + (out * .10 + Vector((0, 0, .07))) * math.sin(math.pi * min(t * 1.15, 1)) ** .8
            row.append(cloth.lift(at, .050 + .04 * (1 - t)))
        grid.append(row)
    n = len(grid[0]); verts = [v for row in grid for v in row]
    faces = [(i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k) for i in range(len(grid) - 1) for k in range(n - 1)]
    data = bpy.data.meshes.new('collar'); data.from_pydata(verts, [], faces); data.shade_smooth(); data.materials.append(m)
    o = bpy.data.objects.new('collar', data); bpy.context.scene.collection.objects.link(o)
    mod = o.modifiers.new('m', 'SMOOTH'); mod.factor = .4; mod.iterations = 2
    mod = o.modifiers.new('s', 'SOLIDIFY'); mod.thickness = .072; mod.offset = 0
    mod = o.modifiers.new('b', 'BEVEL'); mod.width = .022; mod.segments = 2; mod.limit_method = 'ANGLE'
    mod = o.modifiers.new('u', 'SUBSURF'); mod.levels = mod.render_levels = 2
    top = Cloth(o); path = [row[-1].lerp(row[-2], .75) for row in grid]
    path = [grid[0][4].lerp(grid[1][4], .5).lerp(path[1], t / 6) for t in range(1, 6)] + path[1:-1] + [path[-2].lerp(grid[-1][4].lerp(grid[-2][4], .5), t / 6) for t in range(1, 6)]
    fine = []
    for a, b in zip(path, path[1:]):
        for i in range(24):
            p = a.lerp(b, i / 24); out = (Vector((p.x * .4, -1, .5)) if p.y < -.5 else Vector((p.x, p.y - .1, .6))).normalized(); at, nn, _, _ = top.tree.ray_cast(p + out * .8, -out)
            if at: fine.append((at, nn))
    return o, fine
