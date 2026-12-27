import {
  CATALOG_VERSION,
  EXAMPLES,
  RULES_ERROR_CODES,
  type RulesErrorCode,
} from "@vm-planner/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  REQUEST_TIMEOUT_MS,
  requestRules,
  RULES_PATH,
} from "../../src/api/rules-client.ts";

afterEach(() => {
  vi.useRealTimers();
});

const example = EXAMPLES[0];
if (!example) throw new Error("no example");
const successBody = {
  ruleSet: example.ruleSet,
  cached: false,
  model: "fake",
  promptVersion: "1",
};

const json = (
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

const errorBody = (
  code: RulesErrorCode,
  retryAfterSeconds?: number,
): unknown => ({
  error: {
    code,
    message: "Server wording.",
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
  },
});

const respondWith = (response: Response) =>
  vi.fn<typeof fetch>(() => Promise.resolve(response));

/** A fetch that never answers and rejects like the platform once it is aborted. */
function hangingFetch(): typeof fetch {
  return vi.fn<typeof fetch>(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      }),
  );
}

const UNAVAILABLE =
  "The rule agent is unavailable right now. The examples keep working.";

async function failureOf(fetchImpl: typeof fetch) {
  const outcome = await requestRules("Some guideline.", { fetchImpl });
  if (outcome.kind !== "failure") throw new Error(`got ${outcome.kind}`);
  return outcome.failure;
}

// Every error code except `rate_limited`, which has its own wait copy below.
const COPY_CASES: [RulesErrorCode, number, string, string][] = [
  [
    "unauthorized",
    401,
    "unauthorized",
    "Custom guidelines need access through your demo link. The examples work without it.",
  ],
  [
    "unknown_catalog_version",
    409,
    "catalogChanged",
    "The collection has changed. Reload the page.",
  ],
  ["invalid_input", 400, "invalidInput", "This guideline can't be processed."],
  ["not_found", 404, "unavailable", UNAVAILABLE],
  ["model_invalid_output", 502, "unavailable", UNAVAILABLE],
  ["model_unavailable", 502, "unavailable", UNAVAILABLE],
  ["model_timeout", 504, "unavailable", UNAVAILABLE],
  ["internal", 500, "unavailable", UNAVAILABLE],
];

describe("requestRules", () => {
  it("posts the guideline unchanged with the catalog version and parses a 200", async () => {
    const fetchImpl = respondWith(json(successBody));
    const text = "  Spaces   stay.\n";
    const outcome = await requestRules(text, { fetchImpl });
    expect(outcome).toEqual({ kind: "success", response: successBody });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(RULES_PATH);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({
      guideline: text,
      catalogVersion: CATALOG_VERSION,
    });
  });

  it.each(COPY_CASES)(
    "maps %s (%i) to its copy",
    async (code, status, kind, message) => {
      const result = await failureOf(
        respondWith(json(errorBody(code), status)),
      );
      expect(result).toEqual({ kind, message });
    },
  );

  it("covers every error code, so a new one needs a case", () => {
    const covered = [...COPY_CASES.map(([code]) => code), "rate_limited"];
    expect(covered.sort()).toEqual([...RULES_ERROR_CODES].sort());
  });

  it("rounds the 429 wait up to whole minutes and keeps the singular", async () => {
    const wait = async (seconds: number) =>
      (
        await failureOf(
          respondWith(json(errorBody("rate_limited", seconds), 429)),
        )
      ).message;
    expect(await wait(1)).toBe(
      "Too many requests. Try again in 1 minute. The examples keep working.",
    );
    expect(await wait(60)).toBe(
      "Too many requests. Try again in 1 minute. The examples keep working.",
    );
    expect(await wait(61)).toBe(
      "Too many requests. Try again in 2 minutes. The examples keep working.",
    );
    expect(await wait(1800)).toBe(
      "Too many requests. Try again in 30 minutes. The examples keep working.",
    );
  });

  it("falls back to the Retry-After header, then to a generic wait", async () => {
    const withHeader = await failureOf(
      respondWith(
        json(errorBody("rate_limited"), 429, { "Retry-After": "125" }),
      ),
    );
    expect(withHeader.message).toContain("in 3 minutes");
    const neither = await failureOf(
      respondWith(json(errorBody("rate_limited"), 429)),
    );
    expect(neither).toEqual({
      kind: "rateLimited",
      message: "Too many requests. Try again later. The examples keep working.",
    });
  });

  it("treats unparsable bodies as unavailable, on 200 and on errors", async () => {
    const notJson = (status: number) =>
      respondWith(new Response("<html>oops</html>", { status }));
    expect((await failureOf(notJson(200))).message).toBe(UNAVAILABLE);
    expect((await failureOf(notJson(502))).message).toBe(UNAVAILABLE);
    expect((await failureOf(notJson(401))).kind).toBe("unavailable");
    expect((await failureOf(respondWith(json({ ruleSet: 1 })))).kind).toBe(
      "unavailable",
    );
    expect((await failureOf(respondWith(json({ error: {} }, 400)))).kind).toBe(
      "unavailable",
    );
  });

  it("treats a network failure as unavailable", async () => {
    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.reject(new TypeError("Failed to fetch")),
    );
    expect((await failureOf(fetchImpl)).message).toBe(UNAVAILABLE);
  });

  it("returns aborted for a caller abort, before and during the request", async () => {
    const before = new AbortController();
    before.abort();
    const fetchImpl = vi.fn<typeof fetch>();
    expect(
      await requestRules("x", { signal: before.signal, fetchImpl }),
    ).toEqual({
      kind: "aborted",
    });
    expect(fetchImpl).not.toHaveBeenCalled();

    const during = new AbortController();
    const pending = requestRules("x", {
      signal: during.signal,
      fetchImpl: hangingFetch(),
    });
    during.abort();
    expect(await pending).toEqual({ kind: "aborted" });
  });

  it("gives up after 35 s as unavailable, not as aborted", async () => {
    expect(REQUEST_TIMEOUT_MS).toBe(35_000);
    vi.useFakeTimers();
    const pending = requestRules("x", { fetchImpl: hangingFetch() });
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const outcome = await pending;
    expect(outcome).toMatchObject({
      kind: "failure",
      failure: { kind: "unavailable", message: UNAVAILABLE },
    });
  });

  it("does not send a request for a blank or over-long guideline", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    for (const text of ["  \n", "a".repeat(2001)]) {
      const outcome = await requestRules(text, { fetchImpl });
      expect(outcome).toMatchObject({
        kind: "failure",
        failure: { kind: "invalidInput" },
      });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("drops a result that arrives after the caller aborted", async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn<typeof fetch>(() => {
      controller.abort();
      return Promise.resolve(json(successBody));
    });
    expect(
      await requestRules("x", { signal: controller.signal, fetchImpl }),
    ).toEqual({ kind: "aborted" });
  });
});
