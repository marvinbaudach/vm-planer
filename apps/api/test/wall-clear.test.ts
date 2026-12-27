import { describe, expect, it } from "vitest";
import type { WallLogEntry } from "../src/routes/wall.ts";
import { createWallLimiters } from "../src/wall/limiters.ts";
import {
  fakeImageService,
  REQUEST_ID,
  RESULT_HOST,
  type FakeImageServiceOptions,
} from "./support/fake-image-service.ts";
import {
  formOf,
  gradientPng,
  jpegWithOrientation,
  plainPng,
  rgba,
  type Rgb,
} from "./support/images.ts";
import {
  countingLimiter,
  refusingLimiter,
  wallHarness,
} from "./support/wall.ts";
import { collect, runJob } from "./support/wall-job.ts";

const WIDTH = 600;
const HEIGHT = 400;
const REGION = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
// The frame in pixels: 150..450 across, 100..300 down.
const FRAME = { left: 150, top: 100, right: 450, bottom: 300 };
// The crop sent to the service: the frame plus 15 % of its size on each side.
const CROP = { left: 105, top: 70, width: 390, height: 260 };
const FAKE_COLOUR: Rgb = [200, 10, 10];
const RAIL = { type: "rail", x: 0.1, width: 0.4, keep: true };
const CABINET = { type: "cabinet", x: 0.6, width: 0.3, keep: false };

function clearForm(
  photo: Uint8Array,
  detected: unknown = [],
  region: unknown = REGION,
  removeUnlisted?: string,
): FormData {
  return formOf({
    photo,
    region: JSON.stringify(region),
    detected: JSON.stringify(detected),
    removeUnlisted,
  });
}

async function setup(
  service: Partial<FakeImageServiceOptions> = {},
  extra: { onResult?: (entry: WallLogEntry) => void } = {},
) {
  const image = fakeImageService({
    result: await plainPng(CROP.width, CROP.height, FAKE_COLOUR),
    ...service,
  });
  let keys = 0;
  const harness = wallHarness({
    wall: {
      higgsfield: image.client,
      newIdempotencyKey: () => `key-${String((keys += 1))}`,
      clear: { downloadOptions: image.downloadOptions },
    },
    ...(extra.onResult === undefined ? {} : { onWallResult: extra.onResult }),
  });
  return { image, harness };
}

async function codeOf(response: Response): Promise<string> {
  const body = (await response.json()) as { error: { code: string } };
  return body.error.code;
}

describe("POST /api/wall/clear", () => {
  it("answers a PNG of the working photo's size", async () => {
    const { harness } = await setup();
    const photo = await gradientPng(WIDTH, HEIGHT);
    const response = await runJob(harness, "clear", clearForm(photo));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    const out = await rgba(new Uint8Array(await response.arrayBuffer()));
    expect([out.width, out.height]).toEqual([WIDTH, HEIGHT]);
  });

  it("changes nothing outside the frame, pixel for pixel", async () => {
    const { harness } = await setup();
    const photo = await gradientPng(WIDTH, HEIGHT);
    const response = await runJob(harness, "clear", clearForm(photo));
    const out = await rgba(new Uint8Array(await response.arrayBuffer()));
    const input = await rgba(photo);
    let outside = 0;
    let inside = 0;
    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        const at = (y * WIDTH + x) * 4;
        const inFrame =
          x >= FRAME.left &&
          x < FRAME.right &&
          y >= FRAME.top &&
          y < FRAME.bottom;
        if (inFrame) {
          inside += 1;
          continue;
        }
        outside += 1;
        expect(out.data.subarray(at, at + 4)).toEqual(
          input.data.subarray(at, at + 4),
        );
      }
    }
    expect(outside).toBe(WIDTH * HEIGHT - inside);
  });

  it("changes nothing outside the frame's shape, pixel for pixel", async () => {
    const { harness } = await setup();
    const photo = await gradientPng(WIDTH, HEIGHT);
    // An L: the lower left quarter of the frame (x 150..300, y 200..300) is cut out.
    const shaped = {
      ...REGION,
      shape: [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.75, 0.75],
        [0.5, 0.75],
        [0.5, 0.5],
        [0.25, 0.5],
      ],
    };
    const response = await runJob(
      harness,
      "clear",
      clearForm(photo, [], shaped),
    );
    expect(response.status).toBe(200);
    const out = await rgba(new Uint8Array(await response.arrayBuffer()));
    const input = await rgba(photo);
    const pixel = (image: typeof out, x: number, y: number): number[] => {
      const at = (y * WIDTH + x) * 4;
      return [...image.data.subarray(at, at + 4)];
    };
    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        const inShape =
          x >= FRAME.left &&
          x < FRAME.right &&
          y >= FRAME.top &&
          y < FRAME.bottom &&
          (x >= 300 || y < 200);
        if (!inShape) {
          expect(pixel(out, x, y), `pixel ${String(x)},${String(y)}`).toEqual(
            pixel(input, x, y),
          );
        }
      }
    }
    // 10 px inside the shape (50 px from its edges) the result's colour shows.
    expect(pixel(out, 400, 150).slice(0, 3)).toEqual([...FAKE_COLOUR]);
    expect(pixel(out, 320, 250).slice(0, 3)).toEqual([...FAKE_COLOUR]);
  });

  it("pastes the part of the result that lies over the frame, and blends at its edge", async () => {
    // A result that differs from pixel to pixel, of the crop's size (no scaling).
    const result = await gradientPng(CROP.width, CROP.height);
    const { harness } = await setup({ result });
    const photo = await gradientPng(WIDTH, HEIGHT);
    const response = await runJob(harness, "clear", clearForm(photo));
    const out = await rgba(new Uint8Array(await response.arrayBuffer()));
    const input = await rgba(photo);
    const served = await rgba(result);
    const pixel = (
      image: typeof out,
      x: number,
      y: number,
      width: number = WIDTH,
    ): number[] => {
      const at = (y * width + x) * 4;
      return [...image.data.subarray(at, at + 4)];
    };
    // Past the feather, the frame shows the result at the same spot of the
    // crop: the frame's offset into the crop, not the crop's own corner.
    for (const [x, y] of [
      [FRAME.left + 10, FRAME.top + 10],
      [300, 200],
    ] as const) {
      expect(
        pixel(out, x, y),
        `pixel ${String(x)},${String(y)} comes from the result's ${String(x - CROP.left)},${String(y - CROP.top)}`,
      ).toEqual(pixel(served, x - CROP.left, y - CROP.top, CROP.width));
    }
    expect(pixel(out, FRAME.left + 10, FRAME.top + 10)).not.toEqual(
      pixel(served, 10, 10, CROP.width),
    );
    // The outermost frame pixel is mostly the photo's.
    const edge = pixel(out, FRAME.left, 200);
    expect(edge).not.toEqual(
      pixel(served, FRAME.left - CROP.left, 200 - CROP.top, CROP.width),
    );
    expect(edge).not.toEqual(pixel(input, FRAME.left, 200));
  });

  describe("with a kept, empty fixture", () => {
    // Box in the frame: x 0.1..0.5, y 0.25..0.75 = pixels 180..300 across, 150..250 down.
    const EMPTY_RAIL = {
      ...RAIL,
      empty: true,
      y: 0.25,
      height: 0.5,
    };
    const at = (x: number, y: number): number => (y * WIDTH + x) * 4;
    const pixel = (image: { data: Buffer }, x: number, y: number): number[] => [
      ...image.data.subarray(at(x, y), at(x, y) + 4),
    ];

    it("gives the box back as the working photo's pixels and keeps the model's elsewhere", async () => {
      const { harness } = await setup();
      const photo = await gradientPng(WIDTH, HEIGHT);
      const response = await runJob(
        harness,
        "clear",
        clearForm(photo, [EMPTY_RAIL]),
      );
      const out = await rgba(new Uint8Array(await response.arrayBuffer()));
      const input = await rgba(photo);
      // The grown box is 174..306 across, 146..254 down; the box itself and its rim.
      for (let y = 146; y < 254; y += 1) {
        for (let x = 174; x < 306; x += 1) {
          expect(pixel(out, x, y)).toEqual(pixel(input, x, y));
        }
      }
      // The rest of the frame is the model's, away from the blend at the rim and the frame's edge.
      for (const [x, y] of [
        [400, 280],
        [420, 120],
        [330, 200],
      ] as const) {
        expect(pixel(out, x, y)).toEqual([...FAKE_COLOUR, 255]);
      }
      // Outside the frame nothing changes.
      for (const [x, y] of [
        [10, 10],
        [590, 390],
        [149, 200],
      ] as const) {
        expect(pixel(out, x, y)).toEqual(pixel(input, x, y));
      }
    });

    it("keeps the model's pixels inside the box of an overlapping entry that carries something", async () => {
      const { harness } = await setup();
      const photo = await gradientPng(WIDTH, HEIGHT);
      // x 0.4..0.8 of the frame: 270..390 across, 150..250 down, over the rail's right part.
      const table = {
        type: "table",
        x: 0.4,
        width: 0.4,
        keep: true,
        empty: false,
        y: 0.25,
        height: 0.5,
      };
      const response = await runJob(
        harness,
        "clear",
        clearForm(photo, [EMPTY_RAIL, table]),
      );
      const out = await rgba(new Uint8Array(await response.arrayBuffer()));
      const input = await rgba(photo);
      expect(pixel(out, 280, 200)).toEqual([...FAKE_COLOUR, 255]);
      expect(pixel(out, 300, 200)).toEqual([...FAKE_COLOUR, 255]);
      // 6 px or more left of the table's box, inside the held one.
      expect(pixel(out, 200, 200)).toEqual(pixel(input, 200, 200));
      expect(pixel(out, 262, 200)).toEqual(pixel(input, 262, 200));
    });

    it("gives the same picture when collected twice", async () => {
      const { harness } = await setup();
      const photo = await gradientPng(WIDTH, HEIGHT);
      const form = clearForm(photo, [EMPTY_RAIL]);
      const started = await harness.post("clear", form);
      const { jobId } = (await started.json()) as { jobId: string };
      const first = await collect(harness, "clear", jobId, form);
      const second = await collect(harness, "clear", jobId, form);
      expect(Buffer.from(await second.arrayBuffer())).toEqual(
        Buffer.from(await first.arrayBuffer()),
      );
    });
  });

  it("sends the crop with its margin and a prompt with the kept and the unchecked entry", async () => {
    const { harness, image } = await setup();
    const photo = await gradientPng(WIDTH, HEIGHT);
    const response = await runJob(
      harness,
      "clear",
      clearForm(photo, [RAIL, CABINET], REGION, "true"),
    );
    expect(response.status).toBe(200);

    const [put] = image.to("/put");
    const cropped = await rgba(put?.body as Uint8Array);
    // The frame 300 x 200 plus 15 % on each side.
    expect([cropped.width, cropped.height]).toEqual([390, 260]);

    const [submitted] = image.to("/xai/grok-imagine-image-2.0");
    const body = submitted?.body as Record<string, unknown>;
    expect(body["image_urls"]).toEqual(["https://cdn.example/crop.png"]);
    expect(body["resolution"]).toBe("1k");
    expect(body["aspect_ratio"]).toBe("auto");
    const lines = String(body["prompt"]).split("\n");
    expect(lines).toContain(
      "Keep exactly these fixtures in place and leave them completely empty, with nothing hanging on, standing on or lying on them: " +
        "a clothing rail between 19 % and 50 % of the image width from the left.",
    );
    expect(lines).toContain(
      "Remove these fixtures completely: a cabinet between 58 % and 81 % of the image width from the left.",
    );
    expect(submitted?.headers["idempotency-key"]).toBe("key-1");
  });

  it("asks the model for the merchandise only when the part is absent or false", async () => {
    for (const part of [undefined, "false"]) {
      const { harness, image } = await setup();
      const photo = await gradientPng(WIDTH, HEIGHT);
      const response = await runJob(
        harness,
        "clear",
        clearForm(photo, [RAIL, CABINET], REGION, part),
      );
      expect(response.status).toBe(200);
      const [submitted] = image.to("/xai/grok-imagine-image-2.0");
      const prompt = String(
        (submitted?.body as Record<string, unknown>)["prompt"],
      );
      expect(prompt).toContain("Remove only the merchandise");
      expect(prompt).not.toContain("that are not listed below");
      expect(prompt.split("\n")).toContain(
        "Remove these fixtures completely: a cabinet between 58 % and 81 % of the image width from the left.",
      );
    }
  });

  it("answers 400 invalid_input for a removeUnlisted part that is not true or false", async () => {
    const { harness, image } = await setup();
    const photo = await gradientPng(WIDTH, HEIGHT);
    const response = await runJob(
      harness,
      "clear",
      clearForm(photo, [], REGION, "yes"),
    );
    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe("invalid_input");
    expect(image.to("/xai/grok-imagine-image-2.0")).toHaveLength(0);
  });

  it("asks for 2k when the crop's longer side is above 1024 px", async () => {
    const { harness, image } = await setup({
      result: await plainPng(100, 100, FAKE_COLOUR),
    });
    const photo = await plainPng(2000, 1200, [50, 60, 70]);
    await runJob(
      harness,
      "clear",
      clearForm(photo, [], { x: 0.05, y: 0.1, width: 0.9, height: 0.8 }),
    );
    const [submitted] = image.to("/xai/grok-imagine-image-2.0");
    expect((submitted?.body as Record<string, unknown>)["resolution"]).toBe(
      "2k",
    );
  });

  it("answers 422 content_rejected when the service says nsfw", async () => {
    const { harness } = await setup({ outcome: "nsfw" });
    const response = await runJob(
      harness,
      "clear",
      clearForm(await gradientPng(WIDTH, HEIGHT)),
    );
    expect(response.status).toBe(422);
    expect(await codeOf(response)).toBe("content_rejected");
  });

  it("answers 502 model_failed when the job failed, and does not retry", async () => {
    const { harness, image } = await setup({ outcome: "failed" });
    const response = await runJob(
      harness,
      "clear",
      clearForm(await gradientPng(WIDTH, HEIGHT)),
    );
    expect(response.status).toBe(502);
    expect(await codeOf(response)).toBe("model_failed");
    expect(image.to("/xai/grok-imagine-image-2.0")).toHaveLength(1);
    expect(image.to("/cancel")).toHaveLength(0);
  });

  it("answers 502 when the result is not an image, and when its bytes are garbage", async () => {
    const notImage = await setup({
      result: new TextEncoder().encode("<html>"),
      resultType: "text/html",
    });
    const photo = await gradientPng(WIDTH, HEIGHT);
    const first = await runJob(notImage.harness, "clear", clearForm(photo));
    expect(first.status).toBe(502);
    expect(await codeOf(first)).toBe("model_failed");

    const garbage = await setup({ result: new Uint8Array([1, 2, 3, 4]) });
    const second = await runJob(garbage.harness, "clear", clearForm(photo));
    expect(second.status).toBe(502);
    expect(await codeOf(second)).toBe("model_failed");
  });

  it("downloads the result from the allowed host and refuses any other", async () => {
    const photo = await gradientPng(WIDTH, HEIGHT);
    const allowed = await setup();
    const ok = await runJob(allowed.harness, "clear", clearForm(photo));
    expect(ok.status).toBe(200);
    expect(allowed.image.to("/result.png")).toHaveLength(1);

    for (const resultHost of ["cdn.example", `x${RESULT_HOST}`]) {
      const { harness, image } = await setup({ resultHost });
      const refused = await runJob(harness, "clear", clearForm(photo));
      expect(refused.status).toBe(502);
      expect(await codeOf(refused)).toBe("model_failed");
      expect(image.to("/result.png")).toHaveLength(0);
      expect(image.to("/xai/grok-imagine-image-2.0")).toHaveLength(1);
    }
  });

  it("answers 503 not_configured without a Higgsfield client, and counts nothing", async () => {
    const limiter = countingLimiter();
    const harness = wallHarness({
      wall: { limiters: { ...createWallLimiters(() => 0), clear: limiter } },
    });
    const response = await runJob(
      harness,
      "clear",
      clearForm(await gradientPng(WIDTH, HEIGHT)),
    );
    expect(response.status).toBe(503);
    expect(await codeOf(response)).toBe("not_configured");
    expect(limiter.count()).toBe(0);
  });

  it("answers 400 for a JPEG, a photo over 2048 px, and a bad part, without a call", async () => {
    const { harness, image } = await setup();
    const jpeg = await runJob(
      harness,
      "clear",
      formOf(
        {
          photo: await jpegWithOrientation(100, 80, 1),
          region: JSON.stringify(REGION),
          detected: "[]",
        },
        "image/jpeg",
      ),
    );
    expect(jpeg.status).toBe(400);
    const large = await runJob(
      harness,
      "clear",
      clearForm(await plainPng(2049, 100, [1, 2, 3])),
    );
    expect(large.status).toBe(400);
    const noDetected = await runJob(
      harness,
      "clear",
      formOf({
        photo: await gradientPng(WIDTH, HEIGHT),
        region: JSON.stringify(REGION),
      }),
    );
    expect(noDetected.status).toBe(400);
    expect(await codeOf(noDetected)).toBe("invalid_input");
    expect(image.seen).toHaveLength(0);
  });

  it("answers 429 before the upload when the limiter refuses", async () => {
    const image = fakeImageService({
      result: await plainPng(10, 10, FAKE_COLOUR),
    });
    const harness = wallHarness({
      wall: {
        higgsfield: image.client,
        limiters: {
          ...createWallLimiters(() => 0),
          clear: refusingLimiter(600),
        },
      },
    });
    const response = await runJob(
      harness,
      "clear",
      clearForm(await gradientPng(WIDTH, HEIGHT)),
    );
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({
      error: { code: "rate_limited", retryAfterSeconds: 600 },
    });
    expect(image.seen).toHaveLength(0);
  });

  it("answers 401 without the cookie and calls nothing", async () => {
    const { harness, image } = await setup();
    const response = await runJob(
      harness,
      "clear",
      clearForm(await gradientPng(WIDTH, HEIGHT)),
      { cookie: null },
    );
    expect(response.status).toBe(401);
    expect(image.seen).toHaveLength(0);
  });
});

describe("the wall log line", () => {
  it("reports route, outcome, duration, model and request id for clear", async () => {
    const entries: WallLogEntry[] = [];
    const { harness } = await setup(
      {},
      { onResult: (entry) => entries.push(entry) },
    );
    await runJob(harness, "clear", clearForm(await gradientPng(WIDTH, HEIGHT)));
    expect(entries).toEqual([
      {
        route: "clear",
        outcome: "ok",
        durationMs: 0,
        model: "grok-imagine",
        requestId: REQUEST_ID,
      },
      {
        route: "clearResult",
        outcome: "ok",
        durationMs: 0,
        model: "grok-imagine",
        requestId: REQUEST_ID,
      },
    ]);
  });

  it("reports the code of a refusal, and the job of a rejected clear", async () => {
    const entries: WallLogEntry[] = [];
    const { harness } = await setup(
      { outcome: "nsfw" },
      { onResult: (entry) => entries.push(entry) },
    );
    const form = clearForm(await gradientPng(WIDTH, HEIGHT));
    await runJob(harness, "clear", form, { cookie: null });
    await runJob(harness, "clear", clearForm(await gradientPng(WIDTH, HEIGHT)));
    expect(entries.map((entry) => [entry.route, entry.outcome])).toEqual([
      ["clear", "unauthorized"],
      ["clear", "ok"],
      ["clearResult", "content_rejected"],
    ]);
    expect(entries[2]).toMatchObject({
      model: "grok-imagine",
      requestId: REQUEST_ID,
    });
    expect(entries[0]).not.toHaveProperty("model");
  });

  it("reports photo and detect calls without model or request id", async () => {
    const entries: WallLogEntry[] = [];
    const harness = wallHarness({
      onWallResult: (entry) => entries.push(entry),
    });
    await harness.post(
      "photo",
      formOf({ photo: await plainPng(50, 40, [1, 2, 3]) }),
    );
    await harness.post(
      "detect",
      formOf({
        photo: await plainPng(50, 40, [1, 2, 3]),
        region: JSON.stringify(REGION),
      }),
    );
    expect(entries).toEqual([
      { route: "photo", outcome: "ok", durationMs: 0 },
      { route: "detect", outcome: "ok", durationMs: 0 },
    ]);
  });
});
