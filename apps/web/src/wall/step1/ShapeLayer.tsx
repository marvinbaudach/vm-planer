import {
  MAX_SHAPE_POINTS,
  shapeOf,
  type Point,
  type Region,
} from "@vm-planner/wall";
import { useLang } from "../lang.ts";
import { FRAME_TEXT } from "./text.ts";
import type {
  CSSProperties,
  KeyboardEvent,
  PointerEvent,
  ReactElement,
} from "react";

const PRIMARY_BUTTON = 0;
const PERCENT = 100;
const HALF = 0.5;
const DASHES = "6 6";
const PAPER_WIDTH = 4;
const SKETCH_WIDTH = 2;

const percent = (fraction: number): string => `${String(fraction * PERCENT)}%`;

/** The middle of edge `edge`, the one from point `edge` to the next, in fractions of the photo. */
export function edgeMiddle(region: Region, edge: number): Point {
  const points = shapeOf(region);
  const from = points[edge] ?? [0, 0];
  const to = points[(edge + 1) % points.length] ?? from;
  return {
    x: (from[0] + to[0]) * HALF,
    y: (from[1] + to[1]) * HALF,
  };
}

type OutlineProps = {
  /** A region with a shape; without one nothing is drawn. */
  readonly region: Region;
};

/** The shape as one polygon over the photo (the overlay box): paper under a dashed sketch line. */
export function ShapeOutline({ region }: OutlineProps): ReactElement | null {
  if (region.shape === undefined) {
    return null;
  }
  const points = region.shape
    .map(([x, y]) => `${String(x)},${String(y)}`)
    .join(" ");
  return (
    <svg
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full"
    >
      <polygon
        points={points}
        fill="none"
        className="stroke-paper"
        strokeWidth={PAPER_WIDTH}
        vectorEffect="non-scaling-stroke"
      />
      <polygon
        data-testid="frame-shape"
        points={points}
        fill="none"
        className="stroke-sketch"
        strokeWidth={SKETCH_WIDTH}
        strokeDasharray={DASHES}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

type HandlesProps = {
  readonly region: Region;
  /** The overlay box in px, to tell which edges are too short for a middle handle. */
  readonly box: { readonly width: number; readonly height: number };
  /** Pointer down on the middle handle of an edge. */
  readonly onGrabEdge: (event: PointerEvent, edge: number) => void;
  /** Pointer down on a point of the shape. */
  readonly onGrabPoint: (event: PointerEvent, index: number) => void;
  /** A key pressed on the middle handle of an edge. */
  readonly onKeyEdge: (event: KeyboardEvent, edge: number) => void;
  /** A key pressed on a point of the shape. */
  readonly onKeyPoint: (event: KeyboardEvent, index: number) => void;
};

const handlePlace = (point: Point): CSSProperties => ({
  left: percent(point.x),
  top: percent(point.y),
  width: HANDLE_PX,
  height: HANDLE_PX,
});

/**
 * Whether the middle handle of `edge` sits clear of the handles of the edge's two points on
 * screen. The handles are axis-aligned squares and the middle is half the edge from each point,
 * so two of them do not overlap when that half is a handle side away on at least one axis: the
 * edge spans two handle sides in x or in y. On a shorter edge the middle handle is left out.
 */
export function edgeHandleFits(
  region: Region,
  edge: number,
  box: { readonly width: number; readonly height: number },
): boolean {
  const points = shapeOf(region);
  const from = points[edge] ?? [0, 0];
  const to = points[(edge + 1) % points.length] ?? from;
  return (
    Math.max(
      Math.abs(to[0] - from[0]) * box.width,
      Math.abs(to[1] - from[1]) * box.height,
    ) >=
    HANDLE_PX * 2
  );
}

/** The side of a handle's square touch area, in px; the handles are sized from it (not by a class). */
export const HANDLE_PX = 24;
const handleClass =
  "group absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center";
const knobClass =
  "size-3 bg-sketch outline outline-1 outline-paper/0 transition group-hover:scale-125 group-hover:bg-accent group-hover:outline-paper";

/**
 * The handles of a frame that can be shaped: a round one in the middle of every edge (while
 * there is room for another point, and where the edge is long enough, see `edgeHandleFits`) and,
 * in a shape, a square one on every point. Removing a point by a double-click is the overlay's
 * work. Every handle is a button with a name and takes keys (see `shape-keys.ts`); there is no
 * click handler, a click on a handle changes nothing. Placed in fractions of the photo, so they
 * belong to the overlay box.
 */
export function ShapeHandles({
  region,
  box,
  onGrabEdge,
  onGrabPoint,
  onKeyEdge,
  onKeyPoint,
}: HandlesProps): ReactElement {
  const text = FRAME_TEXT[useLang()];
  const points = shapeOf(region);
  const grab =
    (start: (event: PointerEvent) => void) =>
    (event: PointerEvent): void => {
      if (event.button === PRIMARY_BUTTON) {
        event.stopPropagation();
        start(event);
      }
    };
  return (
    <>
      {points.length < MAX_SHAPE_POINTS
        ? points.map((_, edge) =>
            edgeHandleFits(region, edge, box) ? (
              <button
                type="button"
                key={`edge-${String(edge)}`}
                data-edge={edge}
                aria-label={text.insertPoint(edge + 1)}
                className={`${handleClass} cursor-grab`}
                style={handlePlace(edgeMiddle(region, edge))}
                onPointerDown={grab((event) => {
                  onGrabEdge(event, edge);
                })}
                onKeyDown={(event) => {
                  onKeyEdge(event, edge);
                }}
              >
                <span className={`${knobClass} rounded-full`} />
              </button>
            ) : null,
          )
        : null}
      {region.shape === undefined
        ? null
        : region.shape.map(([x, y], index) => (
            <button
              type="button"
              key={`point-${String(index)}`}
              data-point={index}
              aria-label={text.movePoint(index + 1, points.length)}
              className={`${handleClass} cursor-move`}
              style={handlePlace({ x, y })}
              onPointerDown={grab((event) => {
                onGrabPoint(event, index);
              })}
              onKeyDown={(event) => {
                onKeyPoint(event, index);
              }}
            >
              <span className={knobClass} />
            </button>
          ))}
    </>
  );
}
