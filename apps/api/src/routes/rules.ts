import {
  CATALOG_VERSION,
  RulesErrorSchema,
  RulesRequestSchema,
  type RulesErrorCode,
} from "@vm-planner/core";
import { Hono, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { ClientIpResolver } from "../client-ip.ts";
import type { Clock } from "../clock.ts";
import { errorResponse } from "../errors.ts";
import { NO_USAGE, type ModelUsage } from "../model/types.ts";
import type { RateLimiter } from "../rate-limit.ts";
import {
  translate,
  type TranslateDeps,
  type TranslateStats,
} from "../translate.ts";

const MAX_BODY_BYTES = 16 * 1024;

/** One finished `POST /api/rules` request; carries no guideline, token or IP. */
export type RulesLogEntry = {
  status: number;
  code: RulesErrorCode | undefined;
  cached: boolean;
  attempts: number;
  latencyMs: number;
  usage: ModelUsage;
  /** Only on a failed model call: the provider's HTTP status, if it sent one. */
  upstreamStatus?: number;
  /** Only on a failed model call: the class name of the original error. */
  upstreamError?: string;
};

declare module "hono" {
  interface ContextVariableMap {
    rulesStats?: TranslateStats;
  }
}

export type RulesRouteDeps = {
  /** `requireAccess` of this app, with its failure limiter. */
  access: MiddlewareHandler;
  clock: Clock;
  limiter: RateLimiter;
  resolveIp: ClientIpResolver;
  translate: Pick<TranslateDeps, "model" | "cache" | "clock">;
  onResult?: (entry: RulesLogEntry) => void;
};

async function errorCodeOf(
  response: Response,
): Promise<RulesErrorCode | undefined> {
  if (response.status < 400) return undefined;
  try {
    const parsed = RulesErrorSchema.safeParse(await response.clone().json());
    return parsed.success ? parsed.data.error.code : undefined;
  } catch {
    return undefined;
  }
}

/**
 * `POST /rules`, in this order: auth (401), body (400, also over 16 KiB),
 * catalog version (409), cache, rate limit (429), model (502/504), 200.
 */
export function rulesRoute(deps: RulesRouteDeps): Hono {
  const route = new Hono();

  route.use("/rules", async (c, next) => {
    if (c.req.method !== "POST") {
      await next();
      return;
    }
    const started = deps.clock();
    await next();
    const stats = c.get("rulesStats");
    deps.onResult?.({
      status: c.res.status,
      code: await errorCodeOf(c.res),
      cached: stats?.cached ?? false,
      attempts: stats?.attempts ?? 0,
      latencyMs: deps.clock() - started,
      usage: stats?.usage ?? NO_USAGE,
      ...(stats?.upstream?.status === undefined
        ? {}
        : { upstreamStatus: stats.upstream.status }),
      ...(stats?.upstream === undefined
        ? {}
        : { upstreamError: stats.upstream.errorClass }),
    });
  });

  route.post(
    "/rules",
    deps.access,
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) =>
        errorResponse(c, "invalid_input", "The request body is too large."),
    }),
    async (c) => {
      let body: unknown;
      try {
        body = await c.req.json();
      } catch {
        return errorResponse(
          c,
          "invalid_input",
          "The body must be valid JSON.",
        );
      }
      const request = RulesRequestSchema.safeParse(body);
      if (!request.success) {
        const first = request.error.issues[0];
        return errorResponse(
          c,
          "invalid_input",
          first?.message ?? "Invalid request.",
        );
      }
      const { guideline, catalogVersion } = request.data;
      if (catalogVersion !== CATALOG_VERSION) {
        return errorResponse(
          c,
          "unknown_catalog_version",
          "This catalog version is not known. Reload the page.",
        );
      }

      const ip = deps.resolveIp(c);
      const outcome = await translate(guideline, {
        ...deps.translate,
        admit: () => deps.limiter.admit(ip),
      });
      c.set("rulesStats", outcome.stats);
      if (!outcome.ok) {
        return errorResponse(
          c,
          outcome.code,
          outcome.message,
          outcome.retryAfterSeconds,
        );
      }
      return c.json(outcome.response);
    },
  );
  return route;
}
