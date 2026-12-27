# The head and the neck of the mannequin. The head's own origin is the joint in the neck it turns around.
import math
from mathutils import Euler
from sculpt import *
PIVOT = (0, -.05, 6.42)


def head(p):
    """An egg with a chin and, very faint, the planes of a face and an ear: without them nobody sees where it looks."""
    x, y, z = p; q = (np.abs(x), y, z)
    egg = join(ellipsoid(p, (0, .16, 1.34), (.83, 1.05, 1.06)), ellipsoid(p, (0, -.24, .58), (.58, .74, .80)), .80)
    d = join(egg, ellipsoid(p, (0, -.80, -.02), (.26, .22, .20)), .45)                              # chin
    d = join(d, capsule(p, (0, -.86, 1.20), (0, -1.12, .66), .04, .12), .34)                       # nose
    d = join(d, ellipsoid(q, (.30, -.76, 1.30), (.34, .14, .08)), .35)                             # brow
    d = cut(d, ellipsoid(q, (.36, -1.16, 1.00), (.27, .30, .20)), .45)                             # hollow of the eye
    d = join(d, ellipsoid(q, (.42, -.56, .66), (.20, .22, .20)), .40)                              # cheekbone
    return join(egg * .56 + d * .44, ellipsoid(q, (.79, .20, .86), (.06, .16, .28)), .16)          # ear


def neck(p):
    return join(capsule(p, (0, .22, 5.2), (0, .08, 7.1), .54, .47), ellipsoid(p, (0, .3, 5.0), (1.5, .85, .55)), .7)


def turn(yaw, pitch, sag=0):
    """yaw, pitch -1..1 (to the right, up), sag 0..1 asleep; a head that turns also leans a little"""
    return Euler((-pitch * .30 + sag * .62, yaw * .10 + sag * .18, yaw * .95), 'YXZ')
