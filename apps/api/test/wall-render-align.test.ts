import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { alignRender } from "../src/wall/render-align.ts";
import { plainPng, rgba } from "./support/images.ts";

const WIDTH = 600;
const HEIGHT = 480;
const CROP_RECT = { left: 100, top: 50, width: WIDTH, height: HEIGHT };
/** The frame, with a margin to the crop on every side. */
const FRAME = { left: 180, top: 110, width: 440, height: 360 };

/** A "room": grey rectangles of fixed pseudo-random size and place on a light wall. */
function room(): Promise<Buffer> {
  const data = Buffer.alloc(WIDTH * HEIGHT * 3, 230);
  let seed = 7;
  const next = (below: number): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % below;
  };
  for (let n = 0; n < 40; n += 1) {
    const left = next(WIDTH - 20);
    const top = next(HEIGHT - 20);
    const width = 10 + next(120);
    const height = 10 + next(90);
    const grey = next(256);
    for (let y = top; y < Math.min(HEIGHT, top + height); y += 1) {
      data.fill(
        grey,
        (y * WIDTH + left) * 3,
        (y * WIDTH + Math.min(WIDTH, left + width)) * 3,
      );
    }
  }
  return sharp(data, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } })
    .png()
    .toBuffer();
}

/** Mean absolute difference of the red channel of two images of the same size. */
async function difference(a: Uint8Array, b: Uint8Array): Promise<number> {
  const [x, y] = await Promise.all([rgba(a), rgba(b)]);
  let sum = 0;
  for (let at = 0; at < x.data.length; at += 4) {
    sum += Math.abs((x.data[at] ?? 0) - (y.data[at] ?? 0));
  }
  return sum / (x.data.length / 4);
}

describe("alignRender", () => {
  it("leaves a result that already fits where it is", async () => {
    const crop = await room();
    const aligned = await alignRender(crop, crop, CROP_RECT, FRAME);
    expect(aligned?.rect).toEqual(CROP_RECT);
  });

  it("undoes a stretch that pushed the top of the room out of the result", async () => {
    const crop = await room();
    // The model's answer: the rows from 30 on, stretched to the full height and brightened.
    const cut = 30;
    const result = await sharp(crop)
      .extract({ left: 0, top: cut, width: WIDTH, height: HEIGHT - cut })
      .resize(1024, 1024, { fit: "fill" })
      .linear(0.9, 12)
      .png()
      .toBuffer();
    const aligned = await alignRender(crop, result, CROP_RECT, FRAME);
    if (aligned === undefined) throw new Error("no alignment found");
    const { rect, render } = aligned;
    expect(Math.abs(rect.top - (CROP_RECT.top + cut))).toBeLessThanOrEqual(2);
    expect(Math.abs(rect.height - (HEIGHT - cut))).toBeLessThanOrEqual(3);
    expect(Math.abs(rect.left - CROP_RECT.left)).toBeLessThanOrEqual(2);
    expect(Math.abs(rect.width - WIDTH)).toBeLessThanOrEqual(3);

    const expected = await sharp(crop)
      .extract({
        left: rect.left - CROP_RECT.left,
        top: rect.top - CROP_RECT.top,
        width: rect.width,
        height: rect.height,
      })
      .linear(0.9, 12)
      .png()
      .toBuffer();
    expect(await difference(render, expected)).toBeLessThan(3);

    // Without the alignment the same result, scaled to the crop, is far off.
    const unaligned = await sharp(result)
      .resize(WIDTH, HEIGHT, { fit: "fill" })
      .png()
      .toBuffer();
    const brightened = await sharp(crop).linear(0.9, 12).png().toBuffer();
    expect(await difference(unaligned, brightened)).toBeGreaterThan(8);
  });

  it("gives up when the aligned part would leave a strip of the frame uncovered", async () => {
    const crop = await room();
    const result = await sharp(crop)
      .extract({ left: 0, top: 30, width: WIDTH, height: HEIGHT - 30 })
      .resize(1024, 1024, { fit: "fill" })
      .png()
      .toBuffer();
    // A frame that starts at the crop's top edge: the result has lost its first rows.
    const frame = { ...FRAME, top: CROP_RECT.top };
    expect(await alignRender(crop, result, CROP_RECT, frame)).toBeUndefined();
  });

  it("finds nothing in a result that does not show the room", async () => {
    const aligned = await alignRender(
      await room(),
      await plainPng(512, 512, [200, 10, 10]),
      CROP_RECT,
      FRAME,
    );
    expect(aligned).toBeUndefined();
  });
});
