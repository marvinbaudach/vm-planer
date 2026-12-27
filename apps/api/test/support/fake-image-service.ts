import { createHiggsfieldClient } from "../../src/higgsfield/client.ts";
import type { HiggsfieldClient } from "../../src/higgsfield/types.ts";
import type { DownloadOptions } from "../../src/probe/download.ts";
import { json, resolvesPublic } from "./fake-higgsfield.ts";

export const REQUEST_ID = "01a21e6b-2b81-7048-a66c-9bc5a274a5b4";
// The clear model (grok-imagine), the render model (marketing-studio) and the video model (seedance).
export const VIDEO_PATH = "/bytedance/seedance-2.5/image-to-video";
const MODEL_PATHS: readonly string[] = [
  "/xai/grok-imagine-image-2.0",
  "/marketing-studio/image",
  VIDEO_PATH,
];
/** The host of the live run; the only one the download accepts. */
export const RESULT_HOST = "d3u0tzju9qaucj.cloudfront.net";
const UPLOADED_URL = "https://cdn.example/crop.png";
const UPLOAD_URL = "https://storage.example/put";

export type Outcome =
  | "completed"
  | "nsfw"
  | "failed"
  /** Never finishes: the status stays `in_progress`. */
  | "never";

export type FakeImageServiceOptions = {
  /** What the status route answers; default `completed`. */
  outcome?: Outcome;
  /** The image served at the result URL; default: a 1x1 PNG is not made here, so pass it. */
  result: Uint8Array;
  /** The content type of the result download; default `image/png`, or `video/mp4` for a video. */
  resultType?: string;
  /** `video`: a completed status answers `video.url` (a clip), not `images`; default `image`. */
  media?: "image" | "video";
  /** The host the result URL points at; default `RESULT_HOST`. */
  resultHost?: string;
  /** The status route answers this HTTP error instead of a status (503: retryable, 404: unknown id). */
  statusHttp?: number;
  /** The cancel route answers this HTTP status instead of 202 (400: too late). */
  cancelHttp?: number;
};

export type Seen = {
  readonly method: string;
  readonly url: string;
  readonly headers: Record<string, string>;
  readonly body: unknown;
};

export type FakeImageService = {
  readonly client: HiggsfieldClient;
  readonly downloadOptions: Omit<DownloadOptions, "signal">;
  readonly seen: Seen[];
  /** Every request whose URL ends with `suffix`. */
  readonly to: (suffix: string) => Seen[];
};

/**
 * The Higgsfield API and its storage and result hosts, in one fake `fetch`:
 * upload slot, upload, submission, status, cancel, result download. Nothing
 * leaves the process.
 */
export function fakeImageService(
  options: FakeImageServiceOptions,
): FakeImageService {
  const seen: Seen[] = [];
  const outcome = options.outcome ?? "completed";
  const isVideo = options.media === "video";
  const resultUrl = `https://${options.resultHost ?? RESULT_HOST}/result.${isVideo ? "mp4" : "png"}`;

  const fakeFetch = (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = init?.method ?? "GET";
    const body: unknown = init?.body;
    seen.push({
      method,
      url: url.href,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: typeof body === "string" ? (JSON.parse(body) as unknown) : body,
    });
    if (url.href === UPLOAD_URL) {
      return Promise.resolve(new Response(null, { status: 200 }));
    }
    if (url.href === resultUrl) {
      return Promise.resolve(
        new Response(options.result as Uint8Array<ArrayBuffer>, {
          status: 200,
          headers: {
            "Content-Type":
              options.resultType ?? (isVideo ? "video/mp4" : "image/png"),
          },
        }),
      );
    }
    if (url.pathname === "/files/generate-upload-url") {
      return Promise.resolve(
        json({
          public_url: UPLOADED_URL,
          upload_url: UPLOAD_URL,
          upload_headers: { "Content-Type": "image/png" },
        }),
      );
    }
    if (MODEL_PATHS.includes(url.pathname)) {
      return Promise.resolve(
        json({ status: "queued", request_id: REQUEST_ID }),
      );
    }
    if (url.pathname.endsWith("/status")) {
      if (options.statusHttp !== undefined) {
        return Promise.resolve(
          json({ detail: "refused" }, { status: options.statusHttp }),
        );
      }
      return Promise.resolve(
        json(
          outcome === "never"
            ? { status: "in_progress" }
            : outcome === "completed"
              ? isVideo
                ? { status: "completed", video: { url: resultUrl } }
                : { status: "completed", images: [{ url: resultUrl }] }
              : outcome === "failed"
                ? { status: "failed", error: "the model gave up" }
                : { status: "nsfw" },
        ),
      );
    }
    if (url.pathname.endsWith("/cancel")) {
      return Promise.resolve(
        new Response(null, { status: options.cancelHttp ?? 202 }),
      );
    }
    return Promise.reject(new Error(`fake image service: ${url.href}`));
  };

  return {
    client: createHiggsfieldClient({
      apiKey: "test-key",
      fetch: fakeFetch,
      resolveHost: resolvesPublic,
    }),
    downloadOptions: { fetch: fakeFetch, resolveHost: resolvesPublic },
    seen,
    to: (suffix) => seen.filter((entry) => entry.url.endsWith(suffix)),
  };
}
