import { describe, expect, it } from "vitest";
import { blendRender } from "../src/wall/render-blend.ts";
import { plainPng, rgba, type Rgb } from "./support/images.ts";
import { pixelOf } from "./support/wall-render.ts";

const PHOTO: Rgb = [20, 40, 60];
const RENDER: Rgb = [220, 200, 180];
const PHOTO_SIZE = { width: 1000, height: 800 };
// 400x300 crop: the feather is 4 % of 300 = 12 px, within the 6..48 bounds.
const FEATHER = 12;

async function blend(
  cropRect: { left: number; top: number; width: number; height: number },
  regionRect: { left: number; top: number; width: number; height: number },
  shape?: readonly (readonly [number, number])[],
) {
  const out = await blendRender(
    await plainPng(PHOTO_SIZE.width, PHOTO_SIZE.height, PHOTO),
    await plainPng(cropRect.width, cropRect.height, RENDER),
    cropRect,
    regionRect,
    PHOTO_SIZE,
    shape,
  );
  return rgba(out);
}

describe("blendRender", () => {
  const cropRect = { left: 300, top: 250, width: 400, height: 300 };
  const regionRect = { left: 360, top: 295, width: 280, height: 210 };

  it("keeps the photo at the crop's outer edge and outside it", async () => {
    const out = await blend(cropRect, regionRect);
    expect(pixelOf(out, 300, 400)).toEqual([...PHOTO, 255]);
    expect(pixelOf(out, 500, 250)).toEqual([...PHOTO, 255]);
    expect(pixelOf(out, 699, 400)).toEqual([...PHOTO, 255]);
    expect(pixelOf(out, 500, 549)).toEqual([...PHOTO, 255]);
    expect(pixelOf(out, 299, 400)).toEqual([...PHOTO, 255]);
    expect(pixelOf(out, 0, 0)).toEqual([...PHOTO, 255]);
  });

  it("shows the render in the centre and in the whole frame", async () => {
    const out = await blend(cropRect, regionRect);
    expect(pixelOf(out, 500, 400)).toEqual([...RENDER, 255]);
    for (const [x, y] of [
      [360, 295],
      [639, 295],
      [360, 504],
      [639, 504],
    ] as const) {
      expect(pixelOf(out, x, y)).toEqual([...RENDER, 255]);
    }
  });

  it("fades between the two inside the margin", async () => {
    const out = await blend(cropRect, regionRect);
    const [r0] = pixelOf(out, 300 + FEATHER / 2, 400);
    expect(r0).toBeGreaterThan(PHOTO[0] + 20);
    expect(r0).toBeLessThan(RENDER[0] - 20);
    const row = Array.from(
      { length: FEATHER + 1 },
      (_, d) => pixelOf(out, 300 + d, 400)[0] ?? 0,
    );
    expect(row.slice().sort((a, b) => a - b)).toEqual(row);
    expect(row[FEATHER]).toBe(RENDER[0]);
  });

  it("shrinks the feather to a thin margin instead of fading the frame", async () => {
    // 4 px of margin on the left.
    const out = await blend(cropRect, { ...regionRect, left: 304, width: 336 });
    expect(pixelOf(out, 300, 400)).toEqual([...PHOTO, 255]);
    expect(pixelOf(out, 304, 400)).toEqual([...RENDER, 255]);
    expect(pixelOf(out, 302, 400)[0]).toBeGreaterThan(PHOTO[0]);
    expect(pixelOf(out, 302, 400)[0]).toBeLessThan(RENDER[0]);
  });

  it("does not feather a side that lies on the photo's border", async () => {
    const atTop = { left: 300, top: 0, width: 400, height: 300 };
    const out = await blend(atTop, { ...regionRect, top: 40, height: 200 });
    expect(pixelOf(out, 500, 0)).toEqual([...RENDER, 255]);
    expect(pixelOf(out, 300, 150)).toEqual([...PHOTO, 255]);
    expect(pixelOf(out, 500, 299)).toEqual([...PHOTO, 255]);
    const atRight = { left: 600, top: 250, width: 400, height: 300 };
    const right = await blend(atRight, {
      left: 640,
      top: 295,
      width: 360,
      height: 210,
    });
    expect(pixelOf(right, 999, 400)).toEqual([...RENDER, 255]);
    expect(pixelOf(right, 600, 400)).toEqual([...PHOTO, 255]);
  });
});

describe("blendRender with a shape", () => {
  const cropRect = { left: 300, top: 250, width: 400, height: 300 };
  const regionRect = { left: 360, top: 295, width: 280, height: 210 };
  // An L: the lower left quarter of the frame is cut out (x 360..500, y 400..505 in the photo).
  const L_SHAPE = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0.5, 1],
    [0.5, 0.5],
    [0, 0.5],
  ] as const;

  it("shows the render inside the shape", async () => {
    const out = await blend(cropRect, regionRect, L_SHAPE);
    for (const [x, y] of [
      [500, 350],
      [400, 320],
      [600, 480],
      [520, 495],
    ] as const) {
      expect(pixelOf(out, x, y)).toEqual([...RENDER, 255]);
    }
  });

  it("shows the photo in the cut-out, further than the feather from the shape", async () => {
    const out = await blend(cropRect, regionRect, L_SHAPE);
    for (const [x, y] of [
      [400, 470],
      [380, 440],
      // the margin below and left of the cut-out
      [400, 520],
      [330, 470],
      [330, 540],
    ] as const) {
      expect(pixelOf(out, x, y), `${String(x)},${String(y)}`).toEqual([
        ...PHOTO,
        255,
      ]);
    }
  });

  it("fades over the feather width outside the shape's edge", async () => {
    const out = await blend(cropRect, regionRect, L_SHAPE);
    // Left of the cut-out's vertical edge (x = 500), in the cut-out's rows.
    const column = Array.from(
      { length: FEATHER + 1 },
      (_, d) => pixelOf(out, 499 - d, 450)[0] ?? 0,
    );
    expect(column[0]).toBeGreaterThan(RENDER[0] - 25);
    expect(column.slice().sort((a, b) => b - a)).toEqual(column);
    expect(column[FEATHER]).toBe(PHOTO[0]);
  });

  it("blends the margin beside a side the shape lies on as without a shape", async () => {
    const plain = await blend(cropRect, regionRect);
    const shaped = await blend(cropRect, regionRect, L_SHAPE);
    const same = (x: number, y: number): void => {
      expect(pixelOf(shaped, x, y), `${String(x)},${String(y)}`).toEqual(
        pixelOf(plain, x, y),
      );
    };
    // Right of the frame, beside the shape's whole right side, corners included.
    for (let y = 250; y < 550; y += 7) {
      for (let x = 640; x < 700; x += 5) same(x, y);
    }
    // Above the frame, beside the shape's whole top side.
    for (let x = 360; x < 640; x += 9) {
      for (let y = 250; y < 295; y += 5) same(x, y);
    }
  });
});
