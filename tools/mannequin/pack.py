# Packs the rendered pictures of the mannequin into the four files mannequin.js draws.
# python3 pack.py <frames dir> <media dir>
# still.avif (whole, awake), heads.avif (the head in 15 x 5 directions, below them the 6 steps of falling asleep),
# necks.avif (neck and collar with the shadow of the head, 5 x 3 directions and 3 steps of falling asleep), turn.avif (the turn on the stand, 10 x 4)
# The measures it prints belong into mannequin.js.
import sys
import numpy as np
from PIL import Image
src, dst = sys.argv[1] + '/', sys.argv[2] + '/'
ACROSS, DOWN, SINKS, TURN = 15, 5, 6, 40
NECK = (200, 150)          # px: left edge and top of neck and collar
FADE = (330, 415)          # px: between these rows the moving head gives way to the still body, so its shadow fades out on the collar


def load(name): return np.asarray(Image.open(f'{src}{name}.png').convert('RGBA')).astype('f')


def bleed(a):
    """carries the colours a little way into the empty pixels: against black the compression would draw a dark line around the edges"""
    def blur(v, reach=5):
        for axis in (0, 1): v = sum(np.roll(v, k, axis) for k in range(-reach, reach + 1)) / (2 * reach + 1)
        return v
    alpha = a[..., 3]; near = blur(alpha)
    fill = np.stack([blur(a[..., k] * alpha) / np.maximum(near, 1e-3) for k in range(3)], -1); empty = (alpha < 12)[..., None]
    return np.concatenate([np.where(empty, np.where(near[..., None] > .02, fill, 0), a[..., :3]), alpha[..., None]], -1)


def save(a, name, quality):
    a = bleed(a); Image.fromarray(np.clip(a + .5, 0, 255).astype('uint8')).save(f'{dst}{name}.avif', quality=quality, speed=2, subsampling='4:2:0')


def box(a, limit=2):
    seen = a[..., 3] > limit; rows, columns = np.flatnonzero(seen.any(1)), np.flatnonzero(seen.any(0))
    return columns[0] - 1, rows[0] - 1, columns[-1] + 2, rows[-1] + 2


save(load('rest'), 'still', 80)

def lighten(a):
    """the part of the neck inside the head is black; it takes the colour from below, or a dark line shows along the chin"""
    a = a.copy(); black = (a[..., 3] > 8) & (a[..., :3].max(-1) < 24); black[FADE[0]:] = False
    for _ in range(3): black |= np.roll(black, 1, 0) | np.roll(black, 1, 1) | np.roll(black, -1, 1)
    for y in range(FADE[0], -1, -1): a[y, black[y], :3] = a[y + 1, black[y], :3]
    return a


# every head starts in the corner of its cell; BOXES says where it belongs
heads = [load(f'h{q}{c:02d}') for q in range(DOWN) for c in range(ACROSS)] + [load(f's{i}') for i in range(1, SINKS + 1)]
boxes = [box(f) for f in heads]; w, h = (max(b[i + 2] - b[i] for b in boxes) + 2 for i in (0, 1))
sheet = np.zeros((h * (DOWN + 1), w * ACROSS, 4), 'f')
for i, (f, (x0, y0, x1, y1)) in enumerate(zip(heads, boxes)):
    y, x = i // ACROSS * h, i % ACROSS * w; sheet[y:y + y1 - y0, x:x + x1 - x0] = f[y0:y1, x0:x1]
save(sheet, 'heads', 60)
print('CELL =', [int(w), int(h)], '\nBOXES =', ' '.join(','.join(str(int(v)) for v in (x0, y0, x1 - x0, y1 - y0)) for x0, y0, x1, y1 in boxes))

necks = [lighten(load(name)) for name in [f'n{q}{c}' for q in range(3) for c in range(5)] + ['m1', 'm2', 'm3']]
left, top = NECK[:2]; right = 640 - left
fade = np.clip((FADE[1] - np.arange(top, FADE[1]) - .5) / (FADE[1] - FADE[0]), 0, 1)[:, None]
w, h = right - left, FADE[1] - top
sheet = np.zeros((h * 4, w * 5, 4), 'f')
for i, f in enumerate(necks):
    assert not f[:top, :, 3].any(), 'the neck reaches higher than NECK'
    cell = f[top:FADE[1], left:right].copy(); cell[..., 3] *= fade; sheet[i // 5 * h:i // 5 * h + h, i % 5 * w:i % 5 * w + w] = cell
save(sheet, 'necks', 64)

turn = [load(f't{i:02d}') for i in range(TURN)]
H, W = turn[0].shape[:2]
sheet = np.zeros((H * 4, W * 10, 4), 'f')
for i, f in enumerate(turn): sheet[i // 10 * H:i // 10 * H + H, i % 10 * W:i % 10 * W + W] = f
save(sheet, 'turn', 48)
print('NECK =', [left, top, right - left, FADE[1] - top], 'FADE =', FADE, 'TURN =', [W, H])
