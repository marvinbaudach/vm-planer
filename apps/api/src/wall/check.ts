import {
  ALL_PRODUCTS,
  type BrandStandards,
  type Region,
} from "@vm-planner/wall";
import { openImage } from "../image/open.ts";
import { readImageSize, regionToPixels } from "../image/region.ts";
import {
  ModelTimeoutError,
  ModelUnavailableError,
  type ModelClient,
  type ModelImage,
  type ModelRequest,
} from "../model/types.ts";
import {
  CHECK_IMAGE_MAX_SIDE,
  CHECK_JPEG_QUALITY,
  CHECK_TIMEOUT_MS,
  MAX_CHECK_FINDINGS,
  MAX_FINDING_FIX_CHARS,
  MAX_FINDING_TEXT_CHARS,
} from "./config.ts";
import {
  CHECK_KINDS,
  CHECK_SEVERITIES,
  checkStandards,
  checkSystem,
  checkTool,
  checkUserText,
  type CheckKind,
  type CheckSeverity,
} from "./check-prompt.ts";
import { WallError } from "./errors.ts";
import { oneLine } from "./render-arrangement.ts";
import type { RenderSpec } from "./render-upload.ts";

/** One departure of the render from the plan. */
export type CheckFinding = {
  kind: CheckKind;
  severity: CheckSeverity;
  /** For the planner, in the language of the request's `spec.lang` (German when absent). */
  text: string;
  /** English, an instruction for the image model. */
  fix: string;
};

export type CheckVerdict = "ok" | "major" | "minor";

export type RenderCheck = {
  verdict: CheckVerdict;
  findings: CheckFinding[];
  stats: {
    /** Model calls made: 1 or 2. */
    attempts: number;
    /** Entries of the accepted answer that broke the form and were left out. */
    dropped: number;
  };
};

export type CheckInput = {
  /** The finished picture: the whole photo with the rendered region in it. */
  picture: Uint8Array;
  /** The sketch that went with the render, the region only. */
  sketch: Uint8Array;
  spec: Pick<RenderSpec, "region" | "arrangement" | "lang">;
  /** The standards of the wall's brand (`standardsOf` its collection); none for a plain check. */
  standards?: BrandStandards;
  model: ModelClient;
};

/** The model is asked once, and once more when its answer is unusable. */
const MAX_ATTEMPTS = 2;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isOneOf = <T extends string>(
  list: readonly T[],
  value: unknown,
): value is T => list.some((item) => item === value);

const jpegImage = (jpeg: Buffer): ModelImage => ({
  mediaType: "image/jpeg",
  base64: jpeg.toString("base64"),
});

/**
 * The two pictures the model compares, plan first: the sketch as it was sent,
 * and the region of the finished picture (no margin) fitted inside
 * `CHECK_IMAGE_MAX_SIDE`, never enlarged. Both flattened on white, as JPEG.
 */
export async function checkImages(
  picture: Uint8Array,
  sketch: Uint8Array,
  region: Region,
): Promise<readonly [ModelImage, ModelImage]> {
  const rect = regionToPixels(region, await readImageSize(picture), 0);
  const rendered = await (
    await openImage(picture)
  )
    .rotate()
    .extract(rect)
    .resize({
      width: CHECK_IMAGE_MAX_SIDE,
      height: CHECK_IMAGE_MAX_SIDE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: CHECK_JPEG_QUALITY })
    .toBuffer();
  const plan = await (
    await openImage(sketch)
  )
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: CHECK_JPEG_QUALITY })
    .toBuffer();
  return [jpegImage(plan), jpegImage(rendered)];
}

/** At most `limit` UTF-16 units, trimmed, without a split surrogate pair at the end. */
function cut(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const head = text.slice(0, limit);
  const last = head.charCodeAt(head.length - 1);
  const isHighSurrogate = last >= 0xd800 && last <= 0xdbff;
  return (isHighSurrogate ? head.slice(0, -1) : head).trim();
}

/** What may not stand right before «…»: space, comma, semicolon, colon, dashes, opening bracket or quote. */
const DANGLING_TAIL = /[\s,;:–—(«“-]+$/;

/**
 * A sentence of at most `limit` UTF-16 units. A longer one is cut at the last word boundary that
 * leaves room for «…», loses a bracket or quote the cut leaves open together with the words inside it, then the
 * punctuation a cut leaves dangling (a comma, a dash), and ends with «…»; one without a boundary is cut as `cut` does, then ends
 * with «…» too.
 */
function cutSentence(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const boundary = text.slice(0, limit).lastIndexOf(" ");
  if (boundary > 0) {
    const head = withoutOpenBracket(text.slice(0, boundary));
    return `${head.replace(DANGLING_TAIL, "")}…`;
  }
  return `${cut(text, limit - 1)}…`;
}

/** The text before a bracket or quote the cut left open, or the text itself when none is open. */
function withoutOpenBracket(head: string): string {
  const open = Math.max(
    head.lastIndexOf("(") > head.lastIndexOf(")") ? head.lastIndexOf("(") : -1,
    head.lastIndexOf("«") > head.lastIndexOf("»") ? head.lastIndexOf("«") : -1,
    head.lastIndexOf("“") > head.lastIndexOf("”") ? head.lastIndexOf("“") : -1,
  );
  return open > 0 ? head.slice(0, open) : head;
}

/** An entry in the contract's form, or `undefined` when it breaks it. */
function readFinding(entry: unknown): CheckFinding | undefined {
  if (!isRecord(entry)) return undefined;
  const { kind, severity, text, fix } = entry;
  if (!isOneOf(CHECK_KINDS, kind) || !isOneOf(CHECK_SEVERITIES, severity)) {
    return undefined;
  }
  if (typeof text !== "string" || typeof fix !== "string") return undefined;
  const sentence = oneLine(text.replaceAll("ß", "ss"));
  const instruction = oneLine(fix);
  if (sentence === "" || instruction === "") return undefined;
  return {
    kind,
    severity,
    text: cutSentence(sentence, MAX_FINDING_TEXT_CHARS),
    fix: cut(instruction, MAX_FINDING_FIX_CHARS),
  };
}

/** The findings of a usable answer, or `undefined` when it has no `findings` array. */
function readFindings(
  input: unknown,
): { findings: CheckFinding[]; dropped: number } | undefined {
  if (!isRecord(input) || !Array.isArray(input["findings"])) return undefined;
  const entries = input["findings"] as unknown[];
  const read = entries.flatMap((entry) => readFinding(entry) ?? []);
  const major = read.filter((finding) => finding.severity === "major");
  const minor = read.filter((finding) => finding.severity === "minor");
  return {
    findings: [...major, ...minor].slice(0, MAX_CHECK_FINDINGS),
    dropped: entries.length - read.length,
  };
}

export function verdictOf(findings: readonly CheckFinding[]): CheckVerdict {
  if (findings.length === 0) return "ok";
  return findings.some((finding) => finding.severity === "major")
    ? "major"
    : "minor";
}

async function ask(model: ModelClient, request: ModelRequest) {
  try {
    return await model.callTool(request);
  } catch (error) {
    if (error instanceof ModelTimeoutError) {
      throw new WallError(
        "model_timeout",
        "The model did not answer in time.",
        { cause: error },
      );
    }
    if (error instanceof ModelUnavailableError) {
      throw new WallError("model_failed", "The model call failed.", {
        cause: error,
      });
    }
    throw error;
  }
}

/**
 * Compares the render with the plan: the model sees the sketch (image 1) and
 * the same region of the finished picture (image 2) and names every departure.
 * The answer is read leniently, an entry that breaks the form is dropped on its
 * own, and the verdict is computed here, not by the model. An answer without a
 * tool call or without a `findings` array is asked for once more with the same
 * request; a second one is `model_failed`. A timeout is `model_timeout` and not
 * retried; an unavailable model is `model_failed`.
 */
export async function checkRender(input: CheckInput): Promise<RenderCheck> {
  const images = await checkImages(
    input.picture,
    input.sketch,
    input.spec.region,
  );
  const standards = checkStandards(input.standards);
  const lang = input.spec.lang ?? "de";
  const system = checkSystem(lang);
  const request: ModelRequest = {
    system: standards === undefined ? [system] : [system, standards],
    messages: [
      {
        role: "user",
        text: checkUserText(input.spec.arrangement ?? [], ALL_PRODUCTS, lang),
        images,
      },
    ],
    tool: checkTool(lang),
    timeoutMs: CHECK_TIMEOUT_MS,
    lang,
  };
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const response = await ask(input.model, request);
    const read = readFindings(response.toolCall?.input);
    if (read !== undefined) {
      return {
        verdict: verdictOf(read.findings),
        findings: read.findings,
        stats: { attempts: attempt, dropped: read.dropped },
      };
    }
  }
  throw new WallError("model_failed", "The model gave no usable check.");
}
