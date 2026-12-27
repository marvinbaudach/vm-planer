import type { DetectedFixture, Outline } from "@vm-planner/wall";
import type { ReactElement } from "react";

type Props = {
  /** Only entries that carry an outline; the others stay plain boxes. */
  readonly entries: readonly (DetectedFixture & {
    readonly outline: Outline;
  })[];
  readonly highlighted: string | null;
  /** The frame box in screen pixels: the hatch is laid out in them, not in frame fractions. */
  readonly size: { readonly width: number; readonly height: number };
};

/** The pattern the removed objects are filled with. Only one layer is ever on the page. */
const HATCH_ID = "outline-hatch";
const HATCH_PERIOD = 10;
const HATCH_ANGLE = 45;

/** One dash and one gap: the keyframe `ants` moves the line by exactly this period. */
const DASHES = "6 6";
const DARK_WIDTH = 3;
const LIGHT_WIDTH = 1.5;

/** The glow of a highlighted outline: a wide, half-transparent line under the dark one, in screen pixels. */
const GLOW_WIDTH = 9;

/** All rings as one path in frame fractions; filled `evenodd`: a ring inside another is a hole (or an island in a hole) whatever way it is walked, so the gaps of an empty rail stay open. */
const pathData = (outline: Outline): string =>
  outline
    .map(
      (ring) =>
        `${ring
          .map(
            ([x, y], index) =>
              `${index === 0 ? "M" : "L"}${String(x)} ${String(y)}`,
          )
          .join(" ")}Z`,
    )
    .join(" ");

/** Kept: a clear inside, accent lines. Removed: the hatch inside, paper lines. */
const shapeClass = (keep: boolean, highlighted: boolean): string =>
  keep
    ? `stroke-ground transition ${highlighted ? "fill-accent/25" : "fill-accent/0"}`
    : `stroke-ground transition ${highlighted ? "brightness-150" : ""}`;

type ShapeProps = {
  readonly entry: DetectedFixture & { readonly outline: Outline };
  readonly highlighted: boolean;
};

function Shape({ entry, highlighted }: ShapeProps): ReactElement {
  const d = pathData(entry.outline);
  return (
    <>
      {highlighted ? (
        <path
          d={d}
          data-glow={entry.id}
          aria-hidden="true"
          fill="none"
          className="stroke-accent/50"
          strokeWidth={GLOW_WIDTH}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
      <path
        d={d}
        data-area={entry.id}
        data-keep={String(entry.keep)}
        className={shapeClass(entry.keep, highlighted)}
        fill={entry.keep ? undefined : `url(#${HATCH_ID})`}
        fillRule="evenodd"
        strokeWidth={DARK_WIDTH}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={d}
        aria-hidden="true"
        fill="none"
        className={`animate-ants ${entry.keep ? "stroke-accent" : "stroke-paper"}`}
        strokeWidth={LIGHT_WIDTH}
        strokeDasharray={DASHES}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </>
  );
}

/**
 * The outlines of the detected objects as one drawing over the frame: a dark line with a light
 * dashed line on top that creeps along it, like a selection in an image editor. The drawing
 * is in frame fractions and stretched to the box; the lines keep their width and dash length on
 * screen. It never takes the pointer.
 */
export function OutlineLayer({
  entries,
  highlighted,
  size,
}: Props): ReactElement {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      overflow="visible"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      <defs>
        <pattern
          id={HATCH_ID}
          patternUnits="userSpaceOnUse"
          width={HATCH_PERIOD}
          height={HATCH_PERIOD}
          patternTransform={`scale(${String(1 / size.width)} ${String(1 / size.height)}) rotate(${String(HATCH_ANGLE)})`}
        >
          <rect
            width={HATCH_PERIOD / 2}
            height={HATCH_PERIOD}
            fill="rgb(20 19 18 / 0.6)"
          />
          <rect
            x={HATCH_PERIOD / 2}
            width={HATCH_PERIOD / 2}
            height={HATCH_PERIOD}
            fill="rgb(247 244 238 / 0.2)"
          />
        </pattern>
      </defs>
      {entries.map((entry) => (
        <Shape
          key={entry.id}
          entry={entry}
          highlighted={highlighted === entry.id}
        />
      ))}
    </svg>
  );
}
