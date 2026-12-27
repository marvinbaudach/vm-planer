import { describe, expect, it } from "vitest";
import { knockOutBackdrop } from "../../src/wall/step3/sketch-cutout.ts";
import {
  backdropMask,
  SOLID_BELOW,
  solidWindow,
  type Mask,
} from "../../src/wall/step3/sketch-window.ts";

const PLANNED = { left: 0.3, top: 0.35, width: 0.4, height: 0.3 };

/** A 100 by 100 mask whose backdrop is the pixels `gap` says. */
const maskOf = (gap: (x: number, y: number) => boolean): Mask => {
  const data = new Uint8Array(100 * 100);
  for (let y = 0; y < 100; y++) {
    for (let x = 0; x < 100; x++) {
      data[y * 100 + x] = gap(x, y) ? 1 : 0;
    }
  }
  return { data, width: 100, height: 100 };
};

/** The share of a window's pixels that are backdrop. */
const shareOf = (
  mask: Mask,
  box: { left: number; top: number; width: number; height: number },
): number => {
  const x0 = Math.round(box.left * mask.width);
  const y0 = Math.round(box.top * mask.height);
  const x1 = Math.round((box.left + box.width) * mask.width);
  const y1 = Math.round((box.top + box.height) * mask.height);
  let count = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      count += mask.data[y * mask.width + x] ?? 0;
    }
  }
  return count / ((x1 - x0) * (y1 - y0));
};

describe("solidWindow", () => {
  it("keeps the planned window where the garment is solid", () => {
    expect(
      solidWindow(
        maskOf(() => false),
        PLANNED,
      ),
    ).toEqual(PLANNED);
  });

  it("keeps the planned window for a speck of backdrop", () => {
    const speck = maskOf((x, y) => x === 50 && y === 50);
    expect(solidWindow(speck, PLANNED)).toEqual(PLANNED);
  });

  it("moves onto one leg when a vertical gap runs through the middle", () => {
    const legs = maskOf((x) => x >= 46 && x < 54);
    const window = solidWindow(legs, PLANNED);
    expect(window).not.toBeNull();
    const { left, width, top, height } = window ?? PLANNED;
    expect([width, height]).toEqual([PLANNED.width, PLANNED.height]);
    // The whole window lies on the left leg or on the right one.
    expect(left + width <= 0.46 || left >= 0.54).toBe(true);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(left + width).toBeLessThanOrEqual(1);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top + height).toBeLessThanOrEqual(1);
  });

  it("moves up or down where the gap only runs through part of the height", () => {
    const crotch = maskOf((x, y) => x >= 20 && x < 80 && y >= 30);
    const window = solidWindow(crotch, PLANNED);
    expect(window).not.toBeNull();
    expect(window?.top).toBe(0);
  });

  it("shrinks the window when no full-size one is solid", () => {
    // Solid bands 35 wide, between 15-wide gaps: the planned window is 40 wide.
    const bands = maskOf((x) => x % 50 >= 35);
    const window = solidWindow(bands, PLANNED);
    expect(window).not.toBeNull();
    expect(window?.width).toBeLessThan(PLANNED.width);
    expect(window?.width).toBeGreaterThan(0);
    expect(shareOf(bands, window ?? PLANNED)).toBeLessThanOrEqual(SOLID_BELOW);
  });

  it("does not keep a window with a sliver of backdrop at its edge", () => {
    // Six pixels, half a percent of the planned window: squeezed into a flat parcel, a wedge.
    const sliver = maskOf((x, y) => x === 69 && y >= 40 && y < 46);
    const window = solidWindow(sliver, PLANNED);
    expect(window).not.toBeNull();
    expect(window).not.toEqual(PLANNED);
    expect(shareOf(sliver, window ?? PLANNED)).toBeLessThanOrEqual(SOLID_BELOW);
  });

  it("gives up when every window is mostly backdrop", () => {
    expect(
      solidWindow(
        maskOf(() => true),
        PLANNED,
      ),
    ).toBeNull();
    const stripes = maskOf((x) => x % 4 < 2);
    expect(solidWindow(stripes, PLANNED)).toBeNull();
  });
});

describe("backdropMask", () => {
  it("marks the knocked-out pixels of the garment's bounds, not the half-cleared ones", () => {
    // A 4 by 2 photo; the garment's bounds are its right three columns.
    const alphas = [0, 0, 255, 255, 0, 0, 40, 10];
    const knocked = new Uint8ClampedArray(alphas.length * 4);
    alphas.forEach((alpha, pixel) => {
      knocked[pixel * 4 + 3] = alpha;
    });
    const mask = backdropMask(
      knocked,
      4,
      { x: 1, y: 0, width: 3, height: 2 },
      PLANNED,
    );
    expect(mask).toEqual({
      data: Uint8Array.from([1, 0, 0, 1, 0, 1]),
      width: 3,
      height: 2,
    });
  });
});

describe("the cut-out of a photo, through to the window", () => {
  const SIZE = 200;
  const GARMENT = { from: 20, to: 180 };
  const inside = (x: number, y: number): boolean =>
    x >= GARMENT.from && x < GARMENT.to && y >= GARMENT.from && y < GARMENT.to;

  /** Grey backdrop all round, a beige garment, and `grey` where the photo shows backdrop inside it. */
  const photoWith = (
    grey: (x: number, y: number) => boolean,
  ): Uint8ClampedArray => {
    const rgba = new Uint8ClampedArray(SIZE * SIZE * 4);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const backdrop = !inside(x, y) || grey(x, y);
        rgba.set(
          backdrop ? [120, 120, 120, 255] : [225, 205, 170, 255],
          (y * SIZE + x) * 4,
        );
      }
    }
    return rgba;
  };

  const windowOf = (rgba: Uint8ClampedArray) => {
    const knocked = knockOutBackdrop(rgba, SIZE, SIZE);
    const bounds = { x: 20, y: 20, width: 160, height: 160 };
    return solidWindow(backdropMask(knocked, SIZE, bounds, PLANNED), PLANNED);
  };

  it("moves off a gap the garment closes off, which the knock-out cannot reach", () => {
    // A 24 px square of backdrop in the middle, with fabric all round it.
    const hole = (x: number, y: number): boolean =>
      x >= 88 && x < 112 && y >= 88 && y < 112;
    const window = windowOf(photoWith(hole));
    expect(window).not.toBeNull();
    const { left, top, width, height } = window ?? PLANNED;
    // The hole is at 0.425 to 0.575 of the bounds both ways.
    const apart =
      left + width <= 0.425 ||
      left >= 0.575 ||
      top + height <= 0.425 ||
      top >= 0.575;
    expect(apart).toBe(true);
  });

  it("moves off a small gap, too small for a share of the bounds but too big for the window", () => {
    // 16 px, 0.06% of the bounds but 0.5% of the planned window: a visible wedge in a parcel.
    const patch = (x: number, y: number): boolean =>
      x >= 98 && x < 102 && y >= 98 && y < 102;
    const window = windowOf(photoWith(patch));
    expect(window).not.toBeNull();
    const { left, top, width, height } = window ?? PLANNED;
    // The patch is at 0.4875 to 0.5125 of the bounds both ways.
    const apart =
      left + width <= 0.4875 ||
      left >= 0.5125 ||
      top + height <= 0.4875 ||
      top >= 0.5125;
    expect(apart).toBe(true);
  });

  it("keeps the planned window for a grey speck of fabric too small to matter", () => {
    // Two pixels, 0.07% of the planned window: under what a window may hold.
    const speck = (x: number, y: number): boolean =>
      x >= 99 && x < 101 && y === 99;
    expect(windowOf(photoWith(speck))).toEqual(PLANNED);
  });
});
