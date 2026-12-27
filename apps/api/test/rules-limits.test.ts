import {
  CATALOG_VERSION,
  RulesErrorSchema,
  type RulesError,
} from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { useHarness } from "./support/app.ts";
import { FIXTURE_GUIDELINE, fixture } from "./support/fixtures.ts";
import { scriptedModel } from "./support/scripted-model.ts";

const make = useHarness();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** A distinct guideline per call, so each one is a cache miss. */
const unique = (n: number) => ({
  guideline: `${FIXTURE_GUIDELINE} (${String(n)})`,
  catalogVersion: CATALOG_VERSION,
});

const validModel = () => scriptedModel([{ toolInput: fixture("valid") }]);

async function errorOf(response: Response): Promise<RulesError["error"]> {
  const body: unknown = await response.json();
  return RulesErrorSchema.parse(body).error;
}

const proxied = (ip: string): { headers: Record<string, string> } => ({
  headers: { "X-Forwarded-For": ip },
});

describe("POST /api/rules: rate limit", () => {
  it("refuses the 21st model call within an hour with Retry-After", async () => {
    const model = validModel();
    const h = make({ model, env: { TRUST_PROXY: "1" } });
    for (let i = 0; i < 20; i += 1) {
      const ok = await h.post(unique(i), proxied("1.1.1.1"));
      expect(ok.status).toBe(200);
      h.advance(1000);
    }
    const limited = await h.post(unique(20), proxied("1.1.1.1"));
    expect(limited.status).toBe(429);
    const error = await errorOf(limited);
    expect(error.code).toBe("rate_limited");
    expect(error.retryAfterSeconds).toBe(3600 - 20);
    expect(limited.headers.get("Retry-After")).toBe(String(3600 - 20));
    expect(limited.headers.get("Cache-Control")).toBe("no-store");
    expect(model.requests).toHaveLength(20);
    expect(h.logs.at(-1)).toMatchObject({ status: 429, code: "rate_limited" });
  });

  it("frees the IP again after the window", async () => {
    const h = make({
      model: validModel(),
      env: { TRUST_PROXY: "1", RATE_LIMIT_PER_IP_HOURLY: "1" },
    });
    expect((await h.post(unique(1), proxied("1.1.1.1"))).status).toBe(200);
    expect((await h.post(unique(2), proxied("1.1.1.1"))).status).toBe(429);
    h.advance(HOUR);
    expect((await h.post(unique(3), proxied("1.1.1.1"))).status).toBe(200);
  });

  it("does not count cache hits", async () => {
    const model = validModel();
    const h = make({
      model,
      env: { TRUST_PROXY: "1", RATE_LIMIT_PER_IP_HOURLY: "1" },
    });
    for (let i = 0; i < 5; i += 1) {
      const response = await h.post(unique(0), proxied("1.1.1.1"));
      expect(response.status).toBe(200);
    }
    expect(model.requests).toHaveLength(1);
    expect(h.logs.map((l) => l.cached)).toEqual([
      false,
      true,
      true,
      true,
      true,
    ]);
  });

  it("serves a cache hit even to an IP that is over its limit", async () => {
    const h = make({
      model: validModel(),
      env: { TRUST_PROXY: "1", RATE_LIMIT_PER_IP_HOURLY: "1" },
    });
    await h.post(unique(1), proxied("1.1.1.1"));
    expect((await h.post(unique(2), proxied("1.1.1.1"))).status).toBe(429);
    expect((await h.post(unique(1), proxied("1.1.1.1"))).status).toBe(200);
  });

  it("counts a failed model call", async () => {
    const h = make({
      model: scriptedModel(["unavailable"]),
      env: { TRUST_PROXY: "1", RATE_LIMIT_PER_IP_HOURLY: "1" },
    });
    expect((await h.post(unique(1), proxied("1.1.1.1"))).status).toBe(502);
    expect((await h.post(unique(2), proxied("1.1.1.1"))).status).toBe(429);
  });

  it("enforces the global daily cap across IPs and resets on the UTC day", async () => {
    const h = make({
      model: validModel(),
      env: { TRUST_PROXY: "1", RATE_LIMIT_GLOBAL_DAILY: "3" },
    });
    h.setNow(Date.UTC(2026, 10, 20) + DAY - 60_000);
    for (const [i, ip] of ["1.1.1.1", "2.2.2.2", "3.3.3.3"].entries()) {
      expect((await h.post(unique(i), proxied(ip))).status).toBe(200);
    }
    const limited = await h.post(unique(99), proxied("4.4.4.4"));
    expect(limited.status).toBe(429);
    expect((await errorOf(limited)).retryAfterSeconds).toBe(60);
    h.advance(60_000);
    expect((await h.post(unique(100), proxied("4.4.4.4"))).status).toBe(200);
  });
});

describe("POST /api/rules: client address", () => {
  it("counts the last X-Forwarded-For entry when TRUST_PROXY=1", async () => {
    const h = make({
      model: validModel(),
      env: { TRUST_PROXY: "1", RATE_LIMIT_PER_IP_HOURLY: "1" },
    });
    expect((await h.post(unique(1), proxied("9.9.9.9, 1.1.1.1"))).status).toBe(
      200,
    );
    // A different forged first entry does not make the client a new one.
    expect((await h.post(unique(2), proxied("8.8.8.8, 1.1.1.1"))).status).toBe(
      429,
    );
    // A different last entry is a different client.
    expect((await h.post(unique(3), proxied("9.9.9.9, 2.2.2.2"))).status).toBe(
      200,
    );
  });

  it("ignores X-Forwarded-For when TRUST_PROXY=0", async () => {
    const h = make({
      model: validModel(),
      env: { RATE_LIMIT_PER_IP_HOURLY: "1" },
    });
    expect((await h.post(unique(1), proxied("1.1.1.1"))).status).toBe(200);
    expect((await h.post(unique(2), proxied("2.2.2.2"))).status).toBe(429);
  });
});
