import sharp from "sharp";
import { describe, expect, it } from "vitest";
import type { WallLogEntry } from "../src/routes/wall.ts";
import { planCrop } from "../src/probe/crop-plan.ts";
import {
  MARGIN_FRACTION,
  RENDER_BORDER_SNAP_FRACTION,
  RENDER_MODEL,
  WALL_LIMITS,
} from "../src/wall/config.ts";
import { createWallLimiters } from "../src/wall/limiters.ts";
import { fakeImageService, REQUEST_ID } from "./support/fake-image-service.ts";
import { barsPng } from "./support/bars.ts";
import { gradientPng, plainPng, rgba } from "./support/images.ts";
import {
  countingLimiter,
  refusingLimiter,
  wallHarness,
} from "./support/wall.ts";
import {
  CROP,
  FRAME,
  HEIGHT,
  LIGHT,
  MODEL_PATH,
  REAL,
  REGION,
  RESULT_COLOUR,
  SKETCH_COLOUR,
  WIDTH,
  codeOf,
  pixelOf,
  renderForm,
  setup,
} from "./support/wall-render.ts";
import { runJob } from "./support/wall-job.ts";

describe("POST /api/wall/render with the fake provider", () => {
  it("pastes the sketch into the photo at the frame and calls no service", async () => {
    const image = fakeImageService({
      result: await plainPng(10, 10, [0, 0, 0]),
    });
    const harness = wallHarness({ wall: { higgsfield: image.client } });
    const photo = await gradientPng(WIDTH, HEIGHT);
    const response = await runJob(
      harness,
      "render",
      await renderForm({ photo }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    const out = await rgba(new Uint8Array(await response.arrayBuffer()));
    const input = await rgba(photo);
    expect([out.width, out.height]).toEqual([WIDTH, HEIGHT]);
    expect(pixelOf(out, FRAME.left, FRAME.top)).toEqual([
      ...SKETCH_COLOUR,
      255,
    ]);
    expect(pixelOf(out, 749, 499)).toEqual([...SKETCH_COLOUR, 255]);
    expect(pixelOf(out, 449, 400)).toEqual(pixelOf(input, 449, 400));
    expect(pixelOf(out, 750, 400)).toEqual(pixelOf(input, 750, 400));
    expect(image.seen).toHaveLength(0);
  });

  it("answers without any Higgsfield client", async () => {
    const response = await runJob(wallHarness(), "render", await renderForm());
    expect(response.status).toBe(200);
  });

  it("counts against the render limit: 10 per hour, then 429", async () => {
    expect(WALL_LIMITS.render).toEqual({ perIpHourly: 10, globalDaily: 30 });
    const harness = wallHarness();
    const photo = await plainPng(60, 40, [1, 2, 3]);
    const codes: number[] = [];
    for (let call = 0; call < 11; call += 1) {
      const response = await runJob(
        harness,
        "render",
        await renderForm({ photo, sketch: await plainPng(30, 20, [9, 9, 9]) }),
      );
      codes.push(response.status);
    }
    expect(codes).toEqual([...Array<number>(10).fill(200), 429]);
  });
});

describe("POST /api/wall/render with the image service", () => {
  it("answers a PNG of the working photo's size with the result in the crop, faded in over its margin", async () => {
    const { harness } = await setup();
    const photo = await gradientPng(WIDTH, HEIGHT);
    const response = await runJob(
      harness,
      "render",
      await renderForm({ photo }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    const out = await rgba(new Uint8Array(await response.arrayBuffer()));
    const input = await rgba(photo);
    expect([out.width, out.height]).toEqual([WIDTH, HEIGHT]);
    expect(pixelOf(out, 600, 400)).toEqual([...RESULT_COLOUR, 255]);
    expect(pixelOf(out, FRAME.left, FRAME.top)).toEqual([
      ...RESULT_COLOUR,
      255,
    ]);
    expect(pixelOf(out, 100, 50)).toEqual(pixelOf(input, 100, 50));
    // The crop's outer edge is the photo's own pixel, the margin fades in.
    expect(pixelOf(out, CROP.left, 400)).toEqual(
      pixelOf(input, CROP.left, 400),
    );
    expect(pixelOf(out, CROP.left - 1, 400)).toEqual(
      pixelOf(input, CROP.left - 1, 400),
    );
    expect(pixelOf(out, CROP.left + 5, 400)).not.toEqual(
      pixelOf(input, CROP.left + 5, 400),
    );
    expect(pixelOf(out, FRAME.left - 1, 400)).toEqual([...RESULT_COLOUR, 255]);
  });

  it("uploads the cleared crop, the crop with the sketch over the frame, then each product photo", async () => {
    const { harness, image } = await setup();
    const photo = await gradientPng(WIDTH, HEIGHT);
    const refs = [
      await plainPng(40, 50, [1, 2, 3]),
      await plainPng(60, 70, [4, 5, 6]),
    ];
    const response = await runJob(
      harness,
      "render",
      await renderForm({ photo, refs }),
    );
    expect(response.status).toBe(200);

    const puts = await Promise.all(
      image.to("/put").map((put) => rgba(put.body as Uint8Array)),
    );
    expect(puts).toHaveLength(4);
    const sizes = puts.map(
      (put) => `${String(put.width)}x${String(put.height)}`,
    );
    expect(sizes.slice().sort()).toEqual(
      ["390x260", "390x260", "40x50", "60x70"].sort(),
    );
    // The frame starts 45 px right of and 30 px below the crop's corner.
    const sketchAt = (put: (typeof puts)[number], x: number, y: number) =>
      pixelOf(put, x, y).join() === [...SKETCH_COLOUR, 255].join();
    const crops = puts.filter((put) => put.width === CROP.width);
    expect(crops.filter((put) => sketchAt(put, 45, 30))).toHaveLength(1);
    expect(crops.filter((put) => sketchAt(put, 44, 30))).toHaveLength(0);

    const [submitted] = image.to(MODEL_PATH);
    const body = submitted?.body as Record<string, unknown>;
    expect(body["image_urls"]).toHaveLength(4);
    expect(body["resolution"]).toBe("1k");
    // The crop is 390x260, exactly 3:2.
    expect(body["aspect_ratio"]).toBe("3:2");
    expect(body["enhance_prompt"]).toBe(false);
    expect(body["quality"]).toBe("medium");
    const lines = String(body["prompt"]).split("\n");
    expect(lines).toContain('- Image 3: product photo of "Product 1".');
    expect(lines).toContain('- Image 4: product photo of "Product 2".');
    expect(lines).toContain(
      "Light: warm spotlight, high brightness (3000 K, 80 %).",
    );
    expect(image.to("/files/generate-upload-url")).toHaveLength(4);
  });

  it("sends no product photos when there are none, and the note when there is one", async () => {
    const { harness, image } = await setup();
    const response = await runJob(
      harness,
      "render",
      await renderForm({
        spec: { region: REGION, light: LIGHT, refs: [], note: "Cosy." },
      }),
    );
    expect(response.status).toBe(200);
    const [submitted] = image.to(MODEL_PATH);
    const body = submitted?.body as Record<string, unknown>;
    expect(body["image_urls"]).toHaveLength(2);
    expect(String(body["prompt"]).split("\n")).toContain(
      "Note from the planner: Cosy.",
    );
  });

  it("sends the setup prompt for a setup spec, with the note and without products", async () => {
    const { harness, image } = await setup();
    const response = await runJob(
      harness,
      "render",
      await renderForm({
        spec: {
          region: REGION,
          light: LIGHT,
          refs: [],
          note: "Cosy.",
          setup: true,
        },
      }),
    );
    expect(response.status).toBe(200);
    const [submitted] = image.to(MODEL_PATH);
    const lines = String(
      (submitted?.body as Record<string, unknown>)["prompt"],
    ).split("\n");
    expect(lines[0]).toBe("Image 1 shows an area of a shop wall.");
    expect(lines).toContain("Note from the planner: Cosy.");
    expect(lines.at(-1)).toMatch(
      /^Except for what the planner's note asks for, the furniture stays empty/,
    );
  });

  it("sends the stocking prompt when the spec is not a setup", async () => {
    const { harness, image } = await setup();
    await runJob(harness, "render", await renderForm());
    const [submitted] = image.to(MODEL_PATH);
    expect(
      String((submitted?.body as Record<string, unknown>)["prompt"]),
    ).toContain("Image 1 shows an empty area of a shop wall.");
  });

  it("scales a sketch of another size to the frame", async () => {
    const { harness, image } = await setup();
    const response = await runJob(
      harness,
      "render",
      await renderForm({ sketch: await plainPng(31, 17, SKETCH_COLOUR) }),
    );
    expect(response.status).toBe(200);
    const puts = await Promise.all(
      image.to("/put").map((put) => rgba(put.body as Uint8Array)),
    );
    // The frame fills 45..344 across and 30..229 down of the crop.
    const isSketch = (put: (typeof puts)[number], x: number, y: number) =>
      pixelOf(put, x, y).join() === [...SKETCH_COLOUR, 255].join();
    expect(
      puts.filter((put) => isSketch(put, 45, 30) && isSketch(put, 344, 229)),
    ).toHaveLength(1);
    expect(
      puts.filter((put) => isSketch(put, 345, 230) || isSketch(put, 44, 29)),
    ).toHaveLength(0);
  });

  it("asks for 2k when the crop's longer side is above 1024 px", async () => {
    const { harness, image } = await setup({
      result: await plainPng(100, 100, RESULT_COLOUR),
    });
    await runJob(
      harness,
      "render",
      await renderForm({
        photo: await plainPng(2000, 1200, [50, 60, 70]),
        spec: {
          region: { x: 0.05, y: 0.1, width: 0.9, height: 0.8 },
          light: LIGHT,
          refs: [],
        },
      }),
    );
    const [submitted] = image.to(MODEL_PATH);
    expect((submitted?.body as Record<string, unknown>)["resolution"]).toBe(
      "2k",
    );
  });

  it("answers 422 content_rejected when the service says nsfw", async () => {
    const { harness } = await setup({ outcome: "nsfw" });
    const response = await runJob(harness, "render", await renderForm());
    expect(response.status).toBe(422);
    expect(await codeOf(response)).toBe("content_rejected");
  });

  it("answers 502 model_failed when the job failed, and does not retry", async () => {
    const { harness, image } = await setup({ outcome: "failed" });
    const response = await runJob(harness, "render", await renderForm());
    expect(response.status).toBe(502);
    expect(await codeOf(response)).toBe("model_failed");
    expect(image.to(MODEL_PATH)).toHaveLength(1);
  });

  it("answers 502 when the result is garbage", async () => {
    const { harness } = await setup({ result: new Uint8Array([1, 2, 3, 4]) });
    const response = await runJob(harness, "render", await renderForm());
    expect(response.status).toBe(502);
    expect(await codeOf(response)).toBe("model_failed");
  });

  it("answers 503 not_configured without a Higgsfield client, and counts nothing", async () => {
    const limiter = countingLimiter();
    const harness = wallHarness({
      env: REAL,
      wall: { limiters: { ...createWallLimiters(() => 0), render: limiter } },
    });
    const response = await runJob(harness, "render", await renderForm());
    expect(response.status).toBe(503);
    expect(await codeOf(response)).toBe("not_configured");
    expect(limiter.count()).toBe(0);
  });

  it("answers 429 before the upload when the limiter refuses", async () => {
    const image = fakeImageService({
      result: await plainPng(10, 10, [0, 0, 0]),
    });
    const harness = wallHarness({
      env: REAL,
      wall: {
        higgsfield: image.client,
        limiters: {
          ...createWallLimiters(() => 0),
          render: refusingLimiter(600),
        },
      },
    });
    const response = await runJob(harness, "render", await renderForm());
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({
      error: { code: "rate_limited", retryAfterSeconds: 600 },
    });
    expect(image.seen).toHaveLength(0);
  });

  it("answers 401 without the cookie and calls nothing", async () => {
    const { harness, image } = await setup();
    const response = await runJob(harness, "render", await renderForm(), {
      cookie: null,
    });
    expect(response.status).toBe(401);
    expect(image.seen).toHaveLength(0);
  });

  it("reports route, outcome, model, request id and the prompt sent in the log line", async () => {
    const entries: WallLogEntry[] = [];
    const { harness, image } = await setup(
      {},
      { onResult: (entry) => entries.push(entry) },
    );
    await runJob(harness, "render", await renderForm());
    const [submitted] = image.to(MODEL_PATH);
    const body = submitted?.body as Record<string, unknown>;
    expect(typeof body["prompt"]).toBe("string");
    // The start's line carries the prompt, the result's line the job.
    expect(entries).toEqual([
      {
        route: "render",
        outcome: "ok",
        durationMs: 0,
        model: "marketing-studio",
        requestId: REQUEST_ID,
        prompt: body["prompt"],
      },
      {
        route: "renderResult",
        outcome: "ok",
        durationMs: 0,
        model: "marketing-studio",
        requestId: REQUEST_ID,
      },
    ]);
  });

  it("adds the alignment to the log line when the result shows the crop", async () => {
    const entries: WallLogEntry[] = [];
    const photo = await gradientPng(WIDTH, HEIGHT);
    const { harness } = await setup(
      { result: await sharp(photo).extract(CROP).png().toBuffer() },
      { onResult: (entry) => entries.push(entry) },
    );
    await runJob(harness, "render", await renderForm({ photo }));
    expect(entries[1]?.alignment).toEqual({
      x: { scale: 1, offset: 0 },
      y: { scale: 1, offset: 0 },
    });
  });

  it("adds the corrections along the crop's edges to the log line when the render sits a few pixels off there", async () => {
    const entries: WallLogEntry[] = [];
    // A frame of about 610 x 380 px in a 2048 x 1280 photo, far from its borders: the margin of
    // about 90 px leaves room to fade a correction out.
    const width = 2048;
    const height = 1280;
    const region = { x: 0.35, y: 0.35, width: 0.3, height: 0.3 };
    const { cropRect: crop } = planCrop(
      region,
      { width, height },
      MARGIN_FRACTION,
      [RENDER_MODEL],
      RENDER_BORDER_SNAP_FRACTION,
    );
    const photo = await barsPng(width, height, false);
    const shifted = await barsPng(width, height, false, (x) =>
      x >= crop.left + crop.width - 80 ? 6 : 0,
    );
    const { harness } = await setup(
      { result: await sharp(shifted).extract(crop).png().toBuffer() },
      { onResult: (entry) => entries.push(entry) },
    );
    await runJob(
      harness,
      "render",
      await renderForm({
        photo,
        spec: {
          region,
          light: LIGHT,
          refs: [],
        },
      }),
    );
    expect(entries[1]?.edgeShifts?.right).toBeGreaterThanOrEqual(4);
  }, 20_000);

  it("leaves the edge corrections out of the log line when there were none", async () => {
    const entries: WallLogEntry[] = [];
    const photo = await barsPng(WIDTH, HEIGHT, false);
    const { harness } = await setup(
      { result: await sharp(photo).extract(CROP).png().toBuffer() },
      { onResult: (entry) => entries.push(entry) },
    );
    await runJob(harness, "render", await renderForm({ photo }));
    expect(entries[1]).not.toHaveProperty("edgeShifts");
  });
});
