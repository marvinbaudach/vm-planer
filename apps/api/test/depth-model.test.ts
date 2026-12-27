import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { DEPTH_FILE } from "../src/depth/config.ts";
import { depthInput } from "../src/depth/input.ts";
import { depthMap } from "../src/depth/map.ts";
import { depthFilePresent, loadDepthSession } from "../src/depth/session.ts";

const MODELS = fileURLToPath(new URL("../models", import.meta.url));
const TIMEOUT_MS = 60_000;
/** The size and sha256 apps/api/models/README.md states for the model file. */
const MODEL_BYTES = 27_258_801;
const MODEL_SHA256 =
  "fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d";

/** A grey ramp down the picture with a bright square in it, so the model has something to tell apart. */
function structuredPng(width: number, height: number): Promise<Buffer> {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const inSquare =
        x > width / 3 &&
        x < (2 * width) / 3 &&
        y > height / 3 &&
        y < (2 * height) / 3;
      const value = inSquare ? 250 : Math.round((y / height) * 120);
      data.fill(value, (y * width + x) * 3, (y * width + x) * 3 + 3);
    }
  }
  return sharp(data, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

describe.skipIf(!depthFilePresent(MODELS))("the real depth model", () => {
  it("is the file the README describes", () => {
    const bytes = readFileSync(`${MODELS}/${DEPTH_FILE}`);
    expect(bytes.length).toBe(MODEL_BYTES);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(MODEL_SHA256);
  });

  it(
    "answers a finite map of the input's size, scaled to 0..1 and not flat",
    async () => {
      const photo = new Uint8Array(await structuredPng(300, 200));
      const input = await depthInput(photo);
      const map = await depthMap(await loadDepthSession(MODELS), photo);
      expect([map.width, map.height]).toEqual([input.width, input.height]);
      expect(map.data).toHaveLength(input.width * input.height);
      expect(map.data.every(Number.isFinite)).toBe(true);
      expect(map.data.every((value) => value >= 0 && value <= 1)).toBe(true);
      const low = map.data.reduce((a, b) => Math.min(a, b), Infinity);
      const high = map.data.reduce((a, b) => Math.max(a, b), -Infinity);
      expect(high).toBeGreaterThan(low);
    },
    TIMEOUT_MS,
  );
});
