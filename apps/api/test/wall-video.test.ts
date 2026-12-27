import { describe, expect, it } from "vitest";
import type { WallLogEntry } from "../src/routes/wall.ts";
import { MAX_WORKING_PHOTO_BYTES, WALL_LIMITS } from "../src/wall/config.ts";
import { FAKE_VIDEO_JOB_ID, FAKE_VIDEO_MP4 } from "../src/wall/fake-video.ts";
import { HiggsfieldError } from "../src/higgsfield/errors.ts";
import { createWallLimiters } from "../src/wall/limiters.ts";
import { FULL_FOREGROUND, videoPrompt } from "../src/wall/video-prompt.ts";
import {
  VIDEO_PATH,
  fakeImageService,
  REQUEST_ID,
  type FakeImageServiceOptions,
} from "./support/fake-image-service.ts";
import { TEST_TOKEN } from "./support/env.ts";
import { formOf, jpegWithOrientation, plainPng } from "./support/images.ts";
import {
  countingLimiter,
  refusingLimiter,
  wallHarness,
  type WallHarness,
} from "./support/wall.ts";
import { REAL, codeOf } from "./support/wall-render.ts";

const CLIP = new Uint8Array([
  0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50,
]);

async function imageForm(): Promise<FormData> {
  return formOf({ image: await plainPng(120, 80, [30, 40, 50]) });
}

type Verb = "GET" | "DELETE";

/** `GET` or `DELETE` on `/api/wall/video/:jobId`, with the access cookie unless `cookie` is null. */
function job(
  harness: WallHarness,
  method: Verb,
  jobId: string,
  cookie: string | null = `vm_access=${TEST_TOKEN}`,
): Promise<Response> {
  return Promise.resolve(
    harness.app.request(`/api/wall/video/${jobId}`, {
      method,
      headers: cookie === null ? {} : { Cookie: cookie },
    }),
  );
}

function setup(
  service: Partial<FakeImageServiceOptions> = {},
  extra: { onResult?: (entry: WallLogEntry) => void } = {},
) {
  const image = fakeImageService({
    result: CLIP,
    media: "video",
    ...service,
  });
  const harness = wallHarness({
    env: REAL,
    wall: {
      higgsfield: image.client,
      newIdempotencyKey: () => "key-1",
      video: { downloadOptions: image.downloadOptions },
    },
    ...(extra.onResult === undefined ? {} : { onWallResult: extra.onResult }),
  });
  return { image, harness };
}

describe("the video routes with the fake provider", () => {
  it("answers the start with 202 and the fixed job id, and calls no service", async () => {
    const image = fakeImageService({ result: CLIP, media: "video" });
    const harness = wallHarness({ wall: { higgsfield: image.client } });
    const response = await harness.post("video", await imageForm());
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ jobId: FAKE_VIDEO_JOB_ID });
    expect(image.seen).toHaveLength(0);
  });

  it("answers the start without any Higgsfield client", async () => {
    const response = await wallHarness().post("video", await imageForm());
    expect(response.status).toBe(202);
  });

  it("answers the fixed clip as video/mp4 for any well-formed id", async () => {
    const image = fakeImageService({ result: CLIP, media: "video" });
    const harness = wallHarness({ wall: { higgsfield: image.client } });
    for (const id of [FAKE_VIDEO_JOB_ID, REQUEST_ID]) {
      const response = await job(harness, "GET", id);
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("video/mp4");
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(
        FAKE_VIDEO_MP4,
      );
    }
    expect(image.seen).toHaveLength(0);
  });

  it("answers the cancel with 204 and calls no service", async () => {
    const image = fakeImageService({ result: CLIP, media: "video" });
    const harness = wallHarness({ wall: { higgsfield: image.client } });
    const response = await job(harness, "DELETE", FAKE_VIDEO_JOB_ID);
    expect(response.status).toBe(204);
    expect(image.seen).toHaveLength(0);
  });

  it("is a real mp4: an ftyp box up front", () => {
    expect(Buffer.from(FAKE_VIDEO_MP4.subarray(4, 8)).toString()).toBe("ftyp");
  });
});

describe("POST /api/wall/video", () => {
  it("answers 401 without the cookie", async () => {
    const response = await wallHarness().post("video", await imageForm(), {
      cookie: null,
    });
    expect(response.status).toBe(401);
    expect(await codeOf(response)).toBe("unauthorized");
  });

  it("answers 400 without the image part, or with it twice", async () => {
    const harness = wallHarness();
    const missing = await harness.post("video", formOf({ photo: CLIP }));
    expect(missing.status).toBe(400);
    expect(await codeOf(missing)).toBe("invalid_input");
    const text = await harness.post("video", formOf({ image: "text" }));
    expect(text.status).toBe(400);
    const twice = await imageForm();
    twice.append("image", new File([await plainPng(10, 10, [1, 1, 1])], "b"));
    expect((await harness.post("video", twice)).status).toBe(400);
  });

  it("answers 413 for an image above 16 MiB", async () => {
    const response = await wallHarness().post(
      "video",
      formOf({ image: new Uint8Array(MAX_WORKING_PHOTO_BYTES + 1) }),
    );
    expect(response.status).toBe(413);
    expect(await codeOf(response)).toBe("photo_too_large");
  });

  it("answers 400 for a JPEG", async () => {
    const response = await wallHarness().post(
      "video",
      formOf({ image: await jpegWithOrientation(60, 40, 1) }, "image/jpeg"),
    );
    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe("invalid_input");
  });

  it("counts against the video limit: 3 per hour, then 429 with the wait", async () => {
    expect(WALL_LIMITS.video).toEqual({ perIpHourly: 3, globalDaily: 5 });
    const harness = wallHarness();
    const codes: number[] = [];
    let last: Response | undefined;
    for (let call = 0; call < 4; call += 1) {
      last = await harness.post("video", await imageForm());
      codes.push(last.status);
    }
    expect(codes).toEqual([202, 202, 202, 429]);
    const body = (await last?.json()) as {
      error: { code: string; retryAfterSeconds: number };
    };
    expect(body.error.code).toBe("rate_limited");
    expect(body.error.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("answers 503 not_configured without a key, saying so, and counts nothing", async () => {
    const limiter = countingLimiter();
    const harness = wallHarness({
      env: REAL,
      wall: { limiters: { ...createWallLimiters(() => 0), video: limiter } },
    });
    const response = await harness.post("video", await imageForm());
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: {
        code: "not_configured",
        message: "The promo video is not set up on this server.",
      },
    });
    expect(limiter.count()).toBe(0);
  });

  it("answers 400 for an image above 2048 px before calling the service", async () => {
    const { harness, image } = setup();
    const response = await harness.post(
      "video",
      formOf({ image: await plainPng(2049, 10, [1, 2, 3]) }),
    );
    expect(response.status).toBe(400);
    expect(image.seen).toHaveLength(0);
  });

  it("submits one job with the prompt, one image url, eight seconds at 720p and no sound, and answers its id", async () => {
    const { harness, image } = setup();
    const response = await harness.post("video", await imageForm());
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ jobId: REQUEST_ID });
    const [submitted] = image.to(VIDEO_PATH);
    expect(submitted?.body).toEqual({
      prompt: videoPrompt(FULL_FOREGROUND),
      image_url: "https://cdn.example/crop.png",
      duration: 8,
      resolution: "720p",
      generate_audio: false,
    });
    expect(image.to(VIDEO_PATH)).toHaveLength(1);
    // The start does not wait for the job.
    expect(image.to("/status")).toHaveLength(0);
    expect(image.to("/cancel")).toHaveLength(0);
  });

  it("names only what the foreground part says the image shows", async () => {
    const { harness, image } = setup();
    const form = await imageForm();
    form.append(
      "foreground",
      JSON.stringify({ mannequin: false, table: true }),
    );
    expect((await harness.post("video", form)).status).toBe(202);
    const [submitted] = image.to(VIDEO_PATH);
    const body = submitted?.body as Record<string, unknown>;
    expect(body["prompt"]).toBe(videoPrompt({ mannequin: false, table: true }));
    expect(body["prompt"]).not.toMatch(/mannequin/);
  });

  it("answers 400 for a foreground part that is not JSON, has the wrong shape, or occurs twice", async () => {
    const harness = wallHarness();
    const bad = async (...parts: string[]) => {
      const form = await imageForm();
      for (const part of parts) form.append("foreground", part);
      return harness.post("video", form);
    };
    for (const response of [
      await bad("not json"),
      await bad(JSON.stringify({ mannequin: true })),
      await bad(JSON.stringify({ mannequin: "yes", table: true })),
      await bad("{}", "{}"),
    ]) {
      expect(response.status).toBe(400);
      expect(await codeOf(response)).toBe("invalid_input");
    }
  });

  it("submits nothing when the browser has already gone away", async () => {
    const { harness, image } = setup();
    const response = await harness.app.request("/api/wall/video", {
      method: "POST",
      headers: { Cookie: `vm_access=${TEST_TOKEN}` },
      body: await imageForm(),
      signal: AbortSignal.abort(),
    });
    expect(response.status).toBe(502);
    expect(image.to(VIDEO_PATH)).toHaveLength(0);
  });

  it("answers 502 model_failed when the submission is refused, and does not retry", async () => {
    const image = fakeImageService({ result: CLIP, media: "video" });
    const failing = {
      ...image.client,
      submit: () => Promise.reject(new Error("refused")),
    };
    const harness = wallHarness({
      env: REAL,
      wall: { higgsfield: failing },
    });
    const response = await harness.post("video", await imageForm());
    expect(response.status).toBe(502);
    expect(await codeOf(response)).toBe("model_failed");
  });

  it("answers 504 model_timeout when the submission does not answer", async () => {
    const image = fakeImageService({ result: CLIP, media: "video" });
    const silent = {
      ...image.client,
      submit: () =>
        Promise.reject(
          new HiggsfieldError("Higgsfield did not answer within 30 s.", {
            kind: "network",
          }),
        ),
    };
    const harness = wallHarness({ env: REAL, wall: { higgsfield: silent } });
    const response = await harness.post("video", await imageForm());
    expect(response.status).toBe(504);
    expect(await codeOf(response)).toBe("model_timeout");
  });

  it("answers 502 model_failed when the upload fails, and submits nothing", async () => {
    const image = fakeImageService({ result: CLIP, media: "video" });
    const failing = {
      ...image.client,
      uploadImage: () => Promise.reject(new Error("storage down")),
    };
    const harness = wallHarness({ env: REAL, wall: { higgsfield: failing } });
    const response = await harness.post("video", await imageForm());
    expect(response.status).toBe(502);
    expect(await codeOf(response)).toBe("model_failed");
    expect(image.to(VIDEO_PATH)).toHaveLength(0);
  });

  it("cancels the job when the browser goes away after the submission", async () => {
    const image = fakeImageService({ result: CLIP, media: "video" });
    const controller = new AbortController();
    const leaving = {
      ...image.client,
      submit: (...args: Parameters<typeof image.client.submit>) =>
        image.client.submit(...args).then((submitted) => {
          controller.abort();
          return submitted;
        }),
    };
    const harness = wallHarness({ env: REAL, wall: { higgsfield: leaving } });
    await harness.app.request("/api/wall/video", {
      method: "POST",
      headers: { Cookie: `vm_access=${TEST_TOKEN}` },
      body: await imageForm(),
      signal: controller.signal,
    });
    expect(image.to(VIDEO_PATH)).toHaveLength(1);
    const cancels = image.to("/cancel");
    expect(cancels).toHaveLength(1);
    expect(cancels[0]?.url).toContain(`/requests/${REQUEST_ID}/cancel`);
  });

  it("reports route, outcome, model and request id in the log line", async () => {
    const entries: WallLogEntry[] = [];
    const { harness } = setup({}, { onResult: (entry) => entries.push(entry) });
    await harness.post("video", await imageForm());
    expect(entries).toEqual([
      {
        route: "video",
        outcome: "ok",
        durationMs: 0,
        model: "seedance-2.5-720p",
        requestId: REQUEST_ID,
      },
    ]);
  });
});

describe("GET /api/wall/video/:jobId", () => {
  it("answers 401 without the cookie", async () => {
    const response = await job(wallHarness(), "GET", REQUEST_ID, null);
    expect(response.status).toBe(401);
    expect(await codeOf(response)).toBe("unauthorized");
  });

  it("answers 400 for an id that is not of the UUID shape, with no upstream call", async () => {
    const { harness, image } = setup();
    for (const id of ["req-1", "not-a-uuid", "..%2Fadmin", "0".repeat(36)]) {
      const response = await job(harness, "GET", id);
      expect(response.status).toBe(400);
      expect(await codeOf(response)).toBe("invalid_input");
    }
    expect(image.seen).toHaveLength(0);
  });

  it("answers 503 not_configured without a key, and counts nothing", async () => {
    const limiter = countingLimiter();
    const harness = wallHarness({
      env: REAL,
      wall: {
        limiters: { ...createWallLimiters(() => 0), videoPoll: limiter },
      },
    });
    const response = await job(harness, "GET", REQUEST_ID);
    expect(response.status).toBe(503);
    expect(await codeOf(response)).toBe("not_configured");
    expect(limiter.count()).toBe(0);
  });

  it("answers 202 pending, uncached, while the job runs", async () => {
    const { harness } = setup({ outcome: "never" });
    const response = await job(harness, "GET", REQUEST_ID);
    expect(response.status).toBe(202);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "pending" });
  });

  it("answers 202 pending when the status cannot be read right now", async () => {
    for (const statusHttp of [503, 429]) {
      const { harness } = setup({ statusHttp });
      const response = await job(harness, "GET", REQUEST_ID);
      expect(response.status).toBe(202);
      expect(await response.json()).toEqual({ status: "pending" });
    }
  });

  it("answers the clip as video/mp4, uncached, once the job is done", async () => {
    const { harness, image } = setup();
    const response = await job(harness, "GET", REQUEST_ID);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("video/mp4");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(CLIP);
    expect(image.to(VIDEO_PATH)).toHaveLength(0);
    expect(image.to("/status")[0]?.url).toContain(
      `/requests/${REQUEST_ID}/status`,
    );
  });

  it("answers 422 content_rejected when the service says nsfw", async () => {
    const { harness } = setup({ outcome: "nsfw" });
    const response = await job(harness, "GET", REQUEST_ID);
    expect(response.status).toBe(422);
    expect(await codeOf(response)).toBe("content_rejected");
  });

  it("answers 429 rate_limited with the wait when videoPoll refuses", async () => {
    const { image } = setup();
    const harness = wallHarness({
      env: REAL,
      wall: {
        higgsfield: image.client,
        limiters: {
          ...createWallLimiters(() => 0),
          videoPoll: refusingLimiter(90),
        },
      },
    });
    const response = await job(harness, "GET", REQUEST_ID);
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("90");
    expect(await response.json()).toMatchObject({
      error: { code: "rate_limited", retryAfterSeconds: 90 },
    });
    expect(image.seen).toHaveLength(0);
  });

  it("answers 502 model_failed when the job failed", async () => {
    const { harness } = setup({ outcome: "failed" });
    const response = await job(harness, "GET", REQUEST_ID);
    expect(response.status).toBe(502);
    expect(await codeOf(response)).toBe("model_failed");
  });

  it("answers 502 model_failed for an unknown id", async () => {
    const { harness } = setup({ statusHttp: 404 });
    const response = await job(harness, "GET", REQUEST_ID);
    expect(response.status).toBe(502);
    expect(await codeOf(response)).toBe("model_failed");
  });

  it("answers 502 for a result on a foreign host", async () => {
    const { harness } = setup({ resultHost: "evil.example" });
    const response = await job(harness, "GET", REQUEST_ID);
    expect(response.status).toBe(502);
    expect(await codeOf(response)).toBe("model_failed");
  });

  it("answers 502 when the result is not an mp4", async () => {
    const { harness } = setup({ resultType: "image/png" });
    const response = await job(harness, "GET", REQUEST_ID);
    expect(response.status).toBe(502);
    expect(await codeOf(response)).toBe("model_failed");
  });

  it("counts against videoPoll, not video: 600 per hour", async () => {
    expect(WALL_LIMITS.videoPoll).toEqual({
      perIpHourly: 600,
      globalDaily: 20_000,
    });
    const poll = countingLimiter();
    const start = countingLimiter();
    const { image } = setup();
    const harness = wallHarness({
      env: REAL,
      wall: {
        higgsfield: image.client,
        limiters: {
          ...createWallLimiters(() => 0),
          video: start,
          videoPoll: poll,
        },
      },
    });
    await job(harness, "GET", REQUEST_ID);
    await job(harness, "GET", REQUEST_ID);
    expect(poll.count()).toBe(2);
    expect(start.count()).toBe(0);
  });

  it("logs a finished clip as videoPoll with the job id, and a pending poll not at all", async () => {
    const pending: WallLogEntry[] = [];
    await job(
      setup({ outcome: "never" }, { onResult: (e) => pending.push(e) }).harness,
      "GET",
      REQUEST_ID,
    );
    expect(pending).toEqual([]);

    const entries: WallLogEntry[] = [];
    await job(
      setup({}, { onResult: (e) => entries.push(e) }).harness,
      "GET",
      REQUEST_ID,
    );
    expect(entries).toEqual([
      {
        route: "videoPoll",
        outcome: "ok",
        durationMs: 0,
        model: "seedance-2.5-720p",
        requestId: REQUEST_ID,
      },
    ]);
  });

  it("logs a failed poll with its error code", async () => {
    const entries: WallLogEntry[] = [];
    const { harness } = setup(
      { outcome: "failed" },
      { onResult: (e) => entries.push(e) },
    );
    await job(harness, "GET", REQUEST_ID);
    expect(entries).toMatchObject([
      { route: "videoPoll", outcome: "model_failed", requestId: REQUEST_ID },
    ]);
  });
});

describe("DELETE /api/wall/video/:jobId", () => {
  it("answers 401 without the cookie", async () => {
    const response = await job(wallHarness(), "DELETE", REQUEST_ID, null);
    expect(response.status).toBe(401);
    expect(await codeOf(response)).toBe("unauthorized");
  });

  it("answers 400 for an id that is not of the UUID shape, with no upstream call", async () => {
    const { harness, image } = setup();
    const response = await job(harness, "DELETE", "req-1");
    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe("invalid_input");
    expect(image.seen).toHaveLength(0);
  });

  it("answers 503 not_configured without a key", async () => {
    const response = await job(
      wallHarness({ env: REAL }),
      "DELETE",
      REQUEST_ID,
    );
    expect(response.status).toBe(503);
    expect(await codeOf(response)).toBe("not_configured");
  });

  it("answers 429 rate_limited with the wait when videoCancel refuses", async () => {
    const { image } = setup();
    const harness = wallHarness({
      env: REAL,
      wall: {
        higgsfield: image.client,
        limiters: {
          ...createWallLimiters(() => 0),
          videoCancel: refusingLimiter(30),
        },
      },
    });
    const response = await job(harness, "DELETE", REQUEST_ID);
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({
      error: { code: "rate_limited", retryAfterSeconds: 30 },
    });
    expect(image.seen).toHaveLength(0);
  });

  it("answers 204 and cancels the job upstream", async () => {
    const { harness, image } = setup();
    const response = await job(harness, "DELETE", REQUEST_ID);
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(image.to("/cancel")[0]?.url).toContain(
      `/requests/${REQUEST_ID}/cancel`,
    );
  });

  it("answers 204 when the job is too late to cancel", async () => {
    const { harness } = setup({ cancelHttp: 400 });
    expect((await job(harness, "DELETE", REQUEST_ID)).status).toBe(204);
  });

  it("answers 204 when Higgsfield cannot be reached", async () => {
    const { harness } = setup({ cancelHttp: 500 });
    expect((await job(harness, "DELETE", REQUEST_ID)).status).toBe(204);
  });

  it("counts against videoCancel, not video: 60 per hour", async () => {
    expect(WALL_LIMITS.videoCancel).toEqual({
      perIpHourly: 60,
      globalDaily: 2000,
    });
    const cancel = countingLimiter();
    const start = countingLimiter();
    const { image } = setup();
    const harness = wallHarness({
      env: REAL,
      wall: {
        higgsfield: image.client,
        limiters: {
          ...createWallLimiters(() => 0),
          video: start,
          videoCancel: cancel,
        },
      },
    });
    await job(harness, "DELETE", REQUEST_ID);
    expect(cancel.count()).toBe(1);
    expect(start.count()).toBe(0);
  });

  it("logs as videoCancel with the job id", async () => {
    const entries: WallLogEntry[] = [];
    const { harness } = setup({}, { onResult: (e) => entries.push(e) });
    await job(harness, "DELETE", REQUEST_ID);
    expect(entries).toEqual([
      {
        route: "videoCancel",
        outcome: "ok",
        durationMs: 0,
        model: "seedance-2.5-720p",
        requestId: REQUEST_ID,
      },
    ]);
  });
});
