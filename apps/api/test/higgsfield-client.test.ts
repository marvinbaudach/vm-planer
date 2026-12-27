import { describe, expect, it } from "vitest";
import { createHiggsfieldClient } from "../src/higgsfield/client.ts";
import { HiggsfieldError } from "../src/higgsfield/errors.ts";
import { fakeFetch, json, resolvesPublic } from "./support/fake-higgsfield.ts";
import type { FakeReply } from "./support/fake-higgsfield.ts";

function setup(replies: readonly FakeReply[]) {
  const { fetch, calls } = fakeFetch(replies);
  const sleeps: number[] = [];
  let clock = 0;
  const client = createHiggsfieldClient({
    apiKey: "id:secret",
    fetch,
    resolveHost: resolvesPublic,
    sleep: (ms, signal) => {
      sleeps.push(ms);
      clock += ms;
      return signal?.aborted === true
        ? Promise.reject(new Error("aborted in sleep"))
        : Promise.resolve();
    },
    now: () => clock,
  });
  return { client, calls, sleeps };
}

const queued = { status: "queued" };
const inProgress = { status: "in_progress" };

async function caught(promise: Promise<unknown>): Promise<HiggsfieldError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HiggsfieldError) return error;
    throw error;
  }
  throw new Error("expected a HiggsfieldError");
}

describe("submit", () => {
  it("posts the body with the key, the idempotency key and the model path", async () => {
    const { client, calls } = setup([
      json({
        status: "queued",
        request_id: "r1",
        status_url: "s",
        cancel_url: "c",
      }),
    ]);
    const result = await client.submit(
      "xai/model",
      { prompt: "p" },
      { idempotencyKey: "k-1" },
    );
    expect(result.request_id).toBe("r1");
    expect(result.correlationId).toBe("corr-1");
    expect(calls[0]).toMatchObject({
      url: "https://api.higgsfield.ai/xai/model",
      method: "POST",
      body: { prompt: "p" },
      headers: {
        authorization: "Key id:secret",
        "content-type": "application/json",
        "idempotency-key": "k-1",
      },
    });
  });

  it("keeps detail text and correlation id of an error", async () => {
    const { client } = setup([
      json(
        { detail: "bad prompt" },
        { status: 422, headers: { "X-Correlation-ID": "c-9" } },
      ),
    ]);
    const error = await caught(client.submit("m", {}, { idempotencyKey: "k" }));
    expect(error).toMatchObject({
      kind: "http",
      status: 422,
      correlationId: "c-9",
    });
    expect(error.message).toContain("bad prompt");
  });

  it("stringifies object details", async () => {
    const { client } = setup([
      json({ detail: [{ loc: ["body"], msg: "required" }] }, { status: 422 }),
    ]);
    const error = await caught(client.submit("m", {}, { idempotencyKey: "k" }));
    expect(error.message).toContain("required");
  });

  it("rejects a body that is not the contract", async () => {
    const { client } = setup([json({ nope: true })]);
    const error = await caught(client.submit("m", {}, { idempotencyKey: "k" }));
    expect(error.kind).toBe("invalid-response");
    expect(error.correlationId).toBe("corr-1");
  });

  it("rejects invalid JSON", async () => {
    const { client } = setup([json("<html>")]);
    expect(
      (await caught(client.submit("m", {}, { idempotencyKey: "k" }))).kind,
    ).toBe("invalid-response");
  });

  it("reports network failures", async () => {
    const { client } = setup([new TypeError("fetch failed")]);
    expect(
      (await caught(client.submit("m", {}, { idempotencyKey: "k" }))).kind,
    ).toBe("network");
  });

  it("exposes Retry-After on 429", async () => {
    const { client } = setup([
      json(
        { detail: "slow down" },
        { status: 429, headers: { "Retry-After": "7" } },
      ),
    ]);
    const error = await caught(client.submit("m", {}, { idempotencyKey: "k" }));
    expect(error).toMatchObject({
      status: 429,
      retryAfterSeconds: 7,
      retryable: true,
    });
  });
});

describe("uploadImage", () => {
  const slot = {
    public_url: "https://cdn.example/p.png",
    upload_url: "https://storage.example/put?sig=1",
    content_type: "image/png",
    upload_headers: { "Content-Type": "image/png", "x-amz-meta": "1" },
  };

  it("PUTs the bytes with exactly the handed-out headers and returns the public url", async () => {
    const { client, calls } = setup([
      json(slot),
      new Response(null, { status: 200 }),
    ]);
    const bytes = new Uint8Array([1, 2, 3]);
    expect(await client.uploadImage(bytes, "image/png")).toBe(slot.public_url);
    expect(calls[0]).toMatchObject({
      url: "https://api.higgsfield.ai/files/generate-upload-url",
      body: { content_type: "image/png" },
    });
    expect(calls[1]?.method).toBe("PUT");
    expect(calls[1]?.url).toBe(slot.upload_url);
    expect(calls[1]?.body).toBe(bytes);
    expect(calls[1]?.headers).toEqual({
      "content-type": "image/png",
      "x-amz-meta": "1",
    });
    expect(calls[1]?.headers).not.toHaveProperty("authorization");
  });

  it("fails when the storage host refuses", async () => {
    const { client } = setup([
      json(slot),
      new Response("denied", { status: 403 }),
    ]);
    expect(
      await caught(client.uploadImage(new Uint8Array(1), "image/png")),
    ).toMatchObject({
      kind: "http",
      status: 403,
    });
  });
});

describe("cancel", () => {
  it("maps 202 to accepted and 400 to too-late", async () => {
    const { client, calls } = setup([
      new Response(null, { status: 202 }),
      json({ detail: "already started" }, { status: 400 }),
    ]);
    expect(await client.cancel("r1")).toBe("accepted");
    expect(await client.cancel("r2")).toBe("too-late");
    expect(calls[0]).toMatchObject({
      url: "https://api.higgsfield.ai/requests/r1/cancel",
      method: "POST",
    });
  });

  it("throws on other statuses", async () => {
    const { client } = setup([json({ detail: "nope" }, { status: 404 })]);
    expect((await caught(client.cancel("r1"))).status).toBe(404);
  });
});

describe("waitForResult", () => {
  it("polls with a growing pause until completed", async () => {
    const { client, sleeps, calls } = setup([
      json(queued),
      json(inProgress),
      json({
        status: "completed",
        images: [{ url: "https://img.example/a.png" }],
      }),
    ]);
    const result = await client.waitForResult("r1", { pollIntervalMs: 1000 });
    expect(result).toEqual({
      status: "completed",
      requestId: "r1",
      imageUrls: ["https://img.example/a.png"],
    });
    expect(sleeps).toEqual([1000, 1500]);
    expect(calls[0]?.url).toBe("https://api.higgsfield.ai/requests/r1/status");
  });

  it("returns failed with the error text", async () => {
    const { client } = setup([
      json({ status: "failed", error: "model crashed" }),
    ]);
    expect(await client.waitForResult("r1")).toEqual({
      status: "failed",
      requestId: "r1",
      error: "model crashed",
    });
  });

  it("returns nsfw and canceled as results", async () => {
    const { client } = setup([
      json({ status: "nsfw" }),
      json({ status: "canceled" }),
    ]);
    expect((await client.waitForResult("r1")).status).toBe("nsfw");
    expect((await client.waitForResult("r2")).status).toBe("canceled");
  });

  it("retries network errors and 5xx, then succeeds", async () => {
    const { client } = setup([
      new TypeError("reset"),
      json({ detail: "bad gateway" }, { status: 502 }),
      json({
        status: "completed",
        images: [{ url: "https://img.example/a.png" }],
      }),
    ]);
    expect((await client.waitForResult("r1")).status).toBe("completed");
  });

  it("honours Retry-After on 429", async () => {
    const { client, sleeps } = setup([
      json(
        { detail: "slow" },
        { status: 429, headers: { "Retry-After": "9" } },
      ),
      json({ status: "failed" }),
    ]);
    await client.waitForResult("r1", { pollIntervalMs: 1000 });
    expect(sleeps).toEqual([9000]);
  });

  it("gives up after too many consecutive failures", async () => {
    const { client } = setup([
      new TypeError("a"),
      new TypeError("b"),
      new TypeError("c"),
    ]);
    const error = await caught(
      client.waitForResult("r1", { maxConsecutiveFailures: 2 }),
    );
    expect(error.kind).toBe("network");
  });

  it("does not retry client errors", async () => {
    const { client, calls } = setup([
      json({ detail: "unknown request" }, { status: 404 }),
    ]);
    expect((await caught(client.waitForResult("r1"))).status).toBe(404);
    expect(calls).toHaveLength(1);
  });

  it("fails on invalid JSON without retrying", async () => {
    const { client, calls } = setup([json("not json")]);
    expect((await caught(client.waitForResult("r1"))).kind).toBe(
      "invalid-response",
    );
    expect(calls).toHaveLength(1);
  });

  it("takes the clip of a completed video answer", async () => {
    const { client } = setup([
      json({
        status: "completed",
        video: { url: "https://video.example/clip.mp4" },
      }),
    ]);
    expect(await client.waitForResult("r1")).toEqual({
      status: "completed",
      requestId: "r1",
      imageUrls: ["https://video.example/clip.mp4"],
    });
  });

  it("prefers the images when an answer holds both", async () => {
    const { client } = setup([
      json({
        status: "completed",
        images: [{ url: "https://img.example/a.png" }],
        video: { url: "https://video.example/clip.mp4" },
      }),
    ]);
    expect(await client.waitForResult("r1")).toMatchObject({
      imageUrls: ["https://img.example/a.png"],
    });
  });

  it("rejects completed without images or video", async () => {
    const { client } = setup([json({ status: "completed" })]);
    expect((await caught(client.waitForResult("r1"))).kind).toBe(
      "invalid-response",
    );
  });

  it("rejects a video that is not a url", async () => {
    const { client } = setup([
      json({ status: "completed", video: { url: "nope" } }),
    ]);
    expect((await caught(client.waitForResult("r1"))).kind).toBe(
      "invalid-response",
    );
  });

  it("rejects completed without images", async () => {
    const { client } = setup([json({ status: "completed", images: [] })]);
    expect((await caught(client.waitForResult("r1"))).kind).toBe(
      "invalid-response",
    );
  });

  it("times out at the deadline", async () => {
    const { client } = setup([
      json(queued),
      json(queued),
      json(queued),
      json(queued),
    ]);
    const error = await caught(
      client.waitForResult("r1", { deadlineMs: 2500, pollIntervalMs: 1000 }),
    );
    expect(error.kind).toBe("timeout");
  });

  it("stops when the signal is already aborted", async () => {
    const { client, calls } = setup([json(queued)]);
    const controller = new AbortController();
    controller.abort();
    expect(
      (await caught(client.waitForResult("r1", { signal: controller.signal })))
        .kind,
    ).toBe("aborted");
    expect(calls).toHaveLength(0);
  });

  it("stops when aborted between polls", async () => {
    const controller = new AbortController();
    const { client } = setup([
      () => {
        controller.abort();
        return json(queued);
      },
    ]);
    expect(
      (await caught(client.waitForResult("r1", { signal: controller.signal })))
        .kind,
    ).toBe("aborted");
  });
});
