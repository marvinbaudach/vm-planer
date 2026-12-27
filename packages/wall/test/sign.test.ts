import { describe, expect, it } from "vitest";
import {
  DEFAULT_SIGN_SIZE,
  MAX_SIGN_SIZE,
  MIN_SIGN_SIZE,
  SIGN_REACH,
  SignSchema,
  VersionSignSchema,
  defaultSign,
  moveSign,
  signBounds,
  signBox,
  type Region,
  type Sign,
} from "../src/index.ts";

/** The sample's frame. */
const region: Region = { x: 0.07, y: 0.2206, width: 0.804, height: 0.625 };
const sign: Sign = { x: 0.5, y: 0.5, size: 0.05, shown: true };
/** A 3:2 photo and a 16:5 one, the two ratios the tests read. */
const PHOTO = 1.5;
const WIDE_PHOTO = 3.2;

/** Whether the box lies inside the bounds, to within float noise. */
function expectInside(
  box: { left: number; top: number; width: number; height: number },
  bounds: { left: number; top: number; width: number; height: number },
): void {
  expect(box.left).toBeGreaterThanOrEqual(bounds.left - 1e-12);
  expect(box.top).toBeGreaterThanOrEqual(bounds.top - 1e-12);
  expect(box.left + box.width).toBeLessThanOrEqual(
    bounds.left + bounds.width + 1e-12,
  );
  expect(box.top + box.height).toBeLessThanOrEqual(
    bounds.top + bounds.height + 1e-12,
  );
}

describe("signBounds", () => {
  it("grows the frame by the reach on its left, right and top, not below", () => {
    const bounds = signBounds(region);
    expect(bounds.left).toBeCloseTo(region.x - SIGN_REACH, 12);
    expect(bounds.top).toBeCloseTo(region.y - SIGN_REACH, 12);
    expect(bounds.width).toBeCloseTo(region.width + 2 * SIGN_REACH, 12);
    expect(bounds.top + bounds.height).toBeCloseTo(
      region.y + region.height,
      12,
    );
  });

  it("is cut to the photo", () => {
    const bounds = signBounds({ x: 0.02, y: 0.03, width: 0.97, height: 0.5 });
    expect(bounds.left).toBe(0);
    expect(bounds.top).toBe(0);
    expect(bounds.left + bounds.width).toBe(1);
    expect(bounds.height).toBeCloseTo(0.53, 12);
  });

  it("reads the bounding box of a frame with a free shape", () => {
    const shape = [
      [0.3, 0.3],
      [0.5, 0.3],
      [0.4, 0.5],
    ] as [number, number][];
    expect(signBounds({ ...region, shape })).toEqual(signBounds(region));
  });
});

describe("signBox", () => {
  it("sizes a centred sign by the square of equal area, for two aspects and two photo ratios", () => {
    const wide = signBox(sign, region, 4, PHOTO);
    expect(wide.width).toBeCloseTo(0.1, 12);
    expect(wide.height).toBeCloseTo((0.1 * PHOTO) / 4, 12);
    expect(wide.left).toBeCloseTo(0.45, 12);
    expect(wide.top).toBeCloseTo(0.5 - wide.height / 2, 12);

    const square = signBox(sign, region, 1, WIDE_PHOTO);
    expect(square.width).toBeCloseTo(0.05, 12);
    expect(square.height).toBeCloseTo(0.05 * WIDE_PHOTO, 12);
    expect(square.left).toBeCloseTo(0.475, 12);
    expect(square.top).toBeCloseTo(0.5 - square.height / 2, 12);
  });

  it("keeps the pixel area of two aspects equal at one size", () => {
    const area = (aspect: number): number => {
      const box = signBox(sign, region, aspect, PHOTO);
      // In units of the photo's width: the width, and the height (a fraction of the photo's height over its ratio).
      return (box.width * box.height) / PHOTO;
    };
    expect(area(2)).toBeCloseTo(0.05 * 0.05, 12);
    expect(area(5.532)).toBeCloseTo(0.05 * 0.05, 12);
    expect(area(2.755)).toBeCloseTo(area(5.675), 12);
  });

  it("draws the box with the wordmark's proportions in pixels", () => {
    const box = signBox(sign, region, 4.238, PHOTO);
    expect((box.width * PHOTO) / box.height).toBeCloseTo(4.238, 9);
  });

  it("pulls a centre left of the bounds in", () => {
    const bounds = signBounds(region);
    const box = signBox({ x: 0, y: 0.4, size: 0.05 }, region, 4, PHOTO);
    expect(box.left).toBeCloseTo(bounds.left, 12);
  });

  it("pulls a centre right of the bounds in", () => {
    const bounds = signBounds(region);
    const box = signBox({ x: 1, y: 0.4, size: 0.05 }, region, 4, PHOTO);
    expect(box.left + box.width).toBeCloseTo(bounds.left + bounds.width, 12);
  });

  it("pulls a centre above the bounds in", () => {
    const bounds = signBounds(region);
    const box = signBox({ x: 0.5, y: 0, size: 0.05 }, region, 4, PHOTO);
    expect(box.top).toBeCloseTo(bounds.top, 12);
  });

  it("never reaches below the frame", () => {
    const box = signBox({ x: 0.5, y: 1, size: 0.05 }, region, 4, PHOTO);
    expect(box.top + box.height).toBeCloseTo(region.y + region.height, 12);
    const tall = signBox(
      { x: 0.5, y: 0.99, size: 0.12 },
      region,
      1,
      WIDE_PHOTO,
    );
    expect(tall.top + tall.height).toBeLessThanOrEqual(
      region.y + region.height + 1e-12,
    );
  });

  it("leaves a sign that lies inside the bounds where it is", () => {
    const box = signBox(
      { x: 0.532, y: 0.272, size: 0.052 },
      region,
      5.532,
      PHOTO,
    );
    expect(box.left + box.width / 2).toBeCloseTo(0.532, 12);
    expect(box.top + box.height / 2).toBeCloseTo(0.272, 12);
  });

  it("scales a box larger than the bounds down by one factor, keeping its proportions", () => {
    const small: Region = { x: 0.4, y: 0.4, width: 0.1, height: 0.1 };
    const bounds = signBounds(small);
    const box = signBox({ x: 0.5, y: 0.5, size: MAX_SIGN_SIZE }, small, 10, 1);
    // Wanted 0.12 * sqrt(10) = 0.379 wide: wider than the bounds (0.22), so it fills their width.
    expect(box.width).toBeCloseTo(bounds.width, 12);
    expect(box.height).toBeCloseTo(box.width / 10, 12);
    expectInside(box, bounds);
  });

  it("scales a tall box down to the bounds' height", () => {
    const flat: Region = { x: 0.3, y: 0.5, width: 0.4, height: 0.02 };
    const bounds = signBounds(flat);
    const box = signBox({ x: 0.5, y: 0.5, size: 0.1 }, flat, 1, 1);
    expect(box.height).toBeCloseTo(bounds.height, 12);
    expect(box.width).toBeCloseTo(box.height, 12);
    expectInside(box, bounds);
  });
});

describe("moveSign", () => {
  const aspect = 4;

  it("moves the centre where asked when the box fits there", () => {
    const moved = moveSign(sign, { x: 0.45, y: 0.4 }, region, aspect, PHOTO);
    expect(moved.x).toBeCloseTo(0.45, 12);
    expect(moved.y).toBeCloseTo(0.4, 12);
    expect(moved.size).toBe(sign.size);
    expect(moved.shown).toBe(true);
  });

  it("answers the centre of the clamped box", () => {
    const moved = moveSign(sign, { x: -3, y: 9 }, region, aspect, PHOTO);
    const box = signBox(moved, region, aspect, PHOTO);
    expect(moved.x).toBeCloseTo(box.left + box.width / 2, 12);
    expect(moved.y).toBeCloseTo(box.top + box.height / 2, 12);
    const bounds = signBounds(region);
    expect(box.left).toBeCloseTo(bounds.left, 12);
    expect(box.top + box.height).toBeCloseTo(bounds.top + bounds.height, 12);
  });

  it("is stable: moving to the answered centre again changes nothing", () => {
    const once = moveSign(sign, { x: 5, y: -5 }, region, aspect, PHOTO);
    const twice = moveSign(
      once,
      { x: once.x, y: once.y },
      region,
      aspect,
      PHOTO,
    );
    expect(twice.x).toBeCloseTo(once.x, 12);
    expect(twice.y).toBeCloseTo(once.y, 12);
  });

  it("keeps the sign's own size when the target carries another one", () => {
    const moved = moveSign(
      sign,
      { x: 0.45, y: 0.4, size: 0.12, shown: false } as Sign,
      region,
      aspect,
      PHOTO,
    );
    expect(moved.size).toBe(sign.size);
    expect(moved.shown).toBe(true);
  });

  it("keeps a hidden sign hidden and does not change the input", () => {
    const hidden = Object.freeze({ ...sign, shown: false });
    const moved = moveSign(hidden, { x: 0.3, y: 0.3 }, region, aspect, PHOTO);
    expect(moved.shown).toBe(false);
    expect(hidden.x).toBe(0.5);
  });
});

describe("defaultSign", () => {
  it("is centred on the frame, a tenth of its height below its top edge, shown", () => {
    const first = defaultSign(region);
    expect(first.x).toBeCloseTo(region.x + region.width / 2, 12);
    expect(first.y).toBeCloseTo(region.y + region.height / 10, 12);
    expect(first.size).toBe(DEFAULT_SIGN_SIZE);
    expect(first.shown).toBe(true);
    expect(SignSchema.safeParse(first).success).toBe(true);
  });
});

describe("the schemas", () => {
  it("accept the limits of the size", () => {
    for (const size of [MIN_SIGN_SIZE, MAX_SIGN_SIZE]) {
      expect(SignSchema.safeParse({ ...sign, size }).success).toBe(true);
      expect(
        VersionSignSchema.safeParse({
          collectionId: "akris",
          x: 0.5,
          y: 0.5,
          size,
        }).success,
      ).toBe(true);
    }
  });

  it("refuse a size out of range", () => {
    for (const size of [0.0199, 0.1201, 0, -0.05, 1]) {
      expect(SignSchema.safeParse({ ...sign, size }).success).toBe(false);
      expect(
        VersionSignSchema.safeParse({
          collectionId: "maxmara",
          x: 0.5,
          y: 0.5,
          size,
        }).success,
      ).toBe(false);
    }
  });

  it("refuse a centre outside the photo and an unknown brand", () => {
    expect(SignSchema.safeParse({ ...sign, x: 1.1 }).success).toBe(false);
    expect(SignSchema.safeParse({ ...sign, y: -0.1 }).success).toBe(false);
    expect(SignSchema.safeParse({ ...sign, shown: "yes" }).success).toBe(false);
    expect(
      VersionSignSchema.safeParse({
        collectionId: "nope",
        x: 0.5,
        y: 0.5,
        size: 0.05,
      }).success,
    ).toBe(false);
  });
});
