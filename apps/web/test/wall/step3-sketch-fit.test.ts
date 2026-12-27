import { describe, expect, it } from "vitest";
import {
  fitRects,
  sideOutline,
  type Rect,
} from "../../src/wall/step3/sketch-layout.ts";

describe("fitRects", () => {
  const box = { x: 10, y: 20, width: 100, height: 100 };

  it("letterboxes a tall photo in the middle of a square for contain", () => {
    const { from, to } = fitRects({ width: 50, height: 100 }, box, {
      fit: "contain",
      x: 0.5,
      y: 0.5,
    });
    expect(from).toEqual({ x: 0, y: 0, width: 50, height: 100 });
    expect(to).toEqual({ x: 35, y: 20, width: 50, height: 100 });
  });

  it("reads the size of an image whose width and height are getters, as an ImageBitmap's are", () => {
    class Bitmap {
      get width(): number {
        return 50;
      }
      get height(): number {
        return 100;
      }
    }
    const { from } = fitRects(new Bitmap(), box, {
      fit: "contain",
      x: 0.5,
      y: 0.5,
    });
    expect(from).toEqual({ x: 0, y: 0, width: 50, height: 100 });
  });

  it("cuts a wide photo to the square for cover, at the position's fraction", () => {
    const { from, to } = fitRects({ width: 200, height: 100 }, box, {
      fit: "cover",
      x: 0.5,
      y: 0.3,
    });
    expect(to).toEqual(box);
    expect(from).toEqual({ x: 50, y: 0, width: 100, height: 100 });
  });

  it("cuts a tall photo at the vertical position for cover", () => {
    const { from } = fitRects({ width: 100, height: 200 }, box, {
      fit: "cover",
      x: 0.5,
      y: 0.35,
    });
    expect(from.x).toBe(0);
    expect(from.y).toBeCloseTo(35);
    expect(from.height).toBe(100);
  });
});

describe("fitRects with a crop and a stretch", () => {
  const box = { x: 10, y: 20, width: 100, height: 100 };

  it("uses only the cropped part of the photo", () => {
    const crop = { left: 0.25, top: 0.5, width: 0.5, height: 0.25 };
    const { from, to } = fitRects(
      { width: 200, height: 400 },
      box,
      { fit: "cover", x: 0.5, y: 0.5 },
      crop,
    );
    // The crop is 100 by 100 px at (50, 200): it fills the square as it is.
    expect(from).toEqual({ x: 50, y: 200, width: 100, height: 100 });
    expect(to).toEqual(box);
  });

  it("fits a cropped part for contain, inside the crop", () => {
    const crop = { left: 0, top: 0, width: 0.5, height: 1 };
    const { from, to } = fitRects(
      { width: 200, height: 100 },
      box,
      { fit: "contain", x: 0.5, y: 0.5 },
      crop,
    );
    expect(from).toEqual({ x: 0, y: 0, width: 100, height: 100 });
    expect(to).toEqual(box);
  });

  it("stretches the whole photo, or the crop, to the box", () => {
    const stretch = { fit: "stretch" } as const;
    const size = { width: 50, height: 100 };
    expect(fitRects(size, box, stretch)).toEqual({
      from: { x: 0, y: 0, width: 50, height: 100 },
      to: box,
    });
    const crop = { left: 0.5, top: 0, width: 0.5, height: 0.5 };
    expect(fitRects(size, box, stretch, crop).from).toEqual({
      x: 25,
      y: 0,
      width: 25,
      height: 50,
    });
  });
});

describe("fitRects as a strip", () => {
  const image = { width: 400, height: 800 };
  const frame: Rect = { x: 10, y: 20, width: 100, height: 300 };
  const box: Rect = { x: 50, y: 20, width: 20, height: 300 };

  it("draws the photo's height as the contain fit of the frame does, from the same top", () => {
    const contained = fitRects(image, frame, { fit: "contain", x: 0.5, y: 0 });
    const { to } = fitRects(image, box, { fit: "strip", frame, x: 0.5 });
    expect(to.y).toBeCloseTo(contained.to.y, 9);
    expect(to.height).toBeCloseTo(contained.to.height, 9);
    expect(to.x).toBe(box.x);
  });

  it("cuts a source strip as wide as the box at that scale, from the chosen place", () => {
    const contained = fitRects(image, frame, { fit: "contain", x: 0.5, y: 0 });
    const scale = contained.to.height / image.height;
    const middle = fitRects(image, box, { fit: "strip", frame, x: 0.5 });
    expect(middle.from.width).toBeCloseTo(box.width / scale, 9);
    expect(middle.from.x + middle.from.width / 2).toBeCloseTo(
      image.width / 2,
      9,
    );
    expect(middle.from.height).toBe(image.height);
    const left = fitRects(image, box, { fit: "strip", frame, x: 0 });
    expect(left.from.x).toBe(0);
  });

  it("takes the strip from inside a crop", () => {
    const crop = { left: 0, top: 0, width: 1, height: 0.5 };
    const { from, to } = fitRects(
      image,
      box,
      { fit: "strip", frame, x: 0.5 },
      crop,
    );
    expect(from.y).toBe(0);
    expect(from.height).toBe(400);
    expect(to.height).toBeLessThanOrEqual(frame.height + 1e-9);
  });
});

describe("sideOutline", () => {
  const box: Rect = { x: 10, y: 20, width: 12, height: 100 };

  it("is narrower at the top than lower down, and lies inside the box", () => {
    const points = sideOutline(box);
    const top = points.filter(({ y }) => y === box.y);
    expect(
      Math.max(...top.map(({ x }) => x)) - Math.min(...top.map(({ x }) => x)),
    ).toBeLessThan(box.width);
    for (const { x, y } of points) {
      expect(x).toBeGreaterThanOrEqual(box.x);
      expect(x).toBeLessThanOrEqual(box.x + box.width);
      expect(y).toBeGreaterThanOrEqual(box.y);
      expect(y).toBeLessThanOrEqual(box.y + box.height);
    }
    expect(points.some(({ y }) => y === box.y + box.height)).toBe(true);
  });
});
