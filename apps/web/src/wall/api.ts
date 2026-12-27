import {
  DepthSchema,
  FixtureTypeSchema,
  OutlineSchema,
  ProposalSchema,
  RenderCheckSchema,
  type Arrangement,
  type CollectionId,
  type DetectedDraft,
  type DetectedFixture,
  type Fixture,
  type Foreground,
  type Light,
  type Proposal,
  type Region,
  type RenderCheck,
} from "@vm-planner/wall";
import { z } from "zod";
import { awaitJob, type PollOutcome } from "./api-job.ts";
import { currentLang } from "./lang.ts";

/** The codes of the server's error body, plus `network` for a call that never got an answer. */
export type ApiErrorCode =
  | "invalid_input"
  | "unauthorized"
  | "photo_too_large"
  | "unsupported_photo"
  | "content_rejected"
  | "rate_limited"
  | "internal"
  | "model_failed"
  | "not_configured"
  | "model_timeout"
  | "network";

export type ApiResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly code: ApiErrorCode;
      readonly retryAfterSeconds?: number;
    };

/** A product photo sent as a reference, with the product's name, its colour name and how its fabric looks. */
export type RefImage = {
  readonly name: string;
  readonly blob: Blob;
  /** The product's `fabricLook`, in English; the server validates it, the render prompt does not use it. */
  readonly look?: string;
  /** The product's `colorName` as the label gives it; the render prompt names it with the photo. */
  readonly colorName?: string;
};

export type RenderRequest = {
  /** The cleared working photo. */
  readonly photo: Blob;
  /** The region only, drawn by `exportSketch`. */
  readonly sketch: Blob;
  readonly region: Region;
  readonly light: Light;
  /** 0 to 8 product photos; their names go to the server in this order. */
  readonly refs: readonly RefImage[];
  /** Every fixture of the area in words, with pieces or without, left to right; the server adds it to the prompt. */
  readonly arrangement?: Arrangement;
  /** 0 to 4 corrections of an earlier check; they go into `spec` only when there are any. */
  readonly corrections?: readonly string[];
  /** A setup render: furniture only, no products; the arrangement still lists the furniture. */
  readonly setup?: boolean;
  /** The wall's collection; the server adds the brand's standards to the prompt. Left out when absent. */
  readonly collection?: CollectionId;
  /** The planner's hint for the render; left out when there is none. */
  readonly note?: string;
};

/** What the check compares: the finished picture with the plan it was made from. */
export type CheckRequest = {
  /** The finished picture: the whole photo with the rendered region in it. */
  readonly picture: Blob;
  /** The sketch that went with the render. */
  readonly sketch: Blob;
  readonly region: Region;
  readonly light: Light;
  readonly arrangement: Arrangement;
  /** The wall's collection; the server adds the brand's standards to the check. Left out when absent. */
  readonly collection?: CollectionId;
};

export type WallApi = {
  /** The upload becomes the working photo: rotated, at most 2048 px, PNG. */
  readonly preparePhoto: (
    file: File,
    signal?: AbortSignal,
  ) => Promise<ApiResult<Blob>>;
  readonly detect: (
    photo: Blob,
    region: Region,
    signal?: AbortSignal,
  ) => Promise<ApiResult<readonly DetectedDraft[]>>;
  readonly clear: (
    photo: Blob,
    region: Region,
    detected: readonly DetectedFixture[],
    /** Also remove what is not on the list; `false` removes the merchandise only. */
    removeUnlisted: boolean,
    signal?: AbortSignal,
  ) => Promise<ApiResult<Blob>>;
  /** The full photo with the rendered region pasted in. */
  readonly render: (
    request: RenderRequest,
    signal?: AbortSignal,
  ) => Promise<ApiResult<Blob>>;
  /** The render compared with the sketch and the stocking list; the findings, major first. */
  readonly checkRender: (
    request: CheckRequest,
    signal?: AbortSignal,
  ) => Promise<ApiResult<RenderCheck>>;
  /**
   * The AI's stocking of the fixtures' slots by the brand guideline. What the fixtures' slots
   * hold now is ignored by the server.
   */
  readonly arrange: (
    guideline: string,
    fixtures: readonly Fixture[],
    collection: CollectionId,
    signal?: AbortSignal,
  ) => Promise<ApiResult<Proposal>>;
  /**
   * The promo clip (mp4) of a shown version's image: the full photo with the render in it. Starts
   * a job and polls for it; the abort cancels the job. `foreground` says which of mannequin and
   * table the image shows, for the prompt; it goes with the start request.
   */
  readonly video: (
    image: Blob,
    foreground: Foreground,
    signal?: AbortSignal,
  ) => Promise<ApiResult<Blob>>;
};

export type WallApiOptions = {
  readonly fetch: typeof globalThis.fetch;
};

export const PHOTO_TIMEOUT_MS = 60_000;
export const DETECT_TIMEOUT_MS = 45_000;
/**
 * A render and a clear are jobs the page polls, like the promo clip: one silent request of 50 to
 * 100 s is cut by a path that closes quiet connections at 60 s.
 */
/** The start request: the upload and the submission. */
export const JOB_START_TIMEOUT_MS = 120_000;
/** The pause before every status request, the first one included. */
export const JOB_POLL_INTERVAL_MS = 3_000;
/** One status request. */
export const JOB_POLL_TIMEOUT_MS = 30_000;
/** The request that collects the result: the photo goes up again, the picture comes down. */
export const JOB_RESULT_TIMEOUT_MS = 60_000;
/** A thrown result request is repeated this often before the call is `network`. */
export const JOB_RESULT_RETRIES = 2;
/** No status request starts later than this after the start; the job is cancelled then. */
export const JOB_DEADLINE_MS = 300_000;
/** Status requests without an answer in a row that are tolerated. */
export const JOB_POLL_FAILURES = 5;
/** The server allows the model 45 s for each of at most two attempts. */
export const ARRANGE_TIMEOUT_MS = 100_000;
/** The server allows the model 45 s for each of at most two attempts. */
export const CHECK_TIMEOUT_MS = 100_000;
/**
 * The promo clip is a job the page polls, never one long silent request: a path that closes quiet
 * connections cuts it at 60 s.
 */
/** The start request: the upload and the submission. */
export const VIDEO_START_TIMEOUT_MS = 120_000;
/** The pause before every poll, the first one included. */
export const VIDEO_POLL_INTERVAL_MS = 5_000;
/** One poll, the clip's body included. */
export const VIDEO_POLL_TIMEOUT_MS = 120_000;
/** No poll starts later than this after the start; the job is cancelled then. */
export const VIDEO_DEADLINE_MS = 600_000;
/** Polls without an answer in a row that are tolerated: a poll is free and idempotent. */
export const VIDEO_POLL_FAILURES = 5;

const HTTP_ACCEPTED = 202;
const PNG_TYPE = "image/png";

/**
 * The language of the texts the model writes (the stocking's reasons and notes, the check's
 * findings): the page's language at the time of the request. The server reads German when
 * `lang` is absent, so only English is sent and a German request stays what it was.
 */
const langPart = (): { readonly lang?: "en" } =>
  currentLang() === "en" ? { lang: "en" } : {};
const MP4_TYPE = "video/mp4";

const REF_EXTENSIONS: ReadonlyMap<string, string> = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/webp", "webp"],
]);

const STATUS_CODES: ReadonlyMap<number, ApiErrorCode> = new Map([
  [400, "invalid_input"],
  [401, "unauthorized"],
  [413, "photo_too_large"],
  [415, "unsupported_photo"],
  [422, "content_rejected"],
  [429, "rate_limited"],
  [500, "internal"],
  [502, "model_failed"],
  [503, "not_configured"],
  [504, "model_timeout"],
]);

const KNOWN_CODES: ReadonlySet<string> = new Set(STATUS_CODES.values());

const ErrorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    retryAfterSeconds: z.number().positive().optional(),
  }),
});

const JobStartBodySchema = z.object({ jobId: z.string().min(1) });

const DetectBodySchema = z.object({
  detected: z.array(
    z.object({
      type: FixtureTypeSchema,
      x: z.number(),
      width: z.number(),
      // The box's vertical extent is optional: an answer without it is still a list.
      y: z.number().optional(),
      height: z.number().optional(),
      // An invalid outline is dropped, the entry stays: the box is all there is then.
      outline: OutlineSchema.optional().catch(undefined),
      // Measured depth; an invalid value is dropped, the entry stays (it starts on the wall).
      depth: DepthSchema.optional().catch(undefined),
      // Reported empty by the detection; anything but a boolean is dropped, the entry stays.
      empty: z.boolean().optional().catch(undefined),
    }),
  ),
});

/** What the clear routes read of an entry: its place, `keep`, and the box and `empty` where it has them. */
const clearEntry = ({
  type,
  x,
  width,
  keep,
  y,
  height,
  empty,
}: DetectedFixture): object => ({
  type,
  x,
  width,
  keep,
  ...(y === undefined || height === undefined ? {} : { y, height }),
  ...(empty === undefined ? {} : { empty }),
});

const fail = (
  code: ApiErrorCode,
  retryAfterSeconds?: number,
): ApiResult<never> =>
  retryAfterSeconds === undefined
    ? { ok: false, code }
    : { ok: false, code, retryAfterSeconds };

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/** The error of a non-200 answer: the body's code when it is one we know, else by status. */
async function errorResult(response: Response): Promise<ApiResult<never>> {
  const body = ErrorBodySchema.safeParse(await readJson(response));
  const bodyCode = body.success ? body.data.error.code : undefined;
  const code =
    bodyCode !== undefined && KNOWN_CODES.has(bodyCode)
      ? (bodyCode as ApiErrorCode)
      : (STATUS_CODES.get(response.status) ?? "model_failed");
  return fail(
    code,
    code === "rate_limited" && body.success
      ? body.data.error.retryAfterSeconds
      : undefined,
  );
}

/** A bare body of this type counts as an answer; any other type or an empty body does not. */
const blobResult =
  (type: string) =>
  async (response: Response): Promise<ApiResult<Blob>> => {
    if (!(response.headers.get("content-type") ?? "").startsWith(type)) {
      return fail("model_failed");
    }
    const blob = await response.blob();
    return blob.size > 0
      ? { ok: true, value: new Blob([blob], { type }) }
      : fail("model_failed");
  };

const pngResult = blobResult(PNG_TYPE);
const mp4Result = blobResult(MP4_TYPE);

async function jobIdResult(response: Response): Promise<ApiResult<string>> {
  const body = JobStartBodySchema.safeParse(await readJson(response));
  return body.success
    ? { ok: true, value: body.data.jobId }
    : fail("model_failed");
}

async function detectResult(
  response: Response,
): Promise<ApiResult<readonly DetectedDraft[]>> {
  const body = DetectBodySchema.safeParse(await readJson(response));
  return body.success
    ? { ok: true, value: body.data.detected }
    : fail("model_failed");
}

async function checkResult(
  response: Response,
): Promise<ApiResult<RenderCheck>> {
  const body = RenderCheckSchema.safeParse(await readJson(response));
  return body.success ? { ok: true, value: body.data } : fail("model_failed");
}

async function arrangeResult(response: Response): Promise<ApiResult<Proposal>> {
  const body = ProposalSchema.safeParse(await readJson(response));
  return body.success ? { ok: true, value: body.data } : fail("model_failed");
}

/** The calls of the wall page to its routes. */
export function createWallApi(options: WallApiOptions): WallApi {
  const { fetch: doFetch } = options;

  async function post<T>(
    path: string,
    body: FormData | string,
    timeoutMs: number,
    signal: AbortSignal | undefined,
    read: (response: Response) => Promise<ApiResult<T>>,
  ): Promise<ApiResult<T>> {
    const timeout = AbortSignal.timeout(timeoutMs);
    try {
      const response = await doFetch(path, {
        method: "POST",
        // A string is a JSON body; a form sets its own content type, with the boundary.
        ...(typeof body === "string"
          ? { headers: { "Content-Type": "application/json" } }
          : {}),
        body,
        signal:
          signal === undefined ? timeout : AbortSignal.any([signal, timeout]),
      });
      return response.ok ? await read(response) : await errorResult(response);
    } catch {
      return fail(timeout.aborted ? "model_timeout" : "network");
    }
  }

  /** Best effort and not waited for: the job is paid either way, a queued one is stopped. */
  function cancelJob(path: string, jobId: string): void {
    doFetch(`${path}/${encodeURIComponent(jobId)}`, {
      method: "DELETE",
      keepalive: true,
    }).catch(() => undefined);
  }

  /**
   * One request of a job: `undefined` when it got no answer at all (a thrown fetch or its own
   * timeout), else the response. A caller's abort counts as no answer; the loop sees the signal.
   */
  async function ask(
    url: string,
    init: RequestInit,
    timeoutMs: number,
    signal: AbortSignal | undefined,
  ): Promise<Response | undefined> {
    const timeout = AbortSignal.timeout(timeoutMs);
    try {
      return await doFetch(url, {
        ...init,
        signal:
          signal === undefined ? timeout : AbortSignal.any([signal, timeout]),
      });
    } catch {
      return undefined;
    }
  }

  /** The poll of the promo video: the clip, or `pending`, or a final error. */
  async function pollVideo(
    jobId: string,
    signal: AbortSignal | undefined,
  ): Promise<PollOutcome<Blob>> {
    const response = await ask(
      `/api/wall/video/${encodeURIComponent(jobId)}`,
      { method: "GET", cache: "no-store" },
      VIDEO_POLL_TIMEOUT_MS,
      signal,
    );
    if (response === undefined) return "unanswered";
    if (response.status === HTTP_ACCEPTED) return "pending";
    try {
      return response.ok
        ? await mp4Result(response)
        : await errorResult(response);
    } catch {
      return "unanswered";
    }
  }

  /**
   * The poll of a render or a clear: the status, and once it says ready the result request,
   * which sends `form` again (the server keeps no photo). A thrown result request is repeated up
   * to `JOB_RESULT_RETRIES` times, then the call is `network`; a 202 goes back to polling.
   */
  async function pollImage(
    path: string,
    jobId: string,
    form: () => FormData,
    signal: AbortSignal | undefined,
  ): Promise<PollOutcome<Blob>> {
    const base = `${path}/${encodeURIComponent(jobId)}`;
    const status = await ask(
      base,
      { method: "GET", cache: "no-store" },
      JOB_POLL_TIMEOUT_MS,
      signal,
    );
    if (status === undefined) return "unanswered";
    if (status.status === HTTP_ACCEPTED) return "pending";
    if (!status.ok) return errorResult(status);
    for (let attempt = 0; attempt <= JOB_RESULT_RETRIES; attempt += 1) {
      if (signal?.aborted === true) return "unanswered";
      const response = await ask(
        `${base}/result`,
        { method: "POST", body: form() },
        JOB_RESULT_TIMEOUT_MS,
        signal,
      );
      if (response === undefined) continue;
      if (response.status === HTTP_ACCEPTED) return "pending";
      try {
        return response.ok
          ? await pngResult(response)
          : await errorResult(response);
      } catch {
        // The body was cut off: ask again.
      }
    }
    return fail("network");
  }

  /** Starts a render or a clear, then polls for it; the caller's abort cancels the job. */
  async function imageJob(
    path: string,
    startForm: FormData,
    resultForm: () => FormData,
    signal: AbortSignal | undefined,
  ): Promise<ApiResult<Blob>> {
    const started = await post(
      path,
      startForm,
      JOB_START_TIMEOUT_MS,
      signal,
      jobIdResult,
    );
    if (!started.ok) return started;
    const jobId = started.value;
    return awaitJob(
      {
        intervalMs: JOB_POLL_INTERVAL_MS,
        deadlineMs: JOB_DEADLINE_MS,
        failures: JOB_POLL_FAILURES,
        poll: (pollSignal) => pollImage(path, jobId, resultForm, pollSignal),
        cancel: () => {
          cancelJob(path, jobId);
        },
      },
      signal,
    );
  }

  const regionPart = (region: Region): string => JSON.stringify(region);

  return {
    preparePhoto: (file, signal) => {
      const form = new FormData();
      form.append("photo", file);
      return post("/api/wall/photo", form, PHOTO_TIMEOUT_MS, signal, pngResult);
    },
    detect: (photo, region, signal) => {
      const form = new FormData();
      form.append("photo", photo, "photo.png");
      form.append("region", regionPart(region));
      return post(
        "/api/wall/detect",
        form,
        DETECT_TIMEOUT_MS,
        signal,
        detectResult,
      );
    },
    clear: (photo, region, detected, removeUnlisted, signal) => {
      const detectedPart = JSON.stringify(detected.map(clearEntry));
      const form = new FormData();
      form.append("photo", photo, "photo.png");
      form.append("region", regionPart(region));
      form.append("detected", detectedPart);
      form.append("removeUnlisted", String(removeUnlisted));
      // The result request needs the photo, the region and the entries the start had: the
      // server holds the box of a kept, empty fixture only from the entries it is sent again.
      const resultForm = (): FormData => {
        const again = new FormData();
        again.append("photo", photo, "photo.png");
        again.append("region", regionPart(region));
        again.append("detected", detectedPart);
        return again;
      };
      return imageJob("/api/wall/clear", form, resultForm, signal);
    },
    render: (
      {
        photo,
        sketch,
        region,
        light,
        refs,
        arrangement,
        corrections,
        setup,
        collection,
        note,
      },
      signal,
    ) => {
      const products = refs.flatMap(({ name, look, colorName }) =>
        look === undefined && colorName === undefined
          ? []
          : [
              {
                name,
                ...(look === undefined ? {} : { look }),
                ...(colorName === undefined ? {} : { colorName }),
              },
            ],
      );
      const spec = JSON.stringify({
        region,
        light,
        refs: refs.map(({ name }) => name),
        // An empty list is left out, like a page that knows no looks or colours.
        products: products.length === 0 ? undefined : products,
        arrangement,
        ...(corrections === undefined || corrections.length === 0
          ? {}
          : { corrections }),
        ...(setup === true ? { setup: true } : {}),
        ...(collection === undefined ? {} : { collection }),
        ...(note === undefined || note === "" ? {} : { note }),
      });
      const form = new FormData();
      form.append("photo", photo, "photo.png");
      form.append("sketch", sketch, "sketch.png");
      refs.forEach(({ blob }, index) => {
        const extension = REF_EXTENSIONS.get(blob.type) ?? "bin";
        form.append("ref", blob, `ref-${String(index + 1)}.${extension}`);
      });
      form.append("spec", spec);
      // The result request carries the same photo, sketch and spec, without the product photos.
      const resultForm = (): FormData => {
        const again = new FormData();
        again.append("photo", photo, "photo.png");
        again.append("sketch", sketch, "sketch.png");
        again.append("spec", spec);
        return again;
      };
      return imageJob("/api/wall/render", form, resultForm, signal);
    },
    checkRender: (
      { picture, sketch, region, light, arrangement, collection },
      signal,
    ) => {
      const form = new FormData();
      form.append("photo", picture, "photo.png");
      form.append("sketch", sketch, "sketch.png");
      form.append(
        "spec",
        JSON.stringify({
          region,
          light,
          refs: [],
          arrangement,
          ...(collection === undefined ? {} : { collection }),
          ...langPart(),
        }),
      );
      return post(
        "/api/wall/render/check",
        form,
        CHECK_TIMEOUT_MS,
        signal,
        checkResult,
      );
    },
    arrange: (guideline, fixtures, collection, signal) =>
      post(
        "/api/wall/arrange",
        JSON.stringify({ guideline, fixtures, collection, ...langPart() }),
        ARRANGE_TIMEOUT_MS,
        signal,
        arrangeResult,
      ),
    video: async (image, foreground, signal) => {
      const form = new FormData();
      form.append("image", image, "image.png");
      form.append("foreground", JSON.stringify(foreground));
      const started = await post(
        "/api/wall/video",
        form,
        VIDEO_START_TIMEOUT_MS,
        signal,
        jobIdResult,
      );
      if (!started.ok) return started;
      const jobId = started.value;
      return awaitJob(
        {
          intervalMs: VIDEO_POLL_INTERVAL_MS,
          deadlineMs: VIDEO_DEADLINE_MS,
          failures: VIDEO_POLL_FAILURES,
          poll: (pollSignal) => pollVideo(jobId, pollSignal),
          cancel: () => {
            cancelJob("/api/wall/video", jobId);
          },
        },
        signal,
      );
    },
  };
}
