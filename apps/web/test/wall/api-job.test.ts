// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  JOB_DEADLINE_MS,
  JOB_POLL_FAILURES,
  JOB_POLL_INTERVAL_MS,
  JOB_RESULT_RETRIES,
  createWallApi,
  type ApiResult,
  type WallApi,
} from "../../src/wall/api.ts";

const REGION = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };
const LIGHT = { kelvin: 3500, intensity: 80 };
const JOB_ID = "01a21e6b-2b81-7048-a66c-9bc5a274a5b4";
const PNG_BYTES = new Uint8Array([137, 80, 78, 71]);

const png = (): Response =>
  new Response(PNG_BYTES, {
    status: 200,
    headers: { "content-type": "image/png" },
  });
const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
const pending = (): Response => json(202, { status: "pending" });
const ready = (): Response => json(200, { status: "ready" });
const blob = (): Blob => new Blob([PNG_BYTES], { type: "image/png" });

type Reply = Response | Error;
type Call = { url: string; method: string; init: RequestInit };

/**
 * The start answers the job id, DELETE 204; each status request takes the next of `statuses`
 * (then `ready`), each result request the next of `results` (then the png).
 */
function scripted(statuses: readonly Reply[], results: readonly Reply[] = []) {
  const statusQueue = [...statuses];
  const resultQueue = [...results];
  const calls: Call[] = [];
  const answer = (reply: Reply): Promise<Response> =>
    reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
  const api = createWallApi({
    fetch: (input, init) => {
      const url = typeof input === "string" ? input : "not a string";
      const method = init?.method ?? "GET";
      calls.push({ url, method, init: init ?? {} });
      if (method === "DELETE") {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (method === "GET") return answer(statusQueue.shift() ?? ready());
      if (url.endsWith("/result")) return answer(resultQueue.shift() ?? png());
      return Promise.resolve(json(202, { jobId: JOB_ID }));
    },
  });
  const count = (method: string, suffix = ""): number =>
    calls.filter((call) => call.method === method && call.url.endsWith(suffix))
      .length;
  return { api, calls, count };
}

type Start = (api: WallApi, signal?: AbortSignal) => Promise<ApiResult<Blob>>;

const KINDS: readonly (readonly [string, string, Start])[] = [
  [
    "render",
    "/api/wall/render",
    (api, signal) =>
      api.render(
        {
          photo: blob(),
          sketch: blob(),
          region: REGION,
          light: LIGHT,
          refs: [
            {
              name: "Veloursjacke Malbano",
              blob: new Blob(["c"], { type: "image/webp" }),
            },
          ],
        },
        signal,
      ),
  ],
  [
    "clear",
    "/api/wall/clear",
    (api, signal) => api.clear(blob(), REGION, [], false, signal),
  ],
];

const tick = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(JOB_POLL_INTERVAL_MS);
};

/** Runs the call under fake timers; `settled()` is the result once it is there. */
function run(start: Start, api: WallApi, signal?: AbortSignal) {
  let result: ApiResult<Blob> | undefined;
  void start(api, signal).then((value) => {
    result = value;
  });
  return { settled: () => result };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe.each(KINDS)("%s as a job", (name, path, start) => {
  it("starts, asks for the status after a pause, then collects the png with the same parts", async () => {
    const { api, calls } = scripted([pending()]);
    const call = run(start, api);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: path, method: "POST" });
    await vi.advanceTimersByTimeAsync(JOB_POLL_INTERVAL_MS - 1);
    expect(calls).toHaveLength(1);
    await tick();
    await tick();
    const result = call.settled();
    expect(result?.ok).toBe(true);
    expect(result?.ok === true && result.value.type).toBe("image/png");
    expect(calls.map((entry) => [entry.method, entry.url])).toEqual([
      ["POST", path],
      ["GET", `${path}/${JOB_ID}`],
      ["GET", `${path}/${JOB_ID}`],
      ["POST", `${path}/${JOB_ID}/result`],
    ]);
    expect(calls[1]?.init.cache).toBe("no-store");
    const form = calls[3]?.init.body as FormData;
    // The product photos do not go up again, the rest does.
    expect([...form.keys()]).toEqual(
      name === "render"
        ? ["photo", "sketch", "spec"]
        : ["photo", "region", "detected"],
    );
    const start1 = calls[0]?.init.body as FormData;
    expect(form.get(name === "render" ? "spec" : "region")).toBe(
      start1.get(name === "render" ? "spec" : "region"),
    );
    if (name === "clear") {
      expect(form.get("detected")).toBe(start1.get("detected"));
    }
  });

  it.runIf(name === "clear")(
    "sends the entries of a clear with the result request as they went with the start",
    async () => {
      const { api, calls } = scripted([]);
      const entries = [
        {
          id: "a",
          type: "rail" as const,
          x: 0.2,
          width: 0.3,
          y: 0.1,
          height: 0.5,
          empty: true,
          keep: true,
        },
      ];
      const call = run(
        (target, signal) =>
          target.clear(blob(), REGION, entries, false, signal),
        api,
      );
      await tick();
      expect(call.settled()?.ok).toBe(true);
      const sent = (form: unknown): unknown =>
        JSON.parse((form as FormData).get("detected") as string);
      const expected = [
        {
          type: "rail",
          x: 0.2,
          width: 0.3,
          y: 0.1,
          height: 0.5,
          empty: true,
          keep: true,
        },
      ];
      expect(sent(calls[0]?.init.body)).toEqual(expected);
      expect(sent(calls[calls.length - 1]?.init.body)).toEqual(expected);
    },
  );

  it("sends no cancel when the job succeeds", async () => {
    const { api, count } = scripted([]);
    const call = run(start, api);
    await tick();
    expect(call.settled()?.ok).toBe(true);
    expect(count("DELETE")).toBe(0);
  });

  it("counts a start answer without a job id as model_failed and polls nothing", async () => {
    const api = createWallApi({
      fetch: () => Promise.resolve(json(202, { nope: 1 })),
    });
    const call = run(start, api);
    await vi.advanceTimersByTimeAsync(0);
    expect(call.settled()).toEqual({ ok: false, code: "model_failed" });
  });

  it("ends on a final error of the status request, with no cancel", async () => {
    const { api, count } = scripted([
      json(422, { error: { code: "content_rejected", message: "x" } }),
    ]);
    const call = run(start, api);
    await tick();
    expect(call.settled()).toEqual({ ok: false, code: "content_rejected" });
    expect(count("GET")).toBe(1);
    expect(count("DELETE")).toBe(0);
  });

  it("ends on a final error of the result request", async () => {
    const { api, count } = scripted(
      [],
      [json(502, { error: { code: "model_failed", message: "x" } })],
    );
    const call = run(start, api);
    await tick();
    expect(call.settled()).toEqual({ ok: false, code: "model_failed" });
    expect(count("POST", "/result")).toBe(1);
  });

  it("tolerates five cut status requests and gives network on the sixth, with no cancel", async () => {
    const cut = (): Error => new Error("cut");
    const { api, count } = scripted(
      Array.from({ length: JOB_POLL_FAILURES + 1 }, cut),
    );
    const call = run(start, api);
    for (let poll = 0; poll < JOB_POLL_FAILURES; poll += 1) await tick();
    expect(call.settled()).toBeUndefined();
    await tick();
    expect(call.settled()).toEqual({ ok: false, code: "network" });
    expect(count("GET")).toBe(JOB_POLL_FAILURES + 1);
    expect(count("DELETE")).toBe(0);
  });

  it("resets the count when a status request is answered", async () => {
    const cut = (): Error => new Error("cut");
    const { api } = scripted([
      ...Array.from({ length: JOB_POLL_FAILURES }, cut),
      pending(),
      ...Array.from({ length: JOB_POLL_FAILURES }, cut),
    ]);
    const call = run(start, api);
    for (let poll = 0; poll < 2 * JOB_POLL_FAILURES + 1; poll += 1) {
      await tick();
    }
    expect(call.settled()).toBeUndefined();
    await tick();
    expect(call.settled()?.ok).toBe(true);
  });

  it("repeats a cut result request, up to twice", async () => {
    const cut = (): Error => new Error("cut");
    const twice = scripted([], [cut(), cut()]);
    const call = run(start, twice.api);
    await tick();
    expect(call.settled()?.ok).toBe(true);
    expect(twice.count("POST", "/result")).toBe(JOB_RESULT_RETRIES + 1);
  });

  it("gives network when the result request is cut three times", async () => {
    const cut = (): Error => new Error("cut");
    const { api, count } = scripted([], [cut(), cut(), cut()]);
    const call = run(start, api);
    await tick();
    expect(call.settled()).toEqual({ ok: false, code: "network" });
    expect(count("POST", "/result")).toBe(JOB_RESULT_RETRIES + 1);
  });

  it("goes back to polling when the result answers 202", async () => {
    const { api, count } = scripted([], [pending()]);
    const call = run(start, api);
    await tick();
    expect(call.settled()).toBeUndefined();
    await tick();
    expect(call.settled()?.ok).toBe(true);
    expect(count("GET")).toBe(2);
    expect(count("POST", "/result")).toBe(2);
  });

  it("starts no status request after the deadline, sends DELETE and gives model_timeout", async () => {
    const { api, calls, count } = scripted(
      Array.from({ length: 200 }, pending),
    );
    const call = run(start, api);
    await vi.advanceTimersByTimeAsync(JOB_DEADLINE_MS + JOB_POLL_INTERVAL_MS);
    expect(call.settled()).toEqual({ ok: false, code: "model_timeout" });
    const cancel = calls.find((entry) => entry.method === "DELETE");
    expect(cancel?.url).toBe(`${path}/${JOB_ID}`);
    expect(count("DELETE")).toBe(1);
  });

  it("sends DELETE with keepalive when the caller aborts while polling", async () => {
    const { api, calls, count } = scripted(Array.from({ length: 10 }, pending));
    const controller = new AbortController();
    const call = run(start, api, controller.signal);
    await tick();
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(call.settled()).toEqual({ ok: false, code: "network" });
    expect(count("DELETE")).toBe(1);
    const cancel = calls.find((entry) => entry.method === "DELETE");
    expect(cancel?.url).toBe(`${path}/${JOB_ID}`);
    expect(cancel?.init.keepalive).toBe(true);
  });

  it("sends no DELETE when the caller aborts during the start", async () => {
    const calls: string[] = [];
    const api = createWallApi({
      fetch: (_input, init) => {
        calls.push(init?.method ?? "GET");
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new Error("aborted"));
          });
        });
      },
    });
    const controller = new AbortController();
    const call = run(start, api, controller.signal);
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(call.settled()).toEqual({ ok: false, code: "network" });
    expect(calls).toEqual(["POST"]);
  });

  it("does not repeat the result request after an abort, and cancels", async () => {
    const methods: string[] = [];
    const api = createWallApi({
      fetch: (input, init) => {
        const method = init?.method ?? "GET";
        const url = typeof input === "string" ? input : "";
        methods.push(
          `${method} ${url.endsWith("/result") ? "result" : ""}`.trim(),
        );
        if (method === "DELETE") {
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        if (method === "GET") return Promise.resolve(ready());
        if (!url.endsWith("/result")) {
          return Promise.resolve(json(202, { jobId: JOB_ID }));
        }
        // The result request hangs until the caller gives up.
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new Error("aborted"));
          });
        });
      },
    });
    const controller = new AbortController();
    const call = run(start, api, controller.signal);
    await vi.advanceTimersByTimeAsync(JOB_POLL_INTERVAL_MS);
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(call.settled()).toEqual({ ok: false, code: "network" });
    expect(methods.filter((entry) => entry === "POST result")).toHaveLength(1);
    expect(methods.filter((entry) => entry === "DELETE")).toHaveLength(1);
  });
});
