import type { Figure, Fixture, Region } from "@vm-planner/wall";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { useLang } from "../lang.ts";
import { RENDER_STAGE_HEIGHT } from "../layout-vars.ts";
import { barChoice } from "../step2/buttons.ts";
import { BeforeAfter } from "./BeforeAfter.tsx";
import { STAGE_TEXT } from "./text.ts";
import { useGuideSketch } from "./useGuideSketch.ts";

type Props = {
  readonly clearedUrl: string | null;
  readonly clearedFailed: boolean;
  readonly region: Region | null;
  readonly fixtures: readonly Fixture[];
  /** The figure of the mannequins: the brand's. */
  readonly figure?: Figure;
  readonly renderUrl: string | null;
  readonly photoUrl: string | null;
  readonly hasRender: boolean;
  readonly running: boolean;
  readonly reveal: boolean;
  readonly onRevealed: () => void;
};

const percent = (value: number): string => `${String(value * 100)}%`;

type PlaneSize = { readonly width: number; readonly height: number };

function ArrangementPhoto({
  url,
  region,
  sketchUrl,
}: {
  readonly url: string;
  readonly region: Region | null;
  readonly sketchUrl: string | null;
}): ReactElement {
  const t = STAGE_TEXT[useLang()];
  const frame = useRef<HTMLElement>(null);
  const ratio = useRef<number | null>(null);
  const [size, setSize] = useState<PlaneSize | null>(null);

  useEffect(() => {
    const element = frame.current;
    if (element === null || typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry === undefined || ratio.current === null) {
        return;
      }
      const bounds = entry.contentRect;
      const width = Math.min(bounds.width, bounds.height * ratio.current);
      setSize({ width, height: width / ratio.current });
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <figure
      ref={frame}
      className="relative m-0 flex h-full items-center justify-center overflow-hidden bg-surface"
    >
      <div
        className="relative h-full w-full"
        style={
          size === null ? undefined : { width: size.width, height: size.height }
        }
      >
        <img
          src={url}
          alt={t.clearedPhotoAlt}
          draggable={false}
          onLoad={(event) => {
            const image = event.currentTarget;
            if (image.naturalWidth > 0 && image.naturalHeight > 0) {
              ratio.current = image.naturalWidth / image.naturalHeight;
              const bounds = frame.current?.getBoundingClientRect();
              if (bounds !== undefined) {
                const width = Math.min(
                  bounds.width,
                  bounds.height * ratio.current,
                );
                setSize({ width, height: width / ratio.current });
              }
            }
          }}
          className="block h-full w-full select-none object-contain"
        />
        {sketchUrl !== null && region !== null ? (
          <img
            src={sketchUrl}
            alt={t.sketchAlt}
            draggable={false}
            className="pointer-events-none absolute"
            style={{
              left: percent(region.x),
              top: percent(region.y),
              width: percent(region.width),
              height: percent(region.height),
            }}
          />
        ) : null}
      </div>
    </figure>
  );
}

function Arrangement({
  clearedUrl,
  clearedFailed,
  region,
  fixtures,
  figure,
  running,
}: {
  readonly clearedUrl: string | null;
  readonly clearedFailed: boolean;
  readonly region: Region | null;
  readonly fixtures: readonly Fixture[];
  readonly figure: Figure | undefined;
  readonly running: boolean;
}): ReactElement {
  const t = STAGE_TEXT[useLang()];
  const sketch = useGuideSketch(
    clearedUrl,
    clearedFailed,
    region,
    fixtures,
    figure,
  );
  return (
    <div className="relative h-full w-full">
      {clearedUrl === null ? (
        <div className="grid h-full place-items-center bg-surface">
          <p className="text-muted">{t.loadingPhoto}</p>
        </div>
      ) : (
        <ArrangementPhoto
          url={clearedUrl}
          region={region}
          sketchUrl={sketch.status === "ready" ? sketch.url : null}
        />
      )}
      {running ? (
        <div className="absolute inset-0 grid place-items-center bg-ground/60">
          <span
            aria-hidden="true"
            className="size-8 animate-spin rounded-full border-2 border-accent border-t-transparent"
          />
        </div>
      ) : null}
    </div>
  );
}

/** The render takes the same stage as the arrangement that preceded it. */
export function Step3Stage({
  clearedUrl,
  clearedFailed,
  region,
  fixtures,
  figure,
  renderUrl,
  photoUrl,
  hasRender,
  running,
  reveal,
  onRevealed,
}: Props): ReactElement {
  const t = STAGE_TEXT[useLang()];
  const [compare, setCompare] = useState(false);
  return (
    <div className={`relative ${RENDER_STAGE_HEIGHT}`}>
      {hasRender ? (
        <BeforeAfter
          photoUrl={photoUrl}
          renderUrl={renderUrl}
          busy={running}
          reveal={reveal}
          compare={compare}
          onRevealed={onRevealed}
        />
      ) : (
        <Arrangement
          clearedUrl={clearedUrl}
          clearedFailed={clearedFailed}
          region={region}
          fixtures={fixtures}
          figure={figure}
          running={running}
        />
      )}
      {hasRender ? (
        <button
          type="button"
          aria-pressed={compare}
          onClick={() => {
            setCompare((current) => !current);
          }}
          className={`${barChoice(compare)} absolute left-2 top-2`}
        >
          {t.compare}
        </button>
      ) : null}
    </div>
  );
}
