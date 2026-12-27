import type { Clock } from "../clock.ts";
import { createRateLimiter, type RateLimiter } from "../rate-limit.ts";
import { WALL_LIMITS, type WallRoute } from "./config.ts";

export type WallLimiters = Readonly<Record<WallRoute, RateLimiter>>;

/** One limiter per route, each with its own counts (`WALL_LIMITS`). */
export function createWallLimiters(clock: Clock): WallLimiters {
  const limiterFor = (route: WallRoute): RateLimiter =>
    createRateLimiter({ ...WALL_LIMITS[route], clock });
  return {
    photo: limiterFor("photo"),
    detect: limiterFor("detect"),
    clear: limiterFor("clear"),
    render: limiterFor("render"),
    renderCheck: limiterFor("renderCheck"),
    arrange: limiterFor("arrange"),
    video: limiterFor("video"),
    videoPoll: limiterFor("videoPoll"),
    videoCancel: limiterFor("videoCancel"),
    renderPoll: limiterFor("renderPoll"),
    renderResult: limiterFor("renderResult"),
    renderCancel: limiterFor("renderCancel"),
    clearPoll: limiterFor("clearPoll"),
    clearResult: limiterFor("clearResult"),
    clearCancel: limiterFor("clearCancel"),
  };
}
