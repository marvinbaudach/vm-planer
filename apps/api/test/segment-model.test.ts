import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import type { WallLogEntry } from "../src/routes/wall.ts";
import { createOutliner } from "../src/segment/outlines.ts";
import { formOf } from "./support/images.ts";
import { scriptedModel } from "./support/scripted-model.ts";
import { wallHarness } from "./support/wall.ts";

const MODELS = fileURLToPath(new URL("../models", import.meta.url));
const outliner = createOutliner(MODELS);
/** The corners must be right within 2 % of the frame. */
const WITHIN = 0.02;

/** A black photo with a white square from 25 % to 75 % in both directions. */
async function whiteSquare(): Promise<Buffer> {
  const size = 400;
  const data = Buffer.alloc(size * size * 3);
  for (let y = 100; y < 300; y += 1) {
    data.fill(255, (y * size + 100) * 3, (y * size + 300) * 3);
  }
  return sharp(data, { raw: { width: size, height: size, channels: 3 } })
    .png()
    .toBuffer();
}

describe.skipIf(outliner === undefined)("the real MobileSAM models", () => {
  it("outline a white square on black as a ring of its four corners, through detect", async () => {
    if (outliner === undefined) return;
    const entries: WallLogEntry[] = [];
    const harness = wallHarness({
      model: scriptedModel([
        {
          toolInput: {
            fixtures: [
              { type: "cabinet", x: 0.2, width: 0.6, y: 0.2, height: 0.6 },
            ],
          },
        },
      ]),
      wall: { outliner },
      onWallResult: (entry) => entries.push(entry),
    });
    const response = await harness.post(
      "detect",
      formOf({
        photo: await whiteSquare(),
        region: JSON.stringify({ x: 0, y: 0, width: 1, height: 1 }),
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      detected: { outline?: number[][][] }[];
    };
    const outline = body.detected[0]?.outline;
    expect(outline).toHaveLength(1);
    const ring = outline?.[0] ?? [];
    // Soft corners may cost or add one point; the shape must stay a square.
    expect(ring.length).toBeGreaterThanOrEqual(4);
    expect(ring.length).toBeLessThanOrEqual(6);
    const corners = [
      [0.25, 0.25],
      [0.75, 0.25],
      [0.75, 0.75],
      [0.25, 0.75],
    ];
    const near = (a: readonly number[], b: readonly number[]): boolean =>
      Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0)) <=
      WITHIN;
    for (const corner of corners) {
      expect(ring.some((point) => near(point, corner))).toBe(true);
    }
    for (const point of ring) {
      expect(corners.some((corner) => near(point, corner))).toBe(true);
    }
    expect(entries).toMatchObject([{ route: "detect", outlines: 1 }]);
  }, 60_000);
});
