import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { RulesRequestSchema } from "@vm-planner/core";
import { createApp } from "./app.ts";
import { createFileCache } from "./cache.ts";
import { systemClock } from "./clock.ts";
import { createDepthEstimator } from "./depth/estimator.ts";
import type { DepthEstimator } from "./depth/estimator.ts";
import { depthFilePresent, loadDepthSession } from "./depth/session.ts";
import { EnvError, loadEnv, type Env } from "./env.ts";
import { createHiggsfieldClient } from "./higgsfield/client.ts";
import { HiggsfieldConfigError } from "./higgsfield/errors.ts";
import type { HiggsfieldClient } from "./higgsfield/types.ts";
import { createModel } from "./model/create.ts";
import type { RulesLogEntry } from "./routes/rules.ts";
import { createOutliner } from "./segment/outlines.ts";
import { loadSessions, modelFilesPresent } from "./segment/session.ts";
import type { Outliner } from "./segment/types.ts";
import type { WallLogEntry } from "./routes/wall.ts";

/** The segmentation and depth models; `apps/api/models` next to `src`, in the image as well. */
const MODELS_DIR = fileURLToPath(new URL("../models", import.meta.url));

/**
 * Imports every dependency without listening. It proves that Node's
 * type stripping resolves `@vm-planner/core` through the pnpm symlink, and,
 * when the model files are there, that `onnxruntime-node` and the models (the two
 * segmentation models, the depth model) load on this platform.
 */
async function smoke(): Promise<void> {
  const anthropic = await import("@anthropic-ai/sdk");
  if (typeof RulesRequestSchema.safeParse !== "function") {
    throw new Error("@vm-planner/core did not load.");
  }
  if (typeof anthropic.default !== "function") {
    throw new Error("@anthropic-ai/sdk did not load.");
  }
  if (modelFilesPresent(MODELS_DIR)) {
    await loadSessions(MODELS_DIR);
    console.log("segmentation models loaded");
  }
  if (depthFilePresent(MODELS_DIR)) {
    await loadDepthSession(MODELS_DIR);
    console.log("depth model loaded");
  }
  console.log("smoke ok");
}

/** Without `HF_API_KEY` there is no client, and `POST /api/wall/clear` answers `not_configured`. */
function createHiggsfield(env: Env): HiggsfieldClient | undefined {
  return env.hfApiKey === undefined
    ? undefined
    : createHiggsfieldClient({ apiKey: env.hfApiKey });
}

/** Without both model files there is no outliner, and detect answers boxes only. */
function createWallOutliner(): Outliner | undefined {
  const outliner = createOutliner(MODELS_DIR, {
    onError: (error) => {
      logError(error instanceof Error ? error : new Error(String(error)));
    },
  });
  if (outliner === undefined) {
    console.log(
      JSON.stringify({ event: "outliner", enabled: false, dir: MODELS_DIR }),
    );
  }
  return outliner;
}

/** Without the depth model file there is no estimator, and detect answers without depth. */
function createWallDepth(): DepthEstimator | undefined {
  const depth = createDepthEstimator(MODELS_DIR, {
    onError: (error) => {
      logError(error instanceof Error ? error : new Error(String(error)));
    },
  });
  if (depth === undefined) {
    console.log(
      JSON.stringify({ event: "depth", enabled: false, dir: MODELS_DIR }),
    );
  }
  return depth;
}

/** One JSON line per wall call: route, outcome, duration, model and job id, and for a render the prompt text. No photo, token or IP. */
function logWallResult(entry: WallLogEntry): void {
  console.log(JSON.stringify({ event: "wall", ...entry }));
}

/** One JSON line per request: no guideline, token or IP. */
function logRulesResult(entry: RulesLogEntry): void {
  console.log(JSON.stringify({ event: "rules", ...entry }));
}

/** Unexpected exceptions: name and message only, never the request. */
function logError(error: Error): void {
  console.error(
    JSON.stringify({
      event: "error",
      name: error.name,
      message: error.message,
    }),
  );
}

function listen(): void {
  let env;
  try {
    env = loadEnv(process.env);
  } catch (error) {
    if (!(error instanceof EnvError)) throw error;
    console.error(`Invalid environment:\n${error.message}`);
    process.exit(1);
  }
  let higgsfield: HiggsfieldClient | undefined;
  try {
    higgsfield = createHiggsfield(env);
  } catch (error) {
    if (!(error instanceof HiggsfieldConfigError)) throw error;
    console.error(`Invalid HF_API_KEY: ${error.message}`);
    process.exit(1);
  }
  const app = createApp({
    env,
    model: createModel(env),
    cache: createFileCache(env.cacheDir),
    clock: systemClock,
    wall: {
      higgsfield,
      outliner: createWallOutliner(),
      depth: createWallDepth(),
    },
    onRulesResult: logRulesResult,
    onWallResult: logWallResult,
    onError: logError,
  });
  serve({ fetch: app.fetch, port: env.port, hostname: env.host }, (info) => {
    console.log(`api listening on http://${info.address}:${String(info.port)}`);
  });
}

// Only the entry point starts anything; tests import `createApp` from app.ts.
// Both sides go through realpath, so symlinked paths and
// `--preserve-symlinks-main` still match instead of silently doing nothing.
function isEntryPoint(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
}

if (isEntryPoint()) {
  if (process.argv.includes("--smoke")) {
    smoke().catch((error: unknown) => {
      console.error(error);
      process.exit(1);
    });
  } else {
    listen();
  }
}
