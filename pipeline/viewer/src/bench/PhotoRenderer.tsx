import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { AgXToneMapping } from "three";
import type { WebGLPathTracer } from "three-gpu-pathtracer";
import type { Scene as SceneSpec } from "../../../src/schemas/scene.ts";
import {
  PHOTO_SETTINGS,
  type PhotoCallbacks,
  type PhotoJob,
  type PhotoResult,
} from "./photo.ts";
import {
  assertDrawingBufferSize,
  createPathTracer,
  createPhotoCamera,
  disposePathTracer,
  syncGpu,
} from "./pathTracer.ts";

const PROGRESS_INTERVAL_MS = 100;
const BUILD_DEFER_MS = 50;
/** Give up when shader compilation yields no sample within this time. */
const WARMUP_LIMIT_S = 120;

type Props = PhotoCallbacks & {
  /** Non-null while a photo renders. A new object starts a new run; keep the identity during it. */
  job: PhotoJob | null;
  camera: SceneSpec["camera"];
  timeBudgetS: number;
  sampleTarget: number;
};

type Run = {
  /** False until the scene is built into the tracer. */
  ready: boolean;
  /** Set when the run's effect is cleaned up; late callbacks then do nothing. */
  cancelled: boolean;
  finished: boolean;
  warmupStartedAtMs: number | null;
  startedAtMs: number | null;
  warmupSeconds: number;
  lastReportMs: number;
};

const newRun = (): Run => ({
  ready: false,
  cancelled: false,
  finished: false,
  warmupStartedAtMs: null,
  startedAtMs: null,
  warmupSeconds: 0,
  lastReportMs: 0,
});

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Progressive path tracing of the live scene into the canvas, driven directly through
 * `WebGLPathTracer` (the R3F wrapper pins an older three-gpu-pathtracer, see README).
 *
 * Always mounted, renders nothing. One tracer lives from the first photo until the page goes
 * away, and each run only calls `setScene`, which resets it. While a job is active this owns the
 * render loop, the canvas size and the tone mapping, and it restores all three afterwards.
 */
export function PhotoRenderer({
  job,
  camera,
  timeBudgetS,
  sampleTarget,
  onProgress,
  onDone,
  onFailed,
}: Props) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const get = useThree((s) => s.get);
  const tracerRef = useRef<WebGLPathTracer | null>(null);
  const runRef = useRef<Run | null>(null);
  // The latest callbacks, so a run is not restarted when the parent re-renders with new closures.
  const callbacksRef = useRef<PhotoCallbacks>({
    onProgress,
    onDone,
    onFailed,
  });
  useEffect(() => {
    callbacksRef.current = { onProgress, onDone, onFailed };
  });

  useEffect(
    () => () => {
      if (tracerRef.current) disposePathTracer(tracerRef.current);
      tracerRef.current = null;
    },
    [gl],
  );

  useEffect(() => {
    if (!job) return;
    const { width, height } = job;
    const run = newRun();
    runRef.current = run;
    const previousToneMapping = gl.toneMapping;
    gl.setPixelRatio(1);
    gl.setSize(width, height, false);
    gl.toneMapping = AgXToneMapping;

    const fail = (message: string) => {
      if (run.cancelled || run.finished) return;
      run.finished = true;
      callbacksRef.current.onFailed(message);
    };

    callbacksRef.current.onProgress({
      phase: "building",
      seconds: 0,
      samples: 0,
    });
    // Deferred so "building" paints first. The BVH is built synchronously: the async variant
    // needs a worker, which a spike does not justify.
    const buildTimer = window.setTimeout(() => {
      try {
        const tracer = (tracerRef.current ??= createPathTracer(gl));
        tracer.setScene(scene, createPhotoCamera(camera, width, height));
      } catch (error) {
        console.error("Path tracer scene build failed", error);
        fail(messageOf(error));
        return;
      }
      run.ready = true;
      callbacksRef.current.onProgress({
        phase: "compiling",
        seconds: 0,
        samples: 0,
      });
    }, BUILD_DEFER_MS);

    return () => {
      run.cancelled = true;
      window.clearTimeout(buildTimer);
      if (runRef.current === run) runRef.current = null;
      // Back to the size R3F tracks, which also covers a window resize during the run.
      const { size, viewport } = get();
      gl.setPixelRatio(viewport.dpr);
      gl.setSize(size.width, size.height, false);
      gl.toneMapping = previousToneMapping;
    };
  }, [gl, scene, get, job, camera]);

  // Priority 1 hands the render call to this callback, so R3F stops drawing the live view.
  useFrame(() => {
    const tracer = tracerRef.current;
    const run = runRef.current;
    if (!job || !tracer || !run?.ready || run.finished || run.cancelled) return;
    try {
      advance(tracer, run);
    } catch (error) {
      // Stop here: rethrowing would repeat the failure on every frame.
      console.error("Path tracing failed", error);
      run.finished = true;
      callbacksRef.current.onFailed(messageOf(error));
    }
  }, 1);

  /** One frame's worth of sampling: whole samples, each followed by a GPU sync, until the slice is used up. */
  function advance(tracer: WebGLPathTracer, run: Run): void {
    if (!job) return;
    const { width, height } = job;
    const callbacks = callbacksRef.current;
    const sliceStartMs = performance.now();
    run.warmupStartedAtMs ??= sliceStartMs;
    assertDrawingBufferSize(gl, width, height);

    for (;;) {
      tracer.renderSample();
      syncGpu(gl, tracer);
      const now = performance.now();

      if (run.startedAtMs === null) {
        // No sample is accumulated while the shaders compile. Time that apart, so the budget and the
        // seconds-per-photo figure measure rendering only.
        if (tracer.samples < 1) {
          const waitedS = (now - run.warmupStartedAtMs) / 1000;
          if (waitedS > WARMUP_LIMIT_S) {
            run.finished = true;
            callbacks.onFailed(
              `no sample after ${WARMUP_LIMIT_S} s (shader compile or GPU too slow)`,
            );
          } else if (now - run.lastReportMs >= PROGRESS_INTERVAL_MS) {
            run.lastReportMs = now;
            callbacks.onProgress({
              phase: "compiling",
              seconds: waitedS,
              samples: 0,
            });
          }
          return;
        }
        run.warmupSeconds = (now - run.warmupStartedAtMs) / 1000;
        run.startedAtMs = now;
      }

      const seconds = (now - run.startedAtMs) / 1000;
      const samples = Math.floor(tracer.samples);
      const stoppedBy =
        seconds >= timeBudgetS
          ? "time budget"
          : samples >= sampleTarget
            ? "sample target"
            : null;

      if (stoppedBy) {
        finish(run, { seconds, samples, stoppedBy });
        return;
      }
      if (now - run.lastReportMs >= PROGRESS_INTERVAL_MS) {
        run.lastReportMs = now;
        callbacks.onProgress({ phase: "sampling", seconds, samples });
      }
      if (now - sliceStartMs >= PHOTO_SETTINGS.sliceMs) return;
    }
  }

  /** Stops the run and captures the canvas; the timestamps were taken after a GPU sync, before the encode. */
  function finish(
    run: Run,
    outcome: Pick<PhotoResult, "seconds" | "samples" | "stoppedBy">,
  ): void {
    if (!job) return;
    run.finished = true;
    assertDrawingBufferSize(gl, job.width, job.height);
    // Capture in the same task as the draw call, before the browser composites and clears the buffer.
    gl.domElement.toBlob((blob) => {
      if (run.cancelled) return;
      if (!blob) {
        callbacksRef.current.onFailed("PNG encoding failed");
        return;
      }
      callbacksRef.current.onDone({
        ...outcome,
        pngUrl: URL.createObjectURL(blob),
        warmupSeconds: run.warmupSeconds,
        width: job.width,
        height: job.height,
        settings: job.settings,
      });
    }, "image/png");
  }

  return null;
}
