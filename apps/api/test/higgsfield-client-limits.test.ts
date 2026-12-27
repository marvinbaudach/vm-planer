import { describe, expect, it } from "vitest";
import { createHiggsfieldClient } from "../src/higgsfield/client.ts";
import {
  HiggsfieldConfigError,
  HiggsfieldError,
  MAX_UPSTREAM_TEXT_CHARS,
} from "../src/higgsfield/errors.ts";
import {
  fakeFetch,
  hangUntilAborted,
  json,
  resolvesPublic,
  stalledBody,
} from "./support/fake-higgsfield.ts";
import type { FakeReply } from "./support/fake-higgsfield.ts";

const SHORT_MS = 20;
const SECRET = "hf-secret-key";

function setup(
  replies: readonly FakeReply[],
  overrides: { requestTimeoutMs?: number; uploadTimeoutMs?: number } = {},
) {
  const { fetch, calls } = fakeFetch(replies);
  const client = createHiggsfieldClient({
    apiKey: SECRET,
    fetch,
    resolveHost: resolvesPublic,
    sleep: () => Promise.resolve(),
    requestTimeoutMs: SHORT_MS,
    ...overrides,
  });
  return { client, calls };
}

async function caught(promise: Promise<unknown>): Promise<HiggsfieldError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HiggsfieldError) return error;
    throw error;
  }
  throw new Error("expected a HiggsfieldError");
}

const slot = {
  public_url: "https://cdn.example/p.png",
  upload_url: "https://storage.example/put",
  upload_headers: {},
};
const queued = { status: "queued" };

describe("timeouts and abort (A2)", () => {
  it("bounds a hung status request and retries it", async () => {
    const { client, calls } = setup([
      hangUntilAborted,
      json({ status: "completed", images: [{ url: "https://i/x.png" }] }),
    ]);
    const result = await client.waitForResult("r1");
    expect(result.status).toBe("completed");
    expect(calls).toHaveLength(2);
  });

  it("reports a persistent hang as a network error that names the timeout", async () => {
    const { client } = setup([hangUntilAborted]);
    const error = await caught(
      client.waitForResult("r1", { maxConsecutiveFailures: 0 }),
    );
    expect(error.kind).toBe("network");
    expect(error.message).toMatch(/did not answer within/);
  });

  it("does not let a hung status request outlive the deadline", async () => {
    const { client } = setup([hangUntilAborted], { requestTimeoutMs: 30_000 });
    const started = Date.now();
    const error = await caught(client.waitForResult("r1", { deadlineMs: 60 }));
    expect(error.kind).toBe("timeout");
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("treats a body that stalls after the headers like a hung request", async () => {
    const { client } = setup([stalledBody]);
    const error = await caught(
      client.waitForResult("r1", { maxConsecutiveFailures: 0 }),
    );
    expect(error.kind).toBe("network");
  });

  it("aborts a submission that is in flight", async () => {
    const { client } = setup([hangUntilAborted], { requestTimeoutMs: 30_000 });
    const controller = new AbortController();
    setTimeout(() => {
      controller.abort();
    }, SHORT_MS);
    const error = await caught(
      client.submit(
        "m",
        {},
        { idempotencyKey: "k", signal: controller.signal },
      ),
    );
    expect(error.kind).toBe("aborted");
  });

  it("times out a submission", async () => {
    const { client } = setup([hangUntilAborted]);
    const error = await caught(client.submit("m", {}, { idempotencyKey: "k" }));
    expect(error.kind).toBe("network");
  });

  it("aborts an upload that is in flight, in either request", async () => {
    const controller = new AbortController();
    const { client, calls } = setup([json(slot), hangUntilAborted], {
      uploadTimeoutMs: 30_000,
    });
    setTimeout(() => {
      controller.abort();
    }, SHORT_MS);
    const error = await caught(
      client.uploadImage(new Uint8Array([1]), "image/png", controller.signal),
    );
    expect(error.kind).toBe("aborted");
    expect(calls).toHaveLength(2);
  });

  it("times out the storage PUT with its own limit", async () => {
    const { client } = setup([json(slot), hangUntilAborted], {
      uploadTimeoutMs: SHORT_MS,
      requestTimeoutMs: 30_000,
    });
    const error = await caught(
      client.uploadImage(new Uint8Array([1]), "image/png"),
    );
    expect(error.kind).toBe("network");
    expect(error.message).toMatch(/did not answer/);
  });

  it("still cancels after the caller's signal has aborted", async () => {
    const controller = new AbortController();
    const { client, calls } = setup([
      () => {
        controller.abort();
        return json(queued);
      },
      new Response(null, { status: 202 }),
    ]);
    const waited = await caught(
      client.waitForResult("r1", { signal: controller.signal }),
    );
    expect(waited.kind).toBe("aborted");
    expect(await client.cancel("r1")).toBe("accepted");
    expect(calls).toHaveLength(2);
  });

  it("bounds a cancel that hangs", async () => {
    const { client } = setup([hangUntilAborted]);
    const error = await caught(client.cancel("r1"));
    expect(error.kind).toBe("network");
  });
});

describe("the API key (B3)", () => {
  const fails = (apiKey: string): HiggsfieldConfigError => {
    try {
      createHiggsfieldClient({ apiKey });
    } catch (error) {
      if (error instanceof HiggsfieldConfigError) return error;
      throw error;
    }
    throw new Error("expected a HiggsfieldConfigError");
  };

  it.each([
    ["a trailing newline", `${SECRET}\n`],
    ["an inner space", "Key abc"],
    ["a non-ASCII character", "schlüssel"],
    ["nothing", ""],
  ])("refuses %s without echoing the value", (_what, apiKey) => {
    const error = fails(apiKey);
    expect(error.message).not.toContain(apiKey.trim() || "\u0000");
    expect(error.message).toMatch(/API key/);
  });

  it("accepts the usual id:secret shape and keeps the wire format", async () => {
    const { fetch, calls } = fakeFetch([
      json({ status: "queued", request_id: "r" }),
    ]);
    const client = createHiggsfieldClient({ apiKey: "id:secret", fetch });
    await client.submit("m", {}, { idempotencyKey: "k" });
    expect(calls[0]?.headers.authorization).toBe("Key id:secret");
  });

  it("never attaches a header-validation TypeError as the cause", async () => {
    const { client } = setup([
      new TypeError(
        `Headers.append: "Key ${SECRET}" is an invalid header value`,
      ),
    ]);
    const error = await caught(client.submit("m", {}, { idempotencyKey: "k" }));
    expect(error.kind).toBe("network");
    expect(error.cause).toBeUndefined();
    expect(`${String(error)} ${JSON.stringify(error)}`).not.toContain(SECRET);
  });

  it("keeps the real reason behind undici's 'fetch failed'", async () => {
    const reason = new Error("connect ECONNREFUSED");
    const { client } = setup([
      new TypeError("fetch failed", { cause: reason }),
    ]);
    const error = await caught(client.submit("m", {}, { idempotencyKey: "k" }));
    expect(error.cause).toBe(reason);
  });
});

describe("addresses (C5)", () => {
  it("refuses a plain-http base URL, except for localhost", () => {
    expect(() =>
      createHiggsfieldClient({ apiKey: "k", baseUrl: "http://api.example" }),
    ).toThrow(HiggsfieldConfigError);
    expect(() =>
      createHiggsfieldClient({ apiKey: "k", baseUrl: "http://localhost:8787" }),
    ).not.toThrow();
    expect(() =>
      createHiggsfieldClient({ apiKey: "k", baseUrl: "http://127.0.0.1:1" }),
    ).not.toThrow();
  });

  it("treats an empty base URL as unset", async () => {
    const { fetch, calls } = fakeFetch([
      json({ status: "queued", request_id: "r" }),
    ]);
    const client = createHiggsfieldClient({ apiKey: "k", baseUrl: "", fetch });
    await client.submit("m", {}, { idempotencyKey: "k" });
    expect(calls[0]?.url).toBe("https://api.higgsfield.ai/m");
  });

  it("refuses an upload slot that points to plain http", async () => {
    const { client, calls } = setup([
      json({ ...slot, upload_url: "http://storage.example/put" }),
    ]);
    const error = await caught(
      client.uploadImage(new Uint8Array([1]), "image/png"),
    );
    expect(error.kind).toBe("invalid-response");
    expect(calls).toHaveLength(1);
  });
});

describe("upstream text (B6)", () => {
  const long = "x".repeat(MAX_UPSTREAM_TEXT_CHARS * 5);

  it("truncates the detail of an HTTP error", async () => {
    const { client } = setup([json({ detail: long }, { status: 422 })]);
    const error = await caught(client.submit("m", {}, { idempotencyKey: "k" }));
    expect(error.message.length).toBeLessThan(MAX_UPSTREAM_TEXT_CHARS + 60);
  });

  it("truncates the error of a failed job", async () => {
    const { client } = setup([json({ status: "failed", error: long })]);
    const result = await client.waitForResult("r1");
    expect(result.status === "failed" ? result.error?.length : 0).toBe(
      MAX_UPSTREAM_TEXT_CHARS,
    );
  });
});

describe("body size cap", () => {
  const OVER_CAP = "x".repeat(1_000_001);

  it("rejects an oversized success body as an invalid response", async () => {
    const { client } = setup([new Response(OVER_CAP, { status: 200 })]);
    const error = await caught(client.getStatus("r1"));
    expect(error.kind).toBe("invalid-response");
  });

  it("cuts off an oversized error body and keeps the status line", async () => {
    const { client } = setup([new Response(OVER_CAP, { status: 500 })]);
    const error = await caught(client.getStatus("r1"));
    expect(error.kind).toBe("http");
    expect(error.message).toBe("Higgsfield answered HTTP 500.");
  });
});
