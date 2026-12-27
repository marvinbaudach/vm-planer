import type {
  CollectionId,
  DetectedDraft,
  DetectedFixture,
  Fixture,
  Foreground,
  Proposal,
  Region,
  RenderCheck,
} from "@vm-planner/wall";
import type {
  ApiResult,
  CheckRequest,
  RenderRequest,
  WallApi,
} from "../../src/wall/api.ts";

/** What the fake api answers to `detect`, as the server does with `MODEL_PROVIDER=fake`. */
export const FAKE_DETECTED: readonly DetectedDraft[] = [
  { type: "rail", x: 0.1, width: 0.3 },
  { type: "shelf", x: 0.6, width: 0.2 },
];

export const pngBlob = (label = "png"): Blob =>
  new Blob([label], { type: "image/png" });

export const mp4Blob = (label = "mp4"): Blob =>
  new Blob([label], { type: "video/mp4" });

export type Deferred<T> = {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
};

export function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

export type DetectCall = {
  readonly photo: Blob;
  readonly region: Region;
  readonly signal: AbortSignal | undefined;
};

export type ClearCall = DetectCall & {
  readonly detected: readonly DetectedFixture[];
  readonly removeUnlisted: boolean;
};

export type RenderCall = RenderRequest & {
  readonly signal: AbortSignal | undefined;
};

export type CheckCall = CheckRequest & {
  readonly signal: AbortSignal | undefined;
};

export type ArrangeCall = {
  readonly guideline: string;
  readonly fixtures: readonly Fixture[];
  readonly collection: CollectionId;
  readonly signal: AbortSignal | undefined;
};

export type VideoCall = {
  readonly image: Blob;
  readonly foreground: Foreground;
  readonly signal: AbortSignal | undefined;
};

export type FakeApi = WallApi & {
  readonly videoCalls: VideoCall[];
  readonly arrangeCalls: ArrangeCall[];
  readonly preparePhotoCalls: File[];
  readonly detectCalls: DetectCall[];
  readonly clearCalls: ClearCall[];
  readonly renderCalls: RenderCall[];
  readonly checkCalls: CheckCall[];
};

export type FakeApiHandlers = {
  readonly preparePhoto?: (file: File) => Promise<ApiResult<Blob>>;
  readonly detect?: (
    call: DetectCall,
  ) => Promise<ApiResult<readonly DetectedDraft[]>>;
  readonly clear?: (call: ClearCall) => Promise<ApiResult<Blob>>;
  readonly render?: (call: RenderCall) => Promise<ApiResult<Blob>>;
  readonly checkRender?: (call: CheckCall) => Promise<ApiResult<RenderCheck>>;
  readonly arrange?: (call: ArrangeCall) => Promise<ApiResult<Proposal>>;
  readonly video?: (call: VideoCall) => Promise<ApiResult<Blob>>;
};

/** A fake of the routes of the contract; each call is recorded, each answer overridable. */
export function createFakeApi(handlers: FakeApiHandlers = {}): FakeApi {
  const preparePhotoCalls: File[] = [];
  const detectCalls: DetectCall[] = [];
  const clearCalls: ClearCall[] = [];
  const renderCalls: RenderCall[] = [];
  const checkCalls: CheckCall[] = [];
  const arrangeCalls: ArrangeCall[] = [];
  const videoCalls: VideoCall[] = [];
  return {
    videoCalls,
    arrangeCalls,
    preparePhotoCalls,
    detectCalls,
    clearCalls,
    renderCalls,
    checkCalls,
    preparePhoto: (file) => {
      preparePhotoCalls.push(file);
      return (
        handlers.preparePhoto?.(file) ??
        Promise.resolve({ ok: true, value: pngBlob("working") })
      );
    },
    detect: (photo, region, signal) => {
      const call = { photo, region, signal };
      detectCalls.push(call);
      return (
        handlers.detect?.(call) ??
        Promise.resolve({ ok: true, value: FAKE_DETECTED })
      );
    },
    clear: (photo, region, detected, removeUnlisted, signal) => {
      const call = { photo, region, detected, removeUnlisted, signal };
      clearCalls.push(call);
      return (
        handlers.clear?.(call) ??
        Promise.resolve({ ok: true, value: pngBlob("cleared") })
      );
    },
    render: (request, signal) => {
      const call = { ...request, signal };
      renderCalls.push(call);
      return (
        handlers.render?.(call) ??
        Promise.resolve({ ok: true, value: pngBlob("render") })
      );
    },
    checkRender: (request, signal) => {
      const call = { ...request, signal };
      checkCalls.push(call);
      return (
        handlers.checkRender?.(call) ??
        Promise.resolve({
          ok: false,
          code: "model_failed",
        } satisfies ApiResult<RenderCheck>)
      );
    },
    arrange: (guideline, fixtures, collection, signal) => {
      const call = { guideline, fixtures, collection, signal };
      arrangeCalls.push(call);
      return (
        handlers.arrange?.(call) ??
        Promise.resolve({
          ok: false,
          code: "model_failed",
        } satisfies ApiResult<Proposal>)
      );
    },
    video: (image, foreground, signal) => {
      const call = { image, foreground, signal };
      videoCalls.push(call);
      return (
        handlers.video?.(call) ??
        Promise.resolve({ ok: true, value: mp4Blob("clip") })
      );
    },
  };
}
