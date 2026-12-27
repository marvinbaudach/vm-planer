import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import type { WallLogEntry } from "../src/routes/wall.ts";
import { barsPng } from "./support/bars.ts";
import { runJob } from "./support/wall-job.ts";
import {
  CROP,
  HEIGHT,
  WIDTH,
  renderForm,
  setup,
} from "./support/wall-render.ts";

vi.mock("../src/wall/render-edge.ts", () => ({
  lineUpEdges: vi.fn(() => Promise.reject(new Error("edge step failed"))),
}));

describe("POST /api/wall/render when the edge line-up fails", () => {
  it("still answers with the blended render and logs no edge corrections", async () => {
    const entries: WallLogEntry[] = [];
    const photo = await barsPng(WIDTH, HEIGHT, false);
    const { harness } = await setup(
      { result: await sharp(photo).extract(CROP).png().toBuffer() },
      { onResult: (entry) => entries.push(entry) },
    );
    const response = await runJob(
      harness,
      "render",
      await renderForm({ photo }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    const meta = await sharp(
      new Uint8Array(await response.arrayBuffer()),
    ).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual([
      "png",
      WIDTH,
      HEIGHT,
    ]);
    expect(entries.map((entry) => entry.route)).toEqual([
      "render",
      "renderResult",
    ]);
    expect(entries[1]).not.toHaveProperty("edgeShifts");
  }, 20_000);
});
