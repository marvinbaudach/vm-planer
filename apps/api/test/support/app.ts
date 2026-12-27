import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Hono } from "hono";
import { afterEach, beforeEach } from "vitest";
import { createApp } from "../../src/app.ts";
import { createFileCache, type RuleCache } from "../../src/cache.ts";
import { createFakeModel } from "../../src/model/fake.ts";
import type { ModelClient } from "../../src/model/types.ts";
import type { RulesLogEntry } from "../../src/routes/rules.ts";
import { TEST_TOKEN, testEnv } from "./env.ts";

export type Harness = {
  app: Hono;
  cache: RuleCache;
  cacheDir: string;
  logs: RulesLogEntry[];
  setNow(ms: number): void;
  advance(ms: number): void;
  post(
    body: unknown,
    init?: { cookie?: string | null; headers?: Record<string, string> },
  ): Promise<Response>;
};

export type HarnessOptions = {
  model: ModelClient;
  env?: Record<string, string>;
  /** Share a cache directory between harnesses. */
  cacheDir?: string;
};

const START = Date.UTC(2026, 10, 20, 12, 0, 0);

/** Registers a temp cache directory per test and returns a harness factory. */
export function useHarness(): (options: HarnessOptions) => Harness {
  let dir = "";
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "vm-api-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  return (options) => {
    const cacheDir = options.cacheDir ?? dir;
    const cache = createFileCache(cacheDir);
    const logs: RulesLogEntry[] = [];
    let now = START;
    const app = createApp({
      env: testEnv({ CACHE_DIR: cacheDir, ...options.env }),
      model: options.model,
      cache,
      clock: () => now,
      onRulesResult: (entry) => logs.push(entry),
    });
    return {
      app,
      cache,
      cacheDir,
      logs,
      setNow: (ms) => {
        now = ms;
      },
      advance: (ms) => {
        now += ms;
      },
      post: (body, init = {}) => {
        const cookie =
          init.cookie === undefined ? `vm_access=${TEST_TOKEN}` : init.cookie;
        return Promise.resolve(
          app.request("/api/rules", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(cookie === null ? {} : { Cookie: cookie }),
              ...init.headers,
            },
            body: typeof body === "string" ? body : JSON.stringify(body),
          }),
        );
      },
    };
  };
}

/** An app for tests that never reach the model or the cache. */
export function buildApp(env: Record<string, string> = {}): Hono {
  return createApp({
    env: testEnv(env),
    model: createFakeModel(),
    cache: createFileCache(join(tmpdir(), "vm-api-unused")),
    clock: () => START,
  });
}
