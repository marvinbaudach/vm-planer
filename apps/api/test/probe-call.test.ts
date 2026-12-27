import { afterEach, describe, expect, it, vi } from "vitest";
import { createHiggsfieldClient } from "../src/higgsfield/client.ts";
import { MODELS } from "../src/higgsfield/models.ts";
import { parseProbeArgs } from "../src/probe/args.ts";
import { runModelCall } from "../src/probe/call.ts";
import type { CallDeps } from "../src/probe/call.ts";
import {
  fakeFetch,
  hangUntilAborted,
  json,
} from "./support/fake-higgsfield.ts";
import type { FakeReply } from "./support/fake-higgsfield.ts";

function deps(
  replies: readonly FakeReply[],
): CallDeps & { calls: ReturnType<typeof fakeFetch>["calls"] } {
  const { fetch, calls } = fakeFetch(replies);
  return {
    calls,
    client: createHiggsfieldClient({
      apiKey: "k",
      fetch,
      sleep: () => Promise.resolve(),
    }),
    signal: new AbortController().signal,
    openRequests: new Set<string>(),
    newIdempotencyKey: () => "idem",
    download: () => Promise.resolve(Buffer.from("png")),
  };
}

const request = { prompt: "p", imageUrls: ["https://a/1.png"], aspectRatio: 1 };
const submitted = (): Response => json({ status: "queued", request_id: "r1" });

describe("runModelCall", () => {
  it("returns the image of a completed request and forgets the id", async () => {
    const d = deps([
      submitted(),
      json({ status: "completed", images: [{ url: "https://i/x.png" }] }),
    ]);
    const out = await runModelCall(d, "clear", MODELS["qwen-edit"], request);
    expect(out.record).toMatchObject({
      stage: "clear",
      model: "qwen-edit",
      status: "completed",
      requestId: "r1",
    });
    expect(out.image?.toString()).toBe("png");
    expect(d.openRequests.size).toBe(0);
  });

  it("records a failed request", async () => {
    const d = deps([submitted(), json({ status: "failed", error: "boom" })]);
    const out = await runModelCall(
      d,
      "render",
      MODELS["grok-imagine"],
      request,
    );
    expect(out.record).toMatchObject({ status: "failed", error: "boom" });
    expect(out.image).toBeUndefined();
  });

  it("keeps the correlation id of the submission on a failed request", async () => {
    const d = deps([
      json(
        { status: "queued", request_id: "r1" },
        { headers: { "X-Correlation-ID": "c-sub" } },
      ),
      json({ status: "nsfw" }),
    ]);
    const out = await runModelCall(
      d,
      "render",
      MODELS["grok-imagine"],
      request,
    );
    expect(out.record).toMatchObject({
      status: "nsfw",
      correlationId: "c-sub",
    });
  });

  it("does not submit when the run is already interrupted", async () => {
    const controller = new AbortController();
    controller.abort();
    const d = { ...deps([submitted()]), signal: controller.signal };
    const out = await runModelCall(
      d,
      "render",
      MODELS["grok-imagine"],
      request,
    );
    expect(out.record.status).toBe("aborted");
    expect(d.calls).toHaveLength(0);
  });

  it("turns a rejected submission into a record with the correlation id", async () => {
    const d = deps([
      json(
        { detail: "no credits" },
        { status: 402, headers: { "X-Correlation-ID": "c-5" } },
      ),
    ]);
    const out = await runModelCall(
      d,
      "render",
      MODELS["grok-imagine"],
      request,
    );
    expect(out.record).toMatchObject({ status: "error", correlationId: "c-5" });
    expect(out.record.error).toContain("no credits");
  });

  it("keeps an unfinished request open for cancelling", async () => {
    const controller = new AbortController();
    const d = {
      ...deps([
        submitted,
        () => {
          controller.abort();
          return json({ status: "queued" });
        },
      ]),
      signal: controller.signal,
    };
    const out = await runModelCall(d, "clear", MODELS["qwen-edit"], request);
    expect(out.record.status).toBe("aborted");
    expect([...d.openRequests]).toEqual(["r1"]);
  });

  it("reports an invalid request as an error instead of throwing", async () => {
    const d = deps([]);
    const out = await runModelCall(d, "clear", MODELS["qwen-edit"], {
      ...request,
      imageUrls: [],
    });
    expect(out.record.status).toBe("error");
    expect(d.calls).toHaveLength(0);
  });
});

describe("runModelCall limits", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("hands the run's abort signal to the default download", async () => {
    // The default download goes through the global fetch, which never answers here.
    let seen: AbortSignal | undefined | null;
    vi.stubGlobal(
      "fetch",
      (_input: unknown, init?: RequestInit): Promise<Response> =>
        new Promise<Response>((_resolve, reject) => {
          seen = init?.signal;
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    );
    const controller = new AbortController();
    const d = {
      ...deps([
        submitted(),
        json({
          status: "completed",
          images: [{ url: "https://i.example/x.png" }],
        }),
      ]),
      signal: controller.signal,
      download: undefined,
      downloadOptions: {
        allowedHosts: ["i.example"],
        resolveHost: () => Promise.resolve(["93.184.216.34"]),
      },
    };
    const run = runModelCall(d, "clear", MODELS["qwen-edit"], request);
    await vi.waitFor(() => {
      expect(seen).toBeDefined();
    });
    controller.abort();
    const out = await run;
    // Without the signal reaching downloadImage this would hang until the 60 s timeout.
    expect(out.record.status).toBe("aborted");
  }, 10_000);

  it("passes the run's signal to the download", async () => {
    const d = deps([
      submitted(),
      json({ status: "completed", images: [{ url: "https://i/x.png" }] }),
    ]);
    let seen: AbortSignal | undefined;
    const out = await runModelCall(
      {
        ...d,
        download: (_url, signal) => {
          seen = signal;
          return Promise.resolve(Buffer.from("png"));
        },
      },
      "clear",
      MODELS["qwen-edit"],
      request,
    );
    expect(out.record.status).toBe("completed");
    expect(seen).toBe(d.signal);
  });

  it("aborts a submission that is cut off, and says the job may exist", async () => {
    const controller = new AbortController();
    const base = deps([hangUntilAborted]);
    setTimeout(() => {
      controller.abort();
    }, 20);
    const out = await runModelCall(
      { ...base, signal: controller.signal },
      "render",
      MODELS["grok-imagine"],
      request,
    );
    expect(out.record.status).toBe("aborted");
    expect(out.record.error).toMatch(/may still have reached Higgsfield/);
    expect(base.openRequests.size).toBe(0);
  });
});

describe("parseProbeArgs", () => {
  it("reads the case dir and flags, with or without a leading --", () => {
    expect(
      parseProbeArgs([
        "--",
        "dir",
        "--models",
        "qwen-edit,grok-imagine",
        "--skip-clear",
      ]),
    ).toEqual({
      caseDir: "dir",
      models: ["qwen-edit", "grok-imagine"],
      skipClear: true,
    });
    expect(parseProbeArgs(["dir"])).toEqual({
      caseDir: "dir",
      models: undefined,
      skipClear: false,
    });
  });

  it("rejects missing dirs and unknown models", () => {
    expect(() => parseProbeArgs([])).toThrow(/case directory/);
    expect(() => parseProbeArgs(["dir", "--models", "gpt"])).toThrow(
      /Unknown model/,
    );
  });
});
