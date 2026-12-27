import { Canvas } from "@react-three/fiber";
import { Suspense, useEffect, useState } from "react";
import { RESOLUTIONS, type Scene } from "../../../src/schemas/scene.ts";
import { createFpsMeter } from "./fps.ts";
import { LiveScene } from "./LiveScene.tsx";
import {
  ComparisonPanel,
  FpsReadout,
  PhotoStatus,
  VersionPanel,
} from "./panels.tsx";
import {
  CAMERA_FAR,
  CAMERA_NEAR,
  type PhotoCallbacks,
  type PhotoJob,
  type PhotoProgress,
  type PhotoResult,
} from "./photo.ts";
import { useBenchData } from "./useBenchData.ts";

const LIVE_1080P = { width: 1920, height: 1080 } as const;

type Resolution = keyof typeof RESOLUTIONS;
type LiveSize = "fit" | "1080p";

export function BenchApp() {
  const data = useBenchData();
  if (data.status === "loading") return <p>Loading scene...</p>;
  if (data.status === "error")
    return <p role="alert">Could not load the scene: {data.message}</p>;
  if (data.missingModels.length > 0) {
    return (
      <p role="alert">
        Missing models: {data.missingModels.join(", ")}. Run{" "}
        <code>pnpm make:fixtures</code> in pipeline/.
      </p>
    );
  }
  return <Bench scene={data.scene} hdriAvailable={data.hdriAvailable} />;
}

type BenchProps = { scene: Scene; hdriAvailable: boolean };

function Bench({ scene, hdriAvailable }: BenchProps) {
  const [meter] = useState(createFpsMeter);
  const [spotOn, setSpotOn] = useState(true);
  const [sheenOn, setSheenOn] = useState(true);
  const [softShadows, setSoftShadows] = useState(true);
  const [multiplier, setMultiplier] = useState(1);
  const [resolution, setResolution] = useState<Resolution>(
    scene.render.resolution,
  );
  const [liveSize, setLiveSize] = useState<LiveSize>("fit");
  const [job, setJob] = useState<PhotoJob | null>(null);
  const rendering = job !== null;
  const [failure, setFailure] = useState<string | null>(null);
  const [progress, setProgress] = useState<PhotoProgress | null>(null);
  const [result, setResult] = useState<PhotoResult | null>(null);
  const [gpu, setGpu] = useState("(available once the canvas is created)");

  // Revoked when the result is replaced and when the page unmounts.
  useEffect(() => {
    if (!result) return;
    return () => URL.revokeObjectURL(result.pngUrl);
  }, [result]);

  const [width, height] = RESOLUTIONS[resolution];
  // Only sampling has a known end; building and compiling show an indeterminate bar (no value).
  const fraction =
    progress?.phase === "done"
      ? 1
      : progress?.phase === "sampling"
        ? Math.min(
            1,
            Math.max(
              progress.seconds / scene.render.timeBudgetS,
              progress.samples / scene.render.sampleTarget,
            ),
          )
        : rendering
          ? undefined
          : 0;

  const photoCallbacks: PhotoCallbacks = {
    onProgress: setProgress,
    onFailed: (message) => {
      setFailure(message);
      setProgress(null);
      setJob(null);
    },
    onDone: (done) => {
      setResult(done);
      setProgress({
        phase: "done",
        seconds: done.seconds,
        samples: done.samples,
      });
      setJob(null);
    },
  };

  return (
    <main className="bench">
      <div className="stage">
        <div
          className="canvas-frame"
          style={
            liveSize === "1080p"
              ? { width: LIVE_1080P.width, height: LIVE_1080P.height }
              : undefined
          }
        >
          <Canvas
            dpr={1}
            shadows
            flat
            camera={{
              position: scene.camera.position,
              fov: scene.camera.fovDeg,
              near: CAMERA_NEAR,
              far: CAMERA_FAR,
            }}
            gl={{ preserveDrawingBuffer: true, antialias: false }}
            onCreated={({ gl }) => setGpu(describeGpu(gl.getContext()))}
          >
            <Suspense fallback={null}>
              <LiveScene
                scene={scene}
                hdriAvailable={hdriAvailable}
                spotOn={spotOn}
                sheenOn={sheenOn}
                softShadows={softShadows}
                multiplier={multiplier}
                photo={job}
                photoCallbacks={photoCallbacks}
                onFrame={() => meter.tick(performance.now())}
              />
            </Suspense>
          </Canvas>
        </div>
      </div>

      <aside>
        <h1>Spike 1: render bench</h1>
        {!hdriAvailable && (
          <p role="alert">
            HDRI missing: run <code>pnpm fetch:hdri</code>. Lighting is spot
            only.
          </p>
        )}
        <FpsReadout meter={meter} />

        <section>
          <h2>Live view</h2>
          <label>
            <input
              type="radio"
              checked={liveSize === "fit"}
              onChange={() => setLiveSize("fit")}
              disabled={rendering}
            />{" "}
            Fit window
          </label>
          <label>
            <input
              type="radio"
              checked={liveSize === "1080p"}
              onChange={() => setLiveSize("1080p")}
              disabled={rendering}
            />{" "}
            1920x1080 (for the fps measurement)
          </label>
          <label>
            <input
              type="checkbox"
              checked={softShadows}
              onChange={(e) => setSoftShadows(e.target.checked)}
              disabled={rendering}
            />{" "}
            Soft shadows
          </label>
        </section>

        <section>
          <h2>Comparison controls</h2>
          <label>
            <input
              type="checkbox"
              checked={spotOn}
              onChange={(e) => setSpotOn(e.target.checked)}
              disabled={rendering}
            />{" "}
            Spot light
          </label>
          <label>
            <input
              type="checkbox"
              checked={sheenOn}
              onChange={(e) => setSheenOn(e.target.checked)}
              disabled={rendering}
            />{" "}
            Sheen
          </label>
          <label>
            Spot multiplier {multiplier.toFixed(2)}
            <input
              type="range"
              min={0.05}
              max={20}
              step={0.05}
              value={multiplier}
              onChange={(e) => setMultiplier(Number(e.target.value))}
              disabled={rendering}
            />
          </label>
          <small>
            Spot intensity = {scene.spot.powerW} W / (4 pi) x multiplier, in
            candela. Record the multiplier that matches Blender.
          </small>
        </section>

        <section>
          <h2>Render photo</h2>
          <label>
            Resolution{" "}
            <select
              value={resolution}
              onChange={(e) => setResolution(e.target.value as Resolution)}
              disabled={rendering}
            >
              <option value="720p">1280x720</option>
              <option value="1080p">1920x1080</option>
            </select>
          </label>
          <p>
            Stops at {scene.render.timeBudgetS} s or {scene.render.sampleTarget}{" "}
            samples.
          </p>
          <button
            type="button"
            disabled={rendering}
            onClick={() => {
              setProgress(null);
              setFailure(null);
              // Copied now, so the result records what was rendered even if a control changes later.
              setJob({
                width,
                height,
                settings: {
                  multiplier,
                  spotOn,
                  sheenOn,
                  softShadows,
                  hdriOn: hdriAvailable,
                },
              });
            }}
          >
            Render photo
          </button>
          {rendering && (
            <button
              type="button"
              onClick={() => {
                setProgress(null);
                setJob(null);
              }}
            >
              Cancel
            </button>
          )}
          <progress value={fraction} max={1} />
          <PhotoStatus progress={progress} failure={failure} />
        </section>

        <VersionPanel gpu={gpu} />
      </aside>

      <ComparisonPanel result={result} />
    </main>
  );
}

function describeGpu(
  context: WebGLRenderingContext | WebGL2RenderingContext,
): string {
  const info = context.getExtension("WEBGL_debug_renderer_info");
  return info
    ? String(context.getParameter(info.UNMASKED_RENDERER_WEBGL))
    : String(context.getParameter(context.RENDERER));
}
