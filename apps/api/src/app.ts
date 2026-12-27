import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import {
  ACCESS_FAILURES_PER_IP_HOURLY,
  requireAccess,
  type AccessGuard,
} from "./auth.ts";
import type { RuleCache } from "./cache.ts";
import { createClientIpResolver, type ClientIpResolver } from "./client-ip.ts";
import type { Clock } from "./clock.ts";
import type { Env } from "./env.ts";
import { ApiError, errorResponse } from "./errors.ts";
import type { HiggsfieldClient } from "./higgsfield/types.ts";
import type { ModelClient } from "./model/types.ts";
import { createRateLimiter } from "./rate-limit.ts";
import type { DepthEstimator } from "./depth/estimator.ts";
import type { Outliner } from "./segment/types.ts";
import { healthRoute } from "./routes/health.ts";
import { rulesRoute, type RulesLogEntry } from "./routes/rules.ts";
import { sessionRoute } from "./routes/session.ts";
import {
  wallRoute,
  type WallLogEntry,
  type WallRouteDeps,
} from "./routes/wall.ts";
import { WallError, wallErrorResponse } from "./wall/errors.ts";
import { createWallLimiters, type WallLimiters } from "./wall/limiters.ts";

export type AppDeps = {
  env: Env;
  model: ModelClient;
  cache: RuleCache;
  clock: Clock;
  /** Receives one entry per `POST /api/rules`; the app itself never logs. */
  onRulesResult?: (entry: RulesLogEntry) => void;
  /** Receives one entry per wall call; the app itself never logs. */
  onWallResult?: (entry: WallLogEntry) => void;
  /** Receives every unexpected exception; the app itself never logs. */
  onError?: (error: Error) => void;
  /** Overrides the client address lookup (default: socket or proxy header). */
  resolveIp?: ClientIpResolver;
  /** What the wall routes need beyond the shared dependencies. */
  wall?: {
    /** The Higgsfield client; without it `POST /api/wall/clear` answers `not_configured`. */
    higgsfield?: HiggsfieldClient;
    /** Outlines for `POST /api/wall/detect`; without it the entries stay boxes. */
    outliner?: Outliner;
    /** Depth (`wall` or `front`) for `POST /api/wall/detect`; without it the entries carry none. */
    depth?: DepthEstimator;
    /** One key per submitted job (default: a random UUID). */
    newIdempotencyKey?: () => string;
    /** Replaces the per-route limiters (tests); default: `WALL_LIMITS`. */
    limiters?: WallLimiters;
    /** Shortens the clear deadline or fakes the result download (tests). */
    clear?: WallRouteDeps["clear"];
    /** Shortens the render deadline or fakes the result download (tests). */
    render?: WallRouteDeps["render"];
    /** Fakes the clip download (tests). */
    video?: WallRouteDeps["video"];
  };
};

/** Every dependency is injected, so tests run without network, key or disk. */
export function createApp(deps: AppDeps): Hono {
  const { env, model, cache, clock } = deps;
  const app = new Hono();
  const resolveIp = deps.resolveIp ?? createClientIpResolver(env.trustProxy);

  app.use("/api/*", async (c, next) => {
    await next();
    c.res.headers.set("Cache-Control", "no-store");
  });
  app.route("/api", healthRoute());
  const guard: AccessGuard = {
    // No daily cap: a global one would let anybody lock everybody out.
    limiter: createRateLimiter({
      perIpHourly: ACCESS_FAILURES_PER_IP_HOURLY,
      globalDaily: Infinity,
      clock,
    }),
    resolveIp,
  };
  const access = requireAccess(env.accessToken, guard);
  app.route("/api", sessionRoute(env, guard));
  app.route(
    "/api",
    rulesRoute({
      access,
      clock,
      limiter: createRateLimiter({
        perIpHourly: env.rateLimitPerIpHourly,
        globalDaily: env.rateLimitGlobalDaily,
        clock,
      }),
      resolveIp,
      translate: { model, cache, clock },
      ...(deps.onRulesResult === undefined
        ? {}
        : { onResult: deps.onRulesResult }),
    }),
  );

  app.route(
    "/api",
    wallRoute({
      access,
      resolveIp,
      clock,
      limiters: deps.wall?.limiters ?? createWallLimiters(clock),
      model,
      higgsfield: deps.wall?.higgsfield,
      outliner: deps.wall?.outliner,
      depth: deps.wall?.depth,
      newIdempotencyKey: deps.wall?.newIdempotencyKey ?? randomUUID,
      ...(deps.wall?.clear === undefined ? {} : { clear: deps.wall.clear }),
      ...(deps.wall?.render === undefined ? {} : { render: deps.wall.render }),
      ...(deps.wall?.video === undefined ? {} : { video: deps.wall.video }),
      fakeRender: env.modelProvider === "fake",
      ...(deps.onWallResult === undefined
        ? {}
        : { onResult: deps.onWallResult }),
    }),
  );

  app.notFound((c) => errorResponse(c, "not_found", "Not found."));
  app.onError((error, c) => {
    if (error instanceof WallError) return wallErrorResponse(c, error);
    if (error instanceof ApiError) {
      return errorResponse(
        c,
        error.code,
        error.message,
        error.retryAfterSeconds,
      );
    }
    deps.onError?.(error);
    return errorResponse(c, "internal", "Internal error.");
  });
  return app;
}
