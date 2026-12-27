import type { MiddlewareHandler } from "hono";
import { z } from "zod";
import type { ClientIpResolver } from "../client-ip.ts";
import type { Clock } from "../clock.ts";
import type { HiggsfieldClient } from "../higgsfield/types.ts";
import type { ModelClient } from "../model/types.ts";
import type { RateLimiter } from "../rate-limit.ts";
import type { DepthEstimator } from "../depth/estimator.ts";
import type { Outliner } from "../segment/types.ts";
import type { FinishClearDeps } from "../wall/clear.ts";
import type { WallRoute } from "../wall/config.ts";
import { WallError, type WallErrorCode } from "../wall/errors.ts";
import type { WallLimiters } from "../wall/limiters.ts";
import type { FinishRenderDeps } from "../wall/render.ts";
import type { Alignment } from "../wall/render-align.ts";
import type { EdgeShifts } from "../wall/render-edge.ts";
import type { PollVideoDeps } from "../wall/video.ts";

/** One finished wall call; carries no photo data, no token and no IP. `render` carries its prompt text. */
export type WallLogEntry = {
  route: WallRoute;
  outcome: "ok" | WallErrorCode;
  durationMs: number;
  /** `clear`, `render`, `video`, `videoPoll` and `videoCancel`: the image model and the id of its job, once there is one. `renderCheck`: the language model, no id. */
  model?: string;
  requestId?: string;
  /** `render` only: the prompt text sent to the model (product names and the planner's note, no image data). */
  prompt?: string;
  /** `detect` only, and only with an outliner: how many returned entries carry an outline. */
  outlines?: number;
  /** `detect` only, and only with a depth estimator: how many returned entries carry a measured depth. */
  depths?: number;
  /**
   * `render` only: where the crop lies in the model's result, per axis in shares of the side
   * (`result = scale * crop + offset`). Absent when the result was scaled in without alignment.
   */
  alignment?: Alignment;
  /**
   * `render` only: the largest correction in pixels along each side of the crop where the render
   * was moved onto the photo's structures. Absent when no side was moved.
   */
  edgeShifts?: EdgeShifts;
  /** `arrange` only, once the model answered: placements kept and dropped, and model calls made. */
  arranged?: { placed: number; dropped: number; attempts: number };
  /** `renderCheck` only, once the model answered: the verdict, the number of findings (never their texts) and model calls made. */
  checked?: {
    verdict: "ok" | "major" | "minor";
    findings: number;
    attempts: number;
  };
};

type WallCallInfo = {
  model: string;
  requestId: string | undefined;
  prompt?: string;
};

declare module "hono" {
  interface ContextVariableMap {
    wallCall?: WallCallInfo;
    wallOutlines?: number;
    wallDepths?: number;
    wallAlignment?: Alignment | undefined;
    wallEdgeShifts?: EdgeShifts | undefined;
    wallArranged?: { placed: number; dropped: number; attempts: number };
    wallChecked?: WallLogEntry["checked"];
  }
}

export type WallRouteDeps = {
  /** `requireAccess` of this app, with its failure limiter. */
  access: MiddlewareHandler;
  clock: Clock;
  resolveIp: ClientIpResolver;
  limiters: WallLimiters;
  model: ModelClient;
  /** `undefined`: `clear` and `render` answer `not_configured`. */
  higgsfield: HiggsfieldClient | undefined;
  /** `undefined`: `detect` answers without outlines. */
  outliner?: Outliner | undefined;
  /** `undefined`: `detect` answers without depth. */
  depth?: DepthEstimator | undefined;
  newIdempotencyKey: () => string;
  /** Overrides for `clear`, used by tests. */
  clear?: Pick<FinishClearDeps, "downloadOptions">;
  /** Overrides for `render`, used by tests. */
  render?: Pick<FinishRenderDeps, "downloadOptions">;
  /** Overrides for `video`, used by tests. */
  video?: Pick<PollVideoDeps, "downloadOptions">;
  /** `MODEL_PROVIDER=fake`: `render` answers with the sketch pasted into the photo, `video` with a fixed job id and one-second clip; no service is called. */
  fakeRender?: boolean;
  onResult?: (entry: WallLogEntry) => void;
};

/** Counts one call against `limiter`, or throws `rate_limited` with its wait. */
export function admit(limiter: RateLimiter, ip: string): void {
  const admission = limiter.admit(ip);
  if (!admission.allowed) {
    throw new WallError("rate_limited", "Too many requests.", {
      retryAfterSeconds: admission.retryAfterSeconds,
    });
  }
}

/** The id of a video job is Higgsfield's request id: 8-4-4-4-12 hex digits, checked before it goes into any upstream URL. */
const JobIdSchema = z.guid();

/** The job id of the path, or `invalid_input`. */
export function jobIdOf(raw: string): string {
  const parsed = JobIdSchema.safeParse(raw);
  if (!parsed.success) {
    throw new WallError("invalid_input", "The job id is not valid.");
  }
  return parsed.data;
}

const ALIGNMENT_DECIMALS = 4;
export const HTTP_ACCEPTED = 202;
export const HTTP_NO_CONTENT = 204;
export const NO_STORE = { "Cache-Control": "no-store" };

function rounded(alignment: Alignment): Alignment {
  const round = (value: number): number =>
    Number(value.toFixed(ALIGNMENT_DECIMALS));
  return {
    x: { scale: round(alignment.x.scale), offset: round(alignment.x.offset) },
    y: { scale: round(alignment.y.scale), offset: round(alignment.y.offset) },
  };
}

/** The polls: a 202 on one of them is "not yet" and leaves no log line. */
const PENDING_UNLOGGED: ReadonlySet<WallRoute> = new Set([
  "videoPoll",
  "renderPoll",
  "clearPoll",
]);

async function outcomeOf(response: Response): Promise<"ok" | WallErrorCode> {
  if (response.status < 400) return "ok";
  try {
    const body = (await response.clone().json()) as {
      error: { code: WallErrorCode };
    };
    return body.error.code;
  } catch {
    return "internal";
  }
}

/** Reports every finished call of `name`, whatever its outcome. */
export function logged(
  name: WallRoute,
  deps: WallRouteDeps,
): MiddlewareHandler {
  return async (c, next) => {
    const started = deps.clock();
    await next();
    // A pending poll is the common case: a job leaves a handful of lines, not a hundred.
    if (PENDING_UNLOGGED.has(name) && c.res.status === HTTP_ACCEPTED) return;
    const call = c.get("wallCall");
    const outlines = c.get("wallOutlines");
    const depths = c.get("wallDepths");
    const alignment = c.get("wallAlignment");
    const edgeShifts = c.get("wallEdgeShifts");
    const arranged = c.get("wallArranged");
    const checked = c.get("wallChecked");
    deps.onResult?.({
      route: name,
      outcome: await outcomeOf(c.res),
      durationMs: deps.clock() - started,
      ...(call === undefined
        ? {}
        : {
            model: call.model,
            ...(call.requestId === undefined
              ? {}
              : { requestId: call.requestId }),
            ...(call.prompt === undefined ? {} : { prompt: call.prompt }),
          }),
      ...(outlines === undefined ? {} : { outlines }),
      ...(depths === undefined ? {} : { depths }),
      ...(alignment === undefined ? {} : { alignment: rounded(alignment) }),
      ...(edgeShifts === undefined ? {} : { edgeShifts }),
      ...(arranged === undefined ? {} : { arranged }),
      ...(checked === undefined ? {} : { checked }),
    });
  };
}
