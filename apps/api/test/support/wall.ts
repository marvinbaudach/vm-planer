import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Hono } from "hono";
import { createApp, type AppDeps } from "../../src/app.ts";
import { createFileCache } from "../../src/cache.ts";
import { createFakeModel } from "../../src/model/fake.ts";
import type { ModelClient } from "../../src/model/types.ts";
import type { RateLimiter } from "../../src/rate-limit.ts";
import type { WallLogEntry } from "../../src/routes/wall.ts";
import { TEST_TOKEN, testEnv } from "./env.ts";

const START = Date.UTC(2026, 10, 23, 12, 0, 0);

export type WallHarnessOptions = {
  model?: ModelClient;
  env?: Record<string, string>;
  wall?: AppDeps["wall"];
  onError?: (error: Error) => void;
  onWallResult?: (entry: WallLogEntry) => void;
};

export type WallHarness = {
  app: Hono;
  post: (
    route: "photo" | "detect" | "clear" | "render" | "arrange" | "video",
    body: FormData | string,
    init?: { cookie?: string | null; headers?: Record<string, string> },
  ) => Promise<Response>;
  /** `POST /api/wall/<path>`, for the routes below a job (`render/:jobId/result`). */
  postTo: (
    path: string,
    body: FormData | string,
    init?: { cookie?: string | null; headers?: Record<string, string> },
  ) => Promise<Response>;
};

/** An app for the wall routes: every dependency is a fake, nothing leaves the process. */
export function wallHarness(options: WallHarnessOptions = {}): WallHarness {
  const app = createApp({
    env: testEnv({
      CACHE_DIR: join(tmpdir(), "vm-api-unused"),
      ...options.env,
    }),
    model: options.model ?? createFakeModel(),
    cache: createFileCache(join(tmpdir(), "vm-api-unused")),
    clock: () => START,
    ...(options.wall === undefined ? {} : { wall: options.wall }),
    ...(options.onError === undefined ? {} : { onError: options.onError }),
    ...(options.onWallResult === undefined
      ? {}
      : { onWallResult: options.onWallResult }),
  });
  const postTo: WallHarness["postTo"] = (path, body, init = {}) => {
    const cookie =
      init.cookie === undefined ? `vm_access=${TEST_TOKEN}` : init.cookie;
    return Promise.resolve(
      app.request(`/api/wall/${path}`, {
        method: "POST",
        headers: {
          ...(cookie === null ? {} : { Cookie: cookie }),
          ...init.headers,
        },
        body,
      }),
    );
  };
  return { app, post: postTo, postTo };
}

/** A limiter that always refuses, with the wait it names. */
export const refusingLimiter = (retryAfterSeconds: number): RateLimiter => ({
  admit: () => ({ allowed: false, retryAfterSeconds }),
  peek: () => ({ allowed: false, retryAfterSeconds }),
});

/** A limiter that always admits and counts what it admitted. */
export function countingLimiter(): RateLimiter & {
  readonly count: () => number;
} {
  let admitted = 0;
  return {
    admit: () => {
      admitted += 1;
      return { allowed: true };
    },
    peek: () => ({ allowed: true }),
    count: () => admitted,
  };
}
