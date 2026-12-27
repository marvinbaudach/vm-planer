import {
  FINISH_SWATCH,
  canFinish,
  type Figure,
  type Fixture,
  type Product,
} from "@vm-planner/wall";
import type { Box } from "../step2/geometry.ts";
import type { WareFit } from "../step2/ware-fit.ts";

export type Size = { readonly width: number; readonly height: number };

/** A rectangle in pixels; the origin is the top left. */
export type Rect = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/** The fixed materials of the picture, the same for every added fixture. */
export const METAL = "#1d1c1b";
export const WHITE = "#f1eee8";
export const WHITE_EDGE = "#d8d3c9";
export const FIGURE = "#cfccc7";
/** The figure's contour, so it reads on a wall of its own colour. */
export const FIGURE_EDGE = "#7d7870";

/** A border of `width` px that lies inside a box. */
export type Edge = { readonly color: string; readonly width: number };

/** What a fixture's own parts are filled and edged with. */
export type Paint = { readonly fill: string; readonly edge: Edge | null };

/** The width of the edge a finished part gets, in px. */
const FINISH_EDGE_WIDTH = 1;
/** How much of each colour channel the edge of a finished part keeps. */
const EDGE_SHADE = 0.78;

/** The colour `#rrggbb` a shade darker: every channel scaled down. */
export function darker(color: string): string {
  const channel = (from: number): string =>
    Math.round(parseInt(color.slice(from, from + 2), 16) * EDGE_SHADE)
      .toString(16)
      .padStart(2, "0");
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

/**
 * The paint of a fixture's own parts (a rail's tubes, a table's top, a shelf's boards): the swatch
 * of its finish with an edge a shade darker, so a white or chrome body keeps its outline on a pale
 * wall. A fixture without a finish, or one that cannot carry it, keeps `today`'s paint.
 */
export function ownPaint(fixture: Fixture, today: Paint): Paint {
  if (fixture.finish === undefined || !canFinish(fixture)) {
    return today;
  }
  const fill = FINISH_SWATCH[fixture.finish];
  return {
    fill,
    edge: { color: darker(fill), width: FINISH_EDGE_WIDTH },
  };
}

/**
 * How a photo sits in its rectangle: as `WareFit` says, stretched to it, distorted, or as a strip.
 * A `strip` is the part of the photo, `x` along it (0 left, 1 right), that is as wide as the
 * rectangle at the scale the photo would have `contain`ed in `frame`, from the same top: the
 * rectangle shows a garment as long as the one drawn in `frame`, only narrower.
 */
export type ImageFit =
  | WareFit
  | { readonly fit: "stretch" }
  | {
      readonly fit: "strip";
      readonly frame: Rect;
      readonly x: number;
    };

/**
 * What the painter draws, in order, over the photo of the region.
 * - `box`: a filled rectangle with every corner rounded by `radius` px, and an optional `edge`.
 * - `path`: an SVG path (`d`, in a view box of size `view`) scaled to `rect`, filled.
 * - `shadow`: a soft dark ellipse in `rect`, the floor shadow of a fixture.
 * - `image`: a product photo laid in `rect` as `fit` says, cut to `rect` with rounded corners; with
 *   `crop` (fractions of the photo) only that part is used; with `cutout` the photo's plain
 *   backdrop is knocked out first, so only the garment is drawn; with `opaque` as well, the knock-out
 *   only finds where the garment is and the photo keeps all its pixels, so a pale pattern near the
 *   backdrop's colour (an ecru stripe) is not half cleared. The painter moves `crop` to a window
 *   of the same size where the garment is solid (the gap between trouser legs is not fabric), and
 *   draws nothing when there is none.
 */
export type DrawOp =
  | {
      readonly kind: "box";
      readonly rect: Rect;
      readonly fill: string;
      readonly radius: number;
      readonly edge: Edge | null;
    }
  | {
      readonly kind: "path";
      readonly rect: Rect;
      readonly view: Size;
      readonly d: string;
      readonly fill: string;
      /** A contour of `width` px around the whole shape, outside the fill. */
      readonly edge?: Edge;
    }
  | { readonly kind: "shadow"; readonly rect: Rect }
  | {
      readonly kind: "image";
      readonly rect: Rect;
      readonly url: string;
      readonly fit: ImageFit;
      readonly crop: Box | null;
      readonly radius: number;
      readonly cutout: boolean;
      readonly opaque: boolean;
    };

export type SketchPlan = {
  /** The sketch's size: the region's pixel ratio, the longer side `SKETCH_LONG_SIDE`. */
  readonly size: Size;
  /** The part of the photo the sketch lies over, in the photo's pixels. */
  readonly crop: Rect;
  readonly ops: readonly DrawOp[];
};

/** What the ops of a fixture are drawn with. */
export type Ink = {
  /** The page's `em` in the sketch, in px. */
  readonly em: number;
  readonly products: ReadonlyMap<string, Product>;
  /** The figure of a mannequin; the default one without it. */
  readonly figure?: Figure;
};

/** A box as fractions of its parent's rectangle, in pixels. */
export const at = (parent: Rect, box: Box): Rect => ({
  x: parent.x + box.left * parent.width,
  y: parent.y + box.top * parent.height,
  width: box.width * parent.width,
  height: box.height * parent.height,
});

/** A plain filled box. */
export const plain = (
  rect: Rect,
  fill: string,
  radius = 0,
  edge: Edge | null = null,
): DrawOp => ({ kind: "box", rect, fill, radius, edge });
