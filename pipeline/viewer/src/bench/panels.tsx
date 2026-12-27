import { useEffect, useState } from "react";
import { REVISION } from "three";
import type { FpsMeter } from "./fps.ts";
import {
  PHOTO_SETTINGS,
  type PhotoProgress,
  type PhotoResult,
} from "./photo.ts";
import { publicUrl } from "../shared/fetch-json.ts";

const FPS_REFRESH_MS = 250;
const REFERENCE_FILE = "reference/spike1-cycles.png";

export function FpsReadout({ meter }: { meter: FpsMeter }) {
  const [fps, setFps] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(
      () => setFps(meter.read(performance.now())),
      FPS_REFRESH_MS,
    );
    return () => window.clearInterval(timer);
  }, [meter]);
  return <output className="fps">{fps.toFixed(1)} fps (2 s average)</output>;
}

export function VersionPanel({ gpu }: { gpu: string }) {
  return (
    <section>
      <h2>Versions</h2>
      <dl>
        <dt>three REVISION</dt>
        <dd>{REVISION}</dd>
        {Object.entries(__PACKAGE_VERSIONS__).map(([name, version]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{version}</dd>
          </div>
        ))}
        <dt>GPU</dt>
        <dd>{gpu}</dd>
      </dl>
      <h2>Path tracer</h2>
      <dl>
        <dt>bounces</dt>
        <dd>{PHOTO_SETTINGS.bounces}</dd>
        <dt>texture size</dt>
        <dd>
          {PHOTO_SETTINGS.textureSizePx}x{PHOTO_SETTINGS.textureSizePx} px
        </dd>
        <dt>tiles</dt>
        <dd>
          {PHOTO_SETTINGS.tiles}x{PHOTO_SETTINGS.tiles}
        </dd>
        <dt>frame slice</dt>
        <dd>{PHOTO_SETTINGS.sliceMs} ms</dd>
      </dl>
    </section>
  );
}

export function PhotoStatus({
  progress,
  failure,
}: {
  progress: PhotoProgress | null;
  failure: string | null;
}) {
  if (failure) return <p role="alert">Path tracer failed: {failure}</p>;
  if (!progress) return null;
  return (
    <p>
      {progress.phase === "building"
        ? "Building the BVH..."
        : progress.phase === "compiling"
          ? `Compiling shaders, ${progress.seconds.toFixed(0)} s...`
          : `${progress.phase === "done" ? "Done: " : ""}${progress.seconds.toFixed(1)} s, ${progress.samples} samples`}
    </p>
  );
}

/** Result of the browser render, side by side with the Blender reference when it exists. */
export function ComparisonPanel({ result }: { result: PhotoResult | null }) {
  const [hasReference, setHasReference] = useState(true);
  return (
    <section className="comparison">
      <h2>Comparison</h2>
      <div className="pair">
        <figure>
          {result ? (
            <>
              <img src={result.pngUrl} alt="Browser path tracer result" />
              <ResultCaption result={result} />
            </>
          ) : (
            <figcaption>No browser photo yet.</figcaption>
          )}
        </figure>
        <figure>
          {hasReference ? (
            <img
              src={publicUrl(REFERENCE_FILE)}
              alt="Blender Cycles reference"
              onError={() => setHasReference(false)}
            />
          ) : null}
          <figcaption>
            {hasReference
              ? "Blender Cycles"
              : `No reference: copy pipeline/out/spike1-cycles.png to pipeline/viewer/public/${REFERENCE_FILE}.`}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

const onOff = (value: boolean): string => (value ? "on" : "off");

function ResultCaption({ result }: { result: PhotoResult }) {
  const { settings } = result;
  return (
    <figcaption>
      Browser: {result.width}x{result.height}, {result.seconds.toFixed(1)} s
      after a {result.warmupSeconds.toFixed(1)} s warm-up (shader compile),{" "}
      {result.samples} samples (stopped by {result.stoppedBy}). Multiplier{" "}
      {settings.multiplier.toFixed(2)}, spot {onOff(settings.spotOn)}, sheen{" "}
      {onOff(settings.sheenOn)}, soft shadows {onOff(settings.softShadows)},
      HDRI {onOff(settings.hdriOn)}.{" "}
      <a
        href={result.pngUrl}
        download={`spike1-three-${result.width}x${result.height}-m${settings.multiplier.toFixed(2)}.png`}
      >
        Download PNG
      </a>
    </figcaption>
  );
}
