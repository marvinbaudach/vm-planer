#!/usr/bin/env python3
"""Builds the hero's stills from the two master pictures and img/hero-items.json (the traced contour of every piece, in master pixels).

    python3 tools/hero-stills.py wall-empty-4992.png wall-full-4992.png

Needs numpy, scipy and Pillow. Writes to img/:
  hero-empty-*   the wall without goods. It is the stocked master except where goods or their shadows are, so sign, furniture and
                 surroundings are the same pixels in both stills and nothing but the goods changes.
  hero-full-phone-*  the phone crop of the stocked wall (the wide hero-full-* are not touched).
  hero-shadow.webp   the shadows of the goods alone: black, the darkening as alpha, continued under the goods. hero.js lays it down with them.
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, maximum_filter

IMG = Path(__file__).resolve().parent.parent / 'img'
SIGN = (2440, 790, 2880, 960)      # the brand sign: only the stocked master has it, and it always hangs there
PHONE_CROP = (1080, 0, 3930, 3328)   # page.css (.hero__zoom, phone) places this part of the picture
WIDE = (1280, 1920, 2560, 3840)
PHONE = (960, 1400)
SHADOW_WIDTH = 832
SHADOW_STEP = 4                    # shadows are soft: worked out at a quarter of the master
LUMA = np.array([.2126, .7152, .0722], 'f4')


def goods_mask(size):
    mask = Image.new('1', size)
    for item in json.loads((IMG / 'hero-items.json').read_text()):
        shape = Image.new('1', size)
        draw = ImageDraw.Draw(shape)
        for x, y, steps in re.findall(r'M(\d+) (\d+)l([^Mz]*)', item['edge']):
            pairs = np.array([int(v) for v in re.findall(r'-?\d+', steps)]).reshape(-1, 2)
            points = np.vstack([[int(x), int(y)], pairs]).cumsum(0)
            draw.polygon([tuple(p) for p in points.tolist()], fill=1)
        mask.paste(1, mask=shape)
    return np.asarray(mask)


def shrink(array, step):
    h, w = (n // step * step for n in array.shape[:2])
    return array[:h, :w].reshape(h // step, step, w // step, step, -1).mean((1, 3)).squeeze()


def save(image, name, widths):
    for width in widths:
        size = (width, round(image.height * width / image.width))
        image.resize(size, Image.Resampling.LANCZOS).save(IMG / f'{name}-{width}.avif', quality=62, speed=3, subsampling='4:2:0')


def main(empty_path, full_path):
    empty, full = (np.asarray(Image.open(p).convert('RGB')).astype('f4') for p in (empty_path, full_path))
    height, width = full.shape[:2]
    goods = goods_mask((width, height))

    # where the goods darken the wall: smoothed difference of the two pictures, coarse; the goods themselves are filled from around them
    light_empty, light_full = (shrink(a @ LUMA, SHADOW_STEP) for a in (empty, full))
    bare = shrink(maximum_filter(goods, 15).astype('f4'), SHADOW_STEP) < .01
    sign = [v // SHADOW_STEP for v in SIGN]
    bare[sign[1]:sign[3], sign[0]:sign[2]] = False
    bare[gaussian_filter(light_empty, 1.5) < 110] = False      # black rails and posts: no shadow can be read off them
    dark = np.clip(1 - light_full / np.maximum(light_empty, 1), 0, 1)
    shadow, weight = np.zeros_like(dark), np.zeros_like(dark)
    for sigma in (2, 5, 12, 30, 80):      # the finest blur that still sees bare wall wins
        w = gaussian_filter(bare.astype('f4'), sigma)
        value = gaussian_filter(dark * bare, sigma) / np.maximum(w, 1e-4)
        take = np.clip(w * 3, 0, 1) * (1 - weight)
        shadow, weight = shadow + value * take, weight + take
    near = gaussian_filter(maximum_filter(shrink(goods.astype('f4'), SHADOW_STEP), 9), 6)

    # the part that differs: goods and visible shadows, with a wide soft edge; the sign is never part of it
    changed = np.maximum(near * 2, np.clip((gaussian_filter(shadow, 4) - .012) / .02, 0, 1))
    changed = maximum_filter(changed, 25)
    changed[:, :int(.05 * changed.shape[1])] = changed[:, int(.95 * changed.shape[1]):] = 0
    changed[int(.8 * changed.shape[0]):] = changed[:int(.27 * changed.shape[0])] = 0
    changed = gaussian_filter(np.clip(changed, 0, 1), 10)
    changed[sign[1] - 10:sign[3] + 10, sign[0] - 10:sign[2] + 10] = 0
    changed = gaussian_filter(changed, 3)
    changed = np.asarray(Image.fromarray(changed).resize((width, height), Image.Resampling.BICUBIC))[..., None].clip(0, 1)
    changed = np.where(goods[..., None], 1, changed)
    empty = Image.fromarray((full + (empty - full) * changed).round().clip(0, 255).astype('u1'))
    full = Image.fromarray(full.astype('u1'))

    save(empty, 'hero-empty', WIDE)
    save(empty.crop(PHONE_CROP), 'hero-empty-phone', PHONE)
    save(full.crop(PHONE_CROP), 'hero-full-phone', PHONE)
    part = shrink(changed[..., 0], SHADOW_STEP)
    alpha = Image.fromarray((shadow * part * 255).round().clip(0, 255).astype('u1'))
    layer = Image.new('RGBA', alpha.size)
    layer.putalpha(alpha)
    layer.resize((SHADOW_WIDTH, round(SHADOW_WIDTH * height / width))).save(IMG / 'hero-shadow.webp', quality=60, alpha_quality=70, method=6)


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
