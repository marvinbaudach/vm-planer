// Stage 0 render probe. Usage: see probe/README.md.
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHiggsfieldClient } from "../src/higgsfield/client.ts";
import { HiggsfieldConfigError } from "../src/higgsfield/errors.ts";
import {
  CLEAR_MODEL_CANDIDATES,
  MODELS,
  RENDER_MODEL_CANDIDATES,
  supportsReferenceCount,
} from "../src/higgsfield/models.ts";
import type { ModelId } from "../src/higgsfield/models.ts";
import type { HiggsfieldClient } from "../src/higgsfield/types.ts";
import { toUploadPng } from "../src/image/prepare.ts";
import {
  cropRegion,
  overlaySketch,
  readImageSize,
  resizeTo,
} from "../src/image/region.ts";
import type { ImageSize, PixelRect } from "../src/image/region.ts";
import { parseProbeArgs } from "../src/probe/args.ts";
import type { ProbeArgs } from "../src/probe/args.ts";
import { runModelCall } from "../src/probe/call.ts";
import type { CallDeps, CallRecord, CallStage } from "../src/probe/call.ts";
import { CaseSchema } from "../src/probe/case.ts";
import type { CaseSpec } from "../src/probe/case.ts";
import { CaseFileError, loadCaseFiles } from "../src/probe/case-files.ts";
import type { CaseFiles } from "../src/probe/case-files.ts";
import { planCrop } from "../src/probe/crop-plan.ts";
import type { CropPlan } from "../src/probe/crop-plan.ts";
import {
  EXIT_INTERRUPTED,
  cancelOpenRequests,
  createInterruptHandler,
} from "../src/probe/interrupt.ts";
import {
  buildClearPrompt,
  buildProbeRenderPrompt,
  framedForCrop,
} from "../src/probe/prompts.ts";
import {
  describeAspectAdjustment,
  processResult,
} from "../src/probe/result.ts";

const EXIT_FAILED = 1;
const EXIT_USAGE = 2;
const MARGIN_FRACTION = 0.15;
const FEATHER_PX = 6;
const PNG = "image/png";
const RUN_SUFFIX_BYTES = 3;

type StageImage = {
  readonly model: ModelId;
  /** The model's output as downloaded. */
  readonly raw: Buffer;
  /** The full photo with that output pasted in. */
  readonly bytes: Buffer;
};

class UsageError extends Error {}

function log(message: string): void {
  console.log(message);
}

async function loadCase(caseDir: string): Promise<CaseSpec> {
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(path.join(caseDir, "case.json"), "utf8"));
  } catch (error) {
    throw new UsageError(
      `Cannot read ${path.join(caseDir, "case.json")}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const parsed = CaseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new UsageError(`case.json is invalid:\n${parsed.error.message}`);
  }
  return parsed.data;
}

/** One-second resolution plus a random suffix: two runs in the same second must not share a folder. */
function runFolderName(): string {
  const stamp = new Date()
    .toISOString()
    .replaceAll(":", "-")
    .replace(/\..*$/, "");
  return `${stamp}-${randomBytes(RUN_SUFFIX_BYTES).toString("hex")}`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function main(): Promise<number> {
  let args: ProbeArgs;
  try {
    args = parseProbeArgs(process.argv.slice(2));
  } catch (error) {
    console.error(messageOf(error));
    return EXIT_USAGE;
  }
  const apiKey = process.env.HF_API_KEY;
  if (apiKey === undefined || apiKey.trim() === "") {
    console.error(
      "HF_API_KEY is not set. Put it into apps/api/.env (see .env.example) or export it, then run again.",
    );
    return EXIT_USAGE;
  }

  // Everything that can be wrong with the inputs is found before the first paid call.
  const caseDir = path.resolve(args.caseDir);
  const clearModels = args.skipClear
    ? []
    : (args.models ?? CLEAR_MODEL_CANDIDATES);
  const renderModels = args.models ?? RENDER_MODEL_CANDIDATES;
  let spec: CaseSpec;
  let files: CaseFiles;
  let client: HiggsfieldClient;
  let size: ImageSize;
  let plan: CropPlan;
  let originalCrop: Buffer;
  try {
    spec = await loadCase(caseDir);
    files = await loadCaseFiles(caseDir, spec);
    client = createHiggsfieldClient({
      apiKey,
      // Only for pointing the probe at a local fake; the default is the real service.
      baseUrl: process.env.HF_BASE_URL,
    });
    try {
      size = await readImageSize(files.photo);
      plan = planCrop(spec.region, size, MARGIN_FRACTION, [
        ...clearModels,
        ...renderModels,
      ]);
      originalCrop = await cropRegion(files.photo, plan.cropRect);
    } catch (error) {
      throw new UsageError(`The photo cannot be used: ${messageOf(error)}`);
    }
  } catch (error) {
    if (
      error instanceof UsageError ||
      error instanceof CaseFileError ||
      error instanceof HiggsfieldConfigError
    ) {
      console.error(error.message);
      return EXIT_USAGE;
    }
    throw error;
  }
  const { cropRect, regionRect } = plan;
  const cropSize: ImageSize = {
    width: cropRect.width,
    height: cropRect.height,
  };
  const cropRatio = cropRect.width / cropRect.height;

  const outDir = path.join(caseDir, "out", runFolderName());
  await mkdir(outDir, { recursive: true });
  const save = async (
    name: string,
    data: Uint8Array | string,
  ): Promise<void> => {
    await writeFile(path.join(outDir, name), data);
  };

  const controller = new AbortController();
  const openRequests = new Set<string>();
  const deps: CallDeps = {
    client,
    signal: controller.signal,
    openRequests,
    newIdempotencyKey: randomUUID,
  };
  const records: CallRecord[] = [];

  const cancelling = new Set<string>();
  const cancelOpen = (): Promise<void> =>
    cancelOpenRequests(client, openRequests, log, cancelling);
  const { onSigint, wasInterrupted } = createInterruptHandler({
    controller,
    cancelOpen,
    cancelling,
    log,
    exit: (code) => process.exit(code),
  });
  process.on("SIGINT", onSigint);

  const writeReport = async (extra: Record<string, unknown>): Promise<void> => {
    await save(
      "report.json",
      `${JSON.stringify({ caseDir, args, interrupted: wasInterrupted(), ...extra, calls: records }, null, 2)}\n`,
    );
  };

  await save("crop-original.png", originalCrop);
  log(
    `Photo ${String(size.width)}x${String(size.height)}, crop ${JSON.stringify(cropRect)}${plan.grownTo === undefined ? "" : ` (grown to ${plan.grownTo})`}`,
  );

  const runStage = async (
    stage: CallStage,
    models: readonly ModelId[],
    prompt: string,
    imageUrls: readonly string[],
    base: Buffer,
  ): Promise<readonly StageImage[]> => {
    log(`${stage}: ${models.join(", ")}`);
    const outcomes = await Promise.all(
      models.map(async (id): Promise<StageImage | undefined> => {
        const model = MODELS[id];
        if (!supportsReferenceCount(id, imageUrls.length)) {
          records.push({
            stage,
            model: id,
            status: "skipped",
            durationMs: 0,
            error: `${String(imageUrls.length)} references, model takes ${String(model.maxReferenceImages)}`,
          });
          log(`  ${id}: skipped (too many references)`);
          return undefined;
        }
        const outcome = await runModelCall(deps, stage, model, {
          prompt,
          imageUrls,
          aspectRatio: cropRatio,
        });
        let record = outcome.record;
        let result: StageImage | undefined;
        if (outcome.image !== undefined) {
          const rawName = `${stage}-raw-${id}.png`;
          const fullName = `${stage === "clear" ? "cleared" : "render"}-${id}.png`;
          try {
            const processed = await processResult(
              base,
              outcome.image,
              cropRect,
              FEATHER_PX,
            );
            await save(rawName, outcome.image);
            await save(fullName, processed.full);
            record = {
              ...record,
              outputFile: fullName,
              outputSize: processed.outputSize,
              aspectDeviation: processed.aspectDeviation,
              aspectAdjusted: processed.aspectAdjusted,
            };
            if (processed.aspectAdjusted) {
              console.warn(
                `  warning: ${describeAspectAdjustment(id, processed.aspectDeviation)}`,
              );
            }
            result = { model: id, raw: outcome.image, bytes: processed.full };
          } catch (error) {
            record = {
              ...record,
              status: "error",
              error: `Result could not be processed: ${messageOf(error)}`,
            };
          }
        }
        records.push(record);
        log(
          `  ${id}: ${record.status} in ${String(record.durationMs)} ms${record.error === undefined ? "" : ` (${record.error})`}`,
        );
        return result;
      }),
    );
    return outcomes.filter((entry): entry is StageImage => entry !== undefined);
  };

  const upload = (bytes: Uint8Array): Promise<string> =>
    client.uploadImage(bytes, PNG, controller.signal);

  try {
    // 2. Clear.
    let renderBase: Buffer = files.photo;
    let clearedCrop: Buffer = originalCrop;
    if (!args.skipClear) {
      const clearPrompt = buildClearPrompt(spec);
      await save("prompt-clear.txt", `${clearPrompt}\n`);
      const cropUrl = await upload(await toUploadPng(originalCrop));
      const cleared = await runStage(
        "clear",
        clearModels,
        clearPrompt,
        [cropUrl],
        files.photo,
      );
      const order = clearModels.map((id) =>
        cleared.find((entry) => entry.model === id),
      );
      const first = order.find((entry) => entry !== undefined);
      if (first === undefined || controller.signal.aborted) {
        log("No cleared image: render stage skipped.");
        await writeReport({
          cropRect,
          cropGrownTo: plan.grownTo,
          stage: wasInterrupted() ? "interrupted" : "clear-failed",
        });
        return wasInterrupted() ? EXIT_INTERRUPTED : EXIT_FAILED;
      }
      log(`Rendering on the cleared area of ${first.model}.`);
      renderBase = first.bytes;
      // The raw output, not a cut from the blended photo: its outer band would still be the original.
      clearedCrop = await resizeTo(first.raw, cropSize);
    }
    await save("cleared-crop.png", clearedCrop);

    // 3. Sketch overlay, then render.
    const innerRect: PixelRect = {
      left: regionRect.left - cropRect.left,
      top: regionRect.top - cropRect.top,
      width: regionRect.width,
      height: regionRect.height,
    };
    const overlay = await overlaySketch(clearedCrop, files.sketch, innerRect);
    await save("sketch-overlay.png", overlay);

    const refUrls = await Promise.all(
      [
        await toUploadPng(clearedCrop),
        await toUploadPng(overlay),
        ...files.productUploads,
      ].map(upload),
    );

    if (controller.signal.aborted) {
      // Ctrl-C during the uploads: submitting now would only start jobs we cancel at once.
      await writeReport({
        cropRect,
        cropGrownTo: plan.grownTo,
        regionRect,
        stage: "interrupted-before-render",
      });
      return EXIT_INTERRUPTED;
    }

    const renderPrompt = buildProbeRenderPrompt(
      framedForCrop(spec, innerRect, cropRect),
      { areaCleared: !args.skipClear },
    );
    await save("prompt-render.txt", `${renderPrompt}\n`);
    const renders = await runStage(
      "render",
      renderModels,
      renderPrompt,
      refUrls,
      renderBase,
    );
    await writeReport({
      cropRect,
      cropGrownTo: plan.grownTo,
      regionRect,
      referenceImages: refUrls.length,
    });
    log(`Done. Results in ${outDir}`);
    if (wasInterrupted()) return EXIT_INTERRUPTED;
    return renders.length > 0 ? 0 : EXIT_FAILED;
  } catch (error) {
    if (wasInterrupted()) {
      // Ctrl-C cut a request short: that is the interruption, not a failure of its own.
      await writeReport({
        cropRect,
        cropGrownTo: plan.grownTo,
        stage: "interrupted",
      });
      return EXIT_INTERRUPTED;
    }
    console.error(messageOf(error));
    await writeReport({
      cropRect,
      cropGrownTo: plan.grownTo,
      fatal: messageOf(error),
    });
    return EXIT_FAILED;
  } finally {
    // Anything still open (timeouts, failures mid-poll) keeps costing money.
    await cancelOpen();
  }
}

process.exitCode = await main();
