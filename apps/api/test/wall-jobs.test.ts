import { describe, expect, it } from "vitest";
import type { WallLogEntry } from "../src/routes/wall.ts";
import {
  RENDER_MODEL,
  WALL_LIMITS,
  type WallRoute,
} from "../src/wall/config.ts";
import { planRender } from "../src/wall/render.ts";
import { FAKE_RENDER_JOB_ID } from "../src/wall/fake-job.ts";
import { createWallLimiters } from "../src/wall/limiters.ts";
import {
  fakeImageService,
  REQUEST_ID,
  type FakeImageServiceOptions,
} from "./support/fake-image-service.ts";
import { formOf, gradientPng, plainPng, rgba } from "./support/images.ts";
import { TEST_TOKEN } from "./support/env.ts";
import { collect, runJob, type JobRoute } from "./support/wall-job.ts";
import {
  countingLimiter,
  refusingLimiter,
  wallHarness,
  type WallHarness,
} from "./support/wall.ts";
import {
  CROP,
  LIGHT,
  REAL,
  REGION,
  RESULT_COLOUR,
  codeOf,
  renderForm,
} from "./support/wall-render.ts";

const PHOTO_SIZE = { width: 1200, height: 800 };
const CLEAR_PATH = "/xai/grok-imagine-image-2.0";
const RENDER_PATH = "/marketing-studio/image";

type Kind = {
  readonly route: JobRoute;
  readonly path: string;
  readonly form: () => Promise<FormData>;
  readonly notConfigured: string;
};

const clearForm = async (): Promise<FormData> =>
  formOf({
    photo: await gradientPng(PHOTO_SIZE.width, PHOTO_SIZE.height),
    region: JSON.stringify(REGION),
    detected: "[]",
  });

const KINDS: readonly Kind[] = [
  {
    route: "render",
    path: RENDER_PATH,
    form: () => renderForm(),
    notConfigured: "Rendering is not set up on this server.",
  },
  {
    route: "clear",
    path: CLEAR_PATH,
    form: clearForm,
    notConfigured: "Clearing is not set up on this server.",
  },
];

async function setup(
  kind: Kind,
  service: Partial<FakeImageServiceOptions> = {},
  extra: { onResult?: (entry: WallLogEntry) => void } = {},
) {
  const image = fakeImageService({
    result: await plainPng(CROP.width, CROP.height, RESULT_COLOUR),
    ...service,
  });
  const overrides = { downloadOptions: image.downloadOptions };
  const harness = wallHarness({
    env: REAL,
    wall: {
      higgsfield: image.client,
      newIdempotencyKey: () => "key-1",
      [kind.route]: overrides,
    },
    ...(extra.onResult === undefined ? {} : { onWallResult: extra.onResult }),
  });
  return { image, harness };
}

type Verb = "GET" | "DELETE";

function job(
  harness: WallHarness,
  kind: Kind,
  method: Verb,
  jobId: string,
  cookie: string | null = `vm_access=${TEST_TOKEN}`,
): Promise<Response> {
  return Promise.resolve(
    harness.app.request(`/api/wall/${kind.route}/${jobId}`, {
      method,
      headers: cookie === null ? {} : { Cookie: cookie },
    }),
  );
}

describe.each(KINDS)("the $route job routes", (kind) => {
  const submits = (image: { to: (suffix: string) => unknown[] }) =>
    image.to(kind.path).length;

  it("answers the start with 202 and the job id, and submits one job", async () => {
    const { harness, image } = await setup(kind);
    const response = await harness.post(kind.route, await kind.form());
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ jobId: REQUEST_ID });
    expect(submits(image)).toBe(1);
    expect(image.to("/status")).toHaveLength(0);
  });

  it("counts the start once against the paid limit, and neither the status nor the result", async () => {
    const paid = countingLimiter();
    const image = fakeImageService({
      result: await plainPng(CROP.width, CROP.height, RESULT_COLOUR),
    });
    const harness = wallHarness({
      env: REAL,
      wall: {
        higgsfield: image.client,
        [kind.route]: { downloadOptions: image.downloadOptions },
        limiters: { ...createWallLimiters(() => 0), [kind.route]: paid },
      },
    });
    const form = await kind.form();
    const started = await harness.post(kind.route, form);
    const { jobId } = (await started.json()) as { jobId: string };
    await job(harness, kind, "GET", jobId);
    await collect(harness, kind.route, jobId, form);
    await job(harness, kind, "DELETE", jobId);
    expect(paid.count()).toBe(1);
  });

  it("answers the status 200 ready when the job is done, 202 pending when it is not", async () => {
    const done = await setup(kind);
    const ready = await job(done.harness, kind, "GET", REQUEST_ID);
    expect(ready.status).toBe(200);
    expect(ready.headers.get("Cache-Control")).toBe("no-store");
    expect(await ready.json()).toEqual({ status: "ready" });

    const running = await setup(kind, { outcome: "never" });
    const pending = await job(running.harness, kind, "GET", REQUEST_ID);
    expect(pending.status).toBe(202);
    expect(pending.headers.get("Cache-Control")).toBe("no-store");
    expect(await pending.json()).toEqual({ status: "pending" });
  });

  it("answers the status 202 pending when the status cannot be read right now", async () => {
    for (const statusHttp of [503, 429]) {
      const { harness } = await setup(kind, { statusHttp });
      const response = await job(harness, kind, "GET", REQUEST_ID);
      expect(response.status).toBe(202);
    }
  });

  it("answers the status with the job's failure: nsfw 422, failed 502", async () => {
    const nsfw = await setup(kind, { outcome: "nsfw" });
    const rejected = await job(nsfw.harness, kind, "GET", REQUEST_ID);
    expect(rejected.status).toBe(422);
    expect(await codeOf(rejected)).toBe("content_rejected");
    const failed = await setup(kind, { outcome: "failed" });
    const response = await job(failed.harness, kind, "GET", REQUEST_ID);
    expect(response.status).toBe(502);
    expect(await codeOf(response)).toBe("model_failed");
  });

  it("answers the result 202 pending while the job runs, with nothing submitted", async () => {
    const { harness, image } = await setup(kind, { outcome: "never" });
    const response = await collect(
      harness,
      kind.route,
      REQUEST_ID,
      await kind.form(),
    );
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ status: "pending" });
    expect(submits(image)).toBe(0);
    expect(image.to("/result.png")).toHaveLength(0);
  });

  it("answers the same PNG when the result is collected twice, and submits nothing", async () => {
    const { harness, image } = await setup(kind);
    const form = await kind.form();
    const started = await harness.post(kind.route, form);
    const { jobId } = (await started.json()) as { jobId: string };
    const first = await collect(harness, kind.route, jobId, form);
    const second = await collect(harness, kind.route, jobId, form);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(first.headers.get("Content-Type")).toBe("image/png");
    expect(first.headers.get("Cache-Control")).toBe("no-store");
    const one = new Uint8Array(await first.arrayBuffer());
    const two = new Uint8Array(await second.arrayBuffer());
    expect(two).toEqual(one);
    const out = await rgba(one);
    expect([out.width, out.height]).toEqual([
      PHOTO_SIZE.width,
      PHOTO_SIZE.height,
    ]);
    expect(submits(image)).toBe(1);
  });

  it("answers 502 model_failed when the id is not one of the service's", async () => {
    const { harness } = await setup(kind, { statusHttp: 404 });
    const response = await collect(
      harness,
      kind.route,
      REQUEST_ID,
      await kind.form(),
    );
    expect(response.status).toBe(502);
    expect(await codeOf(response)).toBe("model_failed");
  });

  /** Starts the job with a request whose signal aborts right after `step` has resolved. */
  const startAbortingAfter = async (step: "upload" | "submit") => {
    const image = fakeImageService({
      result: await plainPng(CROP.width, CROP.height, RESULT_COLOUR),
    });
    const controller = new AbortController();
    const { client } = image;
    const leaving =
      step === "upload"
        ? {
            ...client,
            uploadImage: (...args: Parameters<typeof client.uploadImage>) =>
              client.uploadImage(...args).then((url) => {
                controller.abort();
                return url;
              }),
          }
        : {
            ...client,
            submit: (...args: Parameters<typeof client.submit>) =>
              client.submit(...args).then((submitted) => {
                controller.abort();
                return submitted;
              }),
          };
    const harness = wallHarness({
      env: REAL,
      wall: { higgsfield: leaving },
    });
    await harness.app.request(`/api/wall/${kind.route}`, {
      method: "POST",
      headers: { Cookie: `vm_access=${TEST_TOKEN}` },
      body: await kind.form(),
      signal: controller.signal,
    });
    return image;
  };

  it("cancels the job when the browser goes away after the submission", async () => {
    const image = await startAbortingAfter("submit");
    expect(submits(image)).toBe(1);
    const cancels = image.to("/cancel");
    expect(cancels).toHaveLength(1);
    expect(cancels[0]?.url).toContain(`/requests/${REQUEST_ID}/cancel`);
  });

  it("submits nothing when the browser goes away during the upload", async () => {
    const image = await startAbortingAfter("upload");
    expect(image.to("/put").length).toBeGreaterThan(0);
    expect(submits(image)).toBe(0);
    expect(image.to("/cancel")).toHaveLength(0);
  });

  it("answers 400 for an id that is not a GUID, calling nothing", async () => {
    const { harness, image } = await setup(kind);
    for (const method of ["GET", "DELETE"] as const) {
      const response = await job(harness, kind, method, "not-a-guid");
      expect(response.status).toBe(400);
      expect(await codeOf(response)).toBe("invalid_input");
    }
    const result = await collect(
      harness,
      kind.route,
      "not-a-guid",
      await kind.form(),
    );
    expect(result.status).toBe(400);
    expect(image.seen).toHaveLength(0);
  });

  it("answers the cancel 204 whatever Higgsfield says, and asks it to cancel", async () => {
    for (const cancelHttp of [202, 400, 500]) {
      const { harness, image } = await setup(kind, { cancelHttp });
      const response = await job(harness, kind, "DELETE", REQUEST_ID);
      expect(response.status).toBe(204);
      expect(image.to("/cancel")[0]?.url).toContain(
        `/requests/${REQUEST_ID}/cancel`,
      );
    }
  });

  it("answers 401 without the cookie on every route, calling nothing", async () => {
    const { harness, image } = await setup(kind);
    for (const method of ["GET", "DELETE"] as const) {
      const response = await job(harness, kind, method, REQUEST_ID, null);
      expect(response.status).toBe(401);
    }
    const result = await collect(
      harness,
      kind.route,
      REQUEST_ID,
      await kind.form(),
      { cookie: null },
    );
    expect(result.status).toBe(401);
    expect(image.seen).toHaveLength(0);
  });

  it("answers 503 not_configured on every route of the job without a Higgsfield client, counting nothing", async () => {
    const poll = countingLimiter();
    const harness = wallHarness({
      env: REAL,
      wall: {
        limiters: {
          ...createWallLimiters(() => 0),
          [`${kind.route}Poll` as WallRoute]: poll,
        },
      },
    });
    const form = await kind.form();
    const responses = [
      await job(harness, kind, "GET", REQUEST_ID),
      await job(harness, kind, "DELETE", REQUEST_ID),
      await collect(harness, kind.route, REQUEST_ID, form),
    ];
    expect(responses.map((response) => response.status)).toEqual([
      503, 503, 503,
    ]);
    expect(await responses[0]?.json()).toMatchObject({
      error: { code: "not_configured", message: kind.notConfigured },
    });
    expect(poll.count()).toBe(0);
  });

  it("answers 429 with the wait when a limiter refuses, before calling the service", async () => {
    for (const suffix of ["Poll", "Result", "Cancel"] as const) {
      const image = fakeImageService({
        result: await plainPng(10, 10, [0, 0, 0]),
      });
      const harness = wallHarness({
        env: REAL,
        wall: {
          higgsfield: image.client,
          limiters: {
            ...createWallLimiters(() => 0),
            [`${kind.route}${suffix}` as WallRoute]: refusingLimiter(600),
          },
        },
      });
      const response =
        suffix === "Result"
          ? await collect(harness, kind.route, REQUEST_ID, await kind.form())
          : await job(
              harness,
              kind,
              suffix === "Poll" ? "GET" : "DELETE",
              REQUEST_ID,
            );
      expect(response.status).toBe(429);
      expect(await response.json()).toMatchObject({
        error: { code: "rate_limited", retryAfterSeconds: 600 },
      });
      expect(image.seen).toHaveLength(0);
    }
  });

  it("keeps the unpaid limits of the contract", () => {
    expect(WALL_LIMITS[`${kind.route}Poll` as WallRoute]).toEqual({
      perIpHourly: 600,
      globalDaily: 20_000,
    });
    for (const suffix of ["Result", "Cancel"]) {
      expect(WALL_LIMITS[`${kind.route}${suffix}` as WallRoute]).toEqual({
        perIpHourly: 60,
        globalDaily: 2000,
      });
    }
  });

  it("logs a pending poll not at all, and every other call with the job id", async () => {
    const entries: WallLogEntry[] = [];
    const running = await setup(
      kind,
      { outcome: "never" },
      { onResult: (entry) => entries.push(entry) },
    );
    await job(running.harness, kind, "GET", REQUEST_ID);
    expect(entries).toHaveLength(0);

    const done = await setup(
      kind,
      {},
      { onResult: (entry) => entries.push(entry) },
    );
    await job(done.harness, kind, "GET", REQUEST_ID);
    await job(done.harness, kind, "DELETE", REQUEST_ID);
    expect(entries.map((entry) => [entry.route, entry.outcome])).toEqual([
      [`${kind.route}Poll`, "ok"],
      [`${kind.route}Cancel`, "ok"],
    ]);
    expect(entries.map((entry) => entry.requestId)).toEqual([
      REQUEST_ID,
      REQUEST_ID,
    ]);
  });
});

describe("the render job routes with the fake provider", () => {
  const harnessWith = async () => {
    const image = fakeImageService({
      result: await plainPng(10, 10, [0, 0, 0]),
    });
    return {
      image,
      harness: wallHarness({ wall: { higgsfield: image.client } }),
    };
  };

  it("answers the start with the fixed job id, the status ready and the sketch pasted in, calling no service", async () => {
    const { harness, image } = await harnessWith();
    const form = await renderForm({
      photo: await gradientPng(PHOTO_SIZE.width, PHOTO_SIZE.height),
    });
    const started = await harness.post("render", form);
    expect(started.status).toBe(202);
    expect(await started.json()).toEqual({ jobId: FAKE_RENDER_JOB_ID });

    const status = await harness.app.request(
      `/api/wall/render/${FAKE_RENDER_JOB_ID}`,
      { headers: { Cookie: `vm_access=${TEST_TOKEN}` } },
    );
    expect(status.status).toBe(200);
    expect(await status.json()).toEqual({ status: "ready" });

    const result = await runJob(harness, "render", form);
    expect(result.status).toBe(200);
    expect(result.headers.get("Content-Type")).toBe("image/png");
    expect(image.seen).toHaveLength(0);
  });

  it("answers the cancel 204 and any well-formed id the same way, calling no service", async () => {
    const { harness, image } = await harnessWith();
    const response = await harness.app.request(
      `/api/wall/render/${REQUEST_ID}`,
      { method: "DELETE", headers: { Cookie: `vm_access=${TEST_TOKEN}` } },
    );
    expect(response.status).toBe(204);
    expect(image.seen).toHaveLength(0);
  });

  it("does not fake a clear: without a Higgsfield client every clear route answers not_configured", async () => {
    const harness = wallHarness();
    const response = await harness.app.request(
      `/api/wall/clear/${REQUEST_ID}`,
      { headers: { Cookie: `vm_access=${TEST_TOKEN}` } },
    );
    expect(response.status).toBe(503);
  });
});

describe("the clear result's detected part", () => {
  const clearKind = KINDS[1] as Kind;

  /** The result form the page sends, with `detected` as given (absent when `undefined`). */
  async function resultWith(detected: string | undefined): Promise<FormData> {
    const form = new FormData();
    form.append(
      "photo",
      new Blob([await gradientPng(PHOTO_SIZE.width, PHOTO_SIZE.height)]),
      "photo.png",
    );
    form.append("region", JSON.stringify(REGION));
    if (detected !== undefined) form.append("detected", detected);
    return form;
  }

  it("answers the same bytes without the part as with an empty list", async () => {
    const { harness } = await setup(clearKind);
    const absent = await harness.postTo(
      `clear/${REQUEST_ID}/result`,
      await resultWith(undefined),
    );
    const empty = await harness.postTo(
      `clear/${REQUEST_ID}/result`,
      await resultWith("[]"),
    );
    expect([absent.status, empty.status]).toEqual([200, 200]);
    expect(Buffer.from(await absent.arrayBuffer())).toEqual(
      Buffer.from(await empty.arrayBuffer()),
    );
  });

  it("answers 400 invalid_input for a part that is not JSON or not a valid list", async () => {
    const { harness, image } = await setup(clearKind);
    for (const detected of [
      "not json",
      '{"type":"rail"}',
      '[{"type":"rail","x":0.1,"width":0.2,"keep":true,"empty":"yes"}]',
      '[{"type":"rail","x":0.1,"width":0.2,"keep":true,"y":2}]',
    ]) {
      const response = await harness.postTo(
        `clear/${REQUEST_ID}/result`,
        await resultWith(detected),
      );
      expect(response.status).toBe(400);
      expect(await codeOf(response)).toBe("invalid_input");
    }
    expect(image.to("/result.png")).toHaveLength(0);
  });
});

describe("the render's two halves", () => {
  it("take the same crop: what the start uploads is the rectangle the collect lays the result onto", async () => {
    // A frame near the photo's left border, where the crop snaps to the border.
    const region = { x: 0.03, y: 0.375, width: 0.25, height: 0.25 };
    const photo = await gradientPng(PHOTO_SIZE.width, PHOTO_SIZE.height);
    const { cropRect } = await planRender(photo, region, RENDER_MODEL);
    expect(cropRect.left).toBe(0);
    const { harness, image } = await setup(KINDS[0] as Kind, {
      result: await plainPng(cropRect.width, cropRect.height, RESULT_COLOUR),
    });
    const form = await renderForm({
      photo,
      spec: { region, light: LIGHT, refs: [] },
    });
    const response = await runJob(harness, "render", form);
    expect(response.status).toBe(200);
    const crops = await Promise.all(
      image.to("/put").map((put) => rgba(put.body as Uint8Array)),
    );
    expect(crops.map((crop) => [crop.width, crop.height])).toEqual([
      [cropRect.width, cropRect.height],
      [cropRect.width, cropRect.height],
    ]);
    const out = await rgba(new Uint8Array(await response.arrayBuffer()));
    const inside = (cropRect.top + 20) * out.width + 10;
    expect([...out.data.subarray(inside * 4, inside * 4 + 3)]).toEqual([
      ...RESULT_COLOUR,
    ]);
  });
});
