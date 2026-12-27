import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { lineUpEdges } from "../src/wall/render-edge.ts";
import { barsPng } from "./support/bars.ts";

const PHOTO = { width: 900, height: 700 };
/** The render's place in the photo, with at least 48 px of photo around it. */
const RECT = { left: 100, top: 100, width: 700, height: 500 };
/** The frame, 120 px inside the rect on every side. */
const FRAME = { left: 220, top: 220, width: 460, height: 260 };
const BAND = 120;
const RGB = 3;

function scene(
  vertical: boolean,
  band: { side: "right" | "top"; shift: number } | undefined,
): Promise<Buffer> {
  return barsPng(PHOTO.width, PHOTO.height, vertical, (x, y) => {
    if (band === undefined) return 0;
    const inBand =
      band.side === "right"
        ? x >= RECT.left + RECT.width - BAND
        : y < RECT.top + BAND;
    return inBand ? band.shift : 0;
  });
}

/** The part of a photo-sized image that the render covers, as the aligned render comes. */
function crop(photoSized: Uint8Array): Promise<Buffer> {
  return sharp(photoSized).extract(RECT).png().toBuffer();
}

async function raw(image: Uint8Array): Promise<Buffer> {
  return sharp(image).removeAlpha().raw().toBuffer();
}

/** Mean absolute difference of two raw rect-sized images over `area` (rect coordinates). */
function meanDifference(
  a: Uint8Array,
  b: Uint8Array,
  area: { left: number; top: number; width: number; height: number },
): number {
  let sum = 0;
  for (let y = area.top; y < area.top + area.height; y += 1) {
    for (let x = area.left; x < area.left + area.width; x += 1) {
      for (let c = 0; c < RGB; c += 1) {
        const at = (y * RECT.width + x) * RGB + c;
        sum += Math.abs((a[at] ?? 0) - (b[at] ?? 0));
      }
    }
  }
  return sum / (area.width * area.height * RGB);
}

/** A photo, the render's part of a copy whose bars are shifted in a band at one edge, and the photo's part. */
async function pair(
  vertical: boolean,
  side: "right" | "top",
  shift: number,
): Promise<{ photo: Buffer; render: Buffer; photoRaw: Buffer }> {
  const photo = await scene(vertical, undefined);
  const render = await crop(await scene(vertical, { side, shift }));
  return { photo, render, photoRaw: await raw(await crop(photo)) };
}

describe("lineUpEdges", () => {
  it("brings structures that sit a few pixels off at the right edge back onto the photo's", async () => {
    const { photo, render, photoRaw } = await pair(false, "right", 6);
    const result = await lineUpEdges(photo, render, RECT, FRAME, PHOTO);
    expect(result?.shifts.right).toBeGreaterThanOrEqual(5);
    expect(result?.shifts.right).toBeLessThanOrEqual(7);
    const strip = {
      left: RECT.width - 40,
      top: 0,
      width: 32,
      height: RECT.height,
    };
    const before = meanDifference(await raw(render), photoRaw, strip);
    const after = meanDifference(
      await raw(result?.render ?? render),
      photoRaw,
      strip,
    );
    expect(before).toBeGreaterThan(5);
    expect(after).toBeLessThan(before / 4);
  });

  it("does the same for the top edge", async () => {
    const { photo, render, photoRaw } = await pair(true, "top", -6);
    const result = await lineUpEdges(photo, render, RECT, FRAME, PHOTO);
    expect(result?.shifts.top).toBeGreaterThanOrEqual(5);
    const strip = { left: 0, top: 8, width: RECT.width, height: 32 };
    const before = meanDifference(await raw(render), photoRaw, strip);
    const after = meanDifference(
      await raw(result?.render ?? render),
      photoRaw,
      strip,
    );
    expect(before).toBeGreaterThan(5);
    expect(after).toBeLessThan(before / 4);
  });

  it("never moves a pixel of the frame", async () => {
    const { photo, render } = await pair(false, "right", 6);
    const result = await lineUpEdges(photo, render, RECT, FRAME, PHOTO);
    expect(result).toBeDefined();
    const frame = {
      left: FRAME.left - RECT.left,
      top: FRAME.top - RECT.top,
      width: FRAME.width,
      height: FRAME.height,
    };
    expect(
      meanDifference(
        await raw(result?.render ?? render),
        await raw(render),
        frame,
      ),
    ).toBe(0);
  });

  it("leaves the render alone where the photo does not show the same structure", async () => {
    const photo = await scene(false, undefined);
    const grain = Buffer.alloc(RECT.width * RECT.height * RGB);
    let seed = 5;
    for (let at = 0; at < grain.length; at += 1) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      grain[at] = seed % 256;
    }
    const noise = await sharp(grain, {
      raw: { width: RECT.width, height: RECT.height, channels: RGB },
    })
      .png()
      .toBuffer();
    expect(await lineUpEdges(photo, noise, RECT, FRAME, PHOTO)).toBeUndefined();
  });

  it("leaves a shift that is more than a distortion alone", async () => {
    const { photo, render } = await pair(false, "right", 30);
    expect(
      await lineUpEdges(photo, render, RECT, FRAME, PHOTO),
    ).toBeUndefined();
  });

  it("leaves a side alone whose margin leaves too little room to fade the correction out", async () => {
    const { photo, render } = await pair(false, "right", 6);
    // 60 px between the rect's right edge and the frame, 20 of them feather.
    const frame = { left: 220, top: 220, width: 520, height: 260 };
    expect(
      await lineUpEdges(photo, render, RECT, frame, PHOTO),
    ).toBeUndefined();
  });

  it("leaves a shift of two pixels alone", async () => {
    const { photo, render } = await pair(false, "right", 2);
    expect(
      await lineUpEdges(photo, render, RECT, FRAME, PHOTO),
    ).toBeUndefined();
  });

  it("leaves a render that already lines up alone", async () => {
    const photo = await scene(false, undefined);
    expect(
      await lineUpEdges(photo, await crop(photo), RECT, FRAME, PHOTO),
    ).toBeUndefined();
  });

  it("leaves sides on the photo's border alone", async () => {
    const photo = await scene(false, undefined);
    const shifted = await scene(false, { side: "right", shift: 6 });
    // The rect reaches every border of the photo: nothing to line up with.
    const render = await sharp(shifted).png().toBuffer();
    const frame = { left: 220, top: 220, width: 460, height: 260 };
    const whole = { left: 0, top: 0, width: PHOTO.width, height: PHOTO.height };
    expect(
      await lineUpEdges(photo, render, whole, frame, PHOTO),
    ).toBeUndefined();
  });

  it("leaves a side with only a sliver of photo beyond it alone", async () => {
    const photo = await scene(false, undefined);
    const shifted = await scene(false, { side: "right", shift: 6 });
    const rect = { left: 100, top: 100, width: 770, height: 500 };
    const render = await sharp(shifted).extract(rect).png().toBuffer();
    const frame = { left: 220, top: 220, width: 560, height: 260 };
    expect(
      await lineUpEdges(photo, render, rect, frame, PHOTO),
    ).toBeUndefined();
  });
});
