# Sculpting with distance fields: shapes are functions of the coordinate grids, joined softly and turned into a mesh by OpenVDB (part of Blender).
# 1 unit = 10 cm, z up, the figure faces -y.
import bpy, openvdb
import numpy as np


def ellipsoid(p, c, r):
    q = [(p[i] - c[i]) / r[i] for i in range(3)]
    k0 = np.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2); k1 = np.sqrt(sum((q[i] / r[i]) ** 2 for i in range(3))) + 1e-6
    return k0 * (k0 - 1) / k1


def capsule(p, a, b, ra, rb=None):
    """a rod from a to b whose radius goes from ra to rb"""
    a, b = np.array(a, 'f'), np.array(b, 'f'); d = b - a
    t = np.clip(sum((p[i] - a[i]) * d[i] for i in range(3)) / (d @ d), 0, 1)
    return np.sqrt(sum((p[i] - a[i] - t * d[i]) ** 2 for i in range(3))) - (ra + ((ra if rb is None else rb) - ra) * t)


def join(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * .25


def cut(a, b, k):
    """a without b"""
    return -join(-a, b, k)


def smooth(low, high, v):
    t = np.clip((v - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def mesh(name, shape, low, high, step, m, parent=None):
    """the surface of shape(p) = 0 inside the box low..high"""
    axes = [np.arange(low[i], high[i], step, dtype='f') for i in range(3)]
    field = np.broadcast_to(shape(np.meshgrid(*axes, indexing='ij', sparse=True)), [len(a) for a in axes]).astype('f')
    grid = openvdb.FloatGrid(background=1.0); grid.copyFromArray(np.ascontiguousarray(field))
    points, quads = grid.convertToQuads(0.0)
    data = bpy.data.meshes.new(name)
    data.vertices.add(len(points)); data.vertices.foreach_set('co', (points * step + np.array(low, 'f')).astype('f').ravel())
    data.loops.add(len(quads) * 4); data.loops.foreach_set('vertex_index', quads.astype('i').ravel())
    data.polygons.add(len(quads)); data.polygons.foreach_set('loop_start', np.arange(0, len(quads) * 4, 4, dtype='i'))
    data.update(calc_edges=True); data.validate()
    data.polygons.foreach_set('use_smooth', np.ones(len(quads), 'b')); data.materials.append(m)
    o = bpy.data.objects.new(name, data); bpy.context.scene.collection.objects.link(o)
    if parent: o.parent = parent
    return o
