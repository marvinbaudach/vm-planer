import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
  ACCESS_FAILURES_PER_IP_HOURLY,
  requireAccess,
  tokenMatches,
  type AccessGuard,
} from "../src/auth.ts";
import { ApiError } from "../src/errors.ts";
import { createRateLimiter } from "../src/rate-limit.ts";
import { TEST_TOKEN } from "./support/env.ts";

describe("tokenMatches", () => {
  it("accepts only the exact token", () => {
    expect(tokenMatches(TEST_TOKEN, TEST_TOKEN)).toBe(true);
    expect(tokenMatches(TEST_TOKEN, `${TEST_TOKEN}x`)).toBe(false);
    expect(tokenMatches(TEST_TOKEN, "")).toBe(false);
    expect(tokenMatches(TEST_TOKEN, undefined)).toBe(false);
  });
});

const newGuard = (): AccessGuard => ({
  limiter: createRateLimiter({
    perIpHourly: ACCESS_FAILURES_PER_IP_HOURLY,
    globalDaily: Infinity,
    clock: () => 0,
  }),
  resolveIp: () => "203.0.113.7",
});

describe("requireAccess", () => {
  const app = new Hono();
  app.use("*", requireAccess(TEST_TOKEN, newGuard()));
  app.get("/", (c) => c.text("ok"));
  app.onError((error, c) =>
    error instanceof ApiError ? c.text(error.code, 401) : c.text("other", 500),
  );

  it("lets a valid cookie through", async () => {
    const response = await app.request("/", {
      headers: { Cookie: `vm_access=${TEST_TOKEN}` },
    });
    expect(response.status).toBe(200);
  });

  it.each([[undefined], ["vm_access=nope"], ["other=1"]])(
    "rejects cookie %j",
    async (cookie) => {
      const response = await app.request("/", {
        headers: cookie === undefined ? {} : { Cookie: cookie },
      });
      expect(response.status).toBe(401);
      expect(await response.text()).toBe("unauthorized");
    },
  );
});

describe("requireAccess against cross-site requests", () => {
  const app = new Hono();
  app.use("*", requireAccess(TEST_TOKEN, newGuard()));
  app.get("/", (c) => c.text("ok"));
  app.post("/", (c) => c.text("ok"));
  const post = (headers: Record<string, string>) =>
    app.request("/", {
      method: "POST",
      headers: { Cookie: `vm_access=${TEST_TOKEN}`, ...headers },
    });

  it.each([
    [{ "Sec-Fetch-Site": "same-site" }],
    [{ "Sec-Fetch-Site": "cross-site" }],
    [{ "Sec-Fetch-Site": "none" }],
    [{ Origin: "https://evil.example", Host: "demo.example" }],
    [{ Origin: "null", Host: "demo.example" }],
  ])("refuses a POST with %j", async (headers) => {
    const response = await post(headers);
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      error: { code: "unauthorized" },
    });
  });

  it.each([
    [{}],
    [{ "Sec-Fetch-Site": "same-origin" }],
    [{ Origin: "https://demo.example", Host: "demo.example" }],
    [{ Origin: "http://localhost:5173", Host: "localhost:5173" }],
    // Behind the Vite dev proxy the Host is the api's, the page's Origin is not.
    [
      {
        "Sec-Fetch-Site": "same-origin",
        Origin: "http://localhost:5173",
        Host: "127.0.0.1:8787",
      },
    ],
  ])("lets a POST with %j through", async (headers) => {
    expect((await post(headers)).status).toBe(200);
  });

  it("does not look at cross-site GETs", async () => {
    const response = await app.request("/", {
      headers: {
        Cookie: `vm_access=${TEST_TOKEN}`,
        "Sec-Fetch-Site": "cross-site",
      },
    });
    expect(response.status).toBe(200);
  });
});

describe("requireAccess against token guessing", () => {
  const build = () => {
    const app = new Hono();
    app.use("*", requireAccess(TEST_TOKEN, newGuard()));
    app.get("/", (c) => c.text("ok"));
    app.onError((error, c) =>
      error instanceof ApiError
        ? c.text(error.code, error.code === "rate_limited" ? 429 : 401)
        : c.text("other", 500),
    );
    return app;
  };
  const get = (app: Hono, cookie: string | undefined) =>
    app.request(
      "/",
      cookie === undefined ? {} : { headers: { Cookie: cookie } },
    );

  it("answers 429 once the failures are used up, even for the right token", async () => {
    const app = build();
    for (let i = 0; i < ACCESS_FAILURES_PER_IP_HOURLY; i += 1) {
      expect((await get(app, "vm_access=wrong")).status).toBe(401);
    }
    expect((await get(app, "vm_access=wrong")).status).toBe(429);
    expect((await get(app, `vm_access=${TEST_TOKEN}`)).status).toBe(429);
  });

  it("never counts right tokens or a missing cookie", async () => {
    const app = build();
    for (let i = 0; i < ACCESS_FAILURES_PER_IP_HOURLY + 5; i += 1) {
      expect((await get(app, `vm_access=${TEST_TOKEN}`)).status).toBe(200);
      expect((await get(app, undefined)).status).toBe(401);
    }
    expect((await get(app, "vm_access=wrong")).status).toBe(401);
  });
});
