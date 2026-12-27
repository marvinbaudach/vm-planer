import type { Figure, Fixture, Product, Region } from "@vm-planner/wall";
import {
  fixtureBox,
  slotBoxes,
  stackLevel,
  type Box,
} from "../step2/geometry.ts";
import { bodyOps } from "./sketch-bodies.ts";
import {
  at,
  type DrawOp,
  type ImageFit,
  type Ink,
  type Rect,
  type Size,
  type SketchPlan,
} from "./sketch-ops.ts";
import { wareOps } from "./sketch-ware.ts";

export type { DrawOp, Rect, Size, SketchPlan } from "./sketch-ops.ts";
export { HANGING_FILL, HOOK_LENGTH } from "./sketch-ware.ts";

/** The longer side of the exported sketch, in pixels. */
export const SKETCH_LONG_SIDE = 1024;

/** The page's `em` in the sketch is this fraction of the photo's width (`Step2Stage`). */
const EM_PER_PHOTO_WIDTH = 0.00887;

/** The region's pixel ratio, the longer side `SKETCH_LONG_SIDE`; at least one pixel each way. */
export function sketchSize(region: Region, photo: Size): Size {
  const aspect = (region.width * photo.width) / (region.height * photo.height);
  const long = SKETCH_LONG_SIDE;
  return aspect >= 1
    ? { width: long, height: Math.max(Math.round(long / aspect), 1) }
    : { width: Math.max(Math.round(long * aspect), 1), height: long };
}

/**
 * A fixture that is in the photo draws no body of its own; a fixture the user added draws a plain
 * one (`bodyOps`). Then the products on its slots.
 */
function fixtureOps(fixture: Fixture, region: Rect, ink: Ink): DrawOp[] {
  // `region` is the whole canvas here, so its width is the bound for a rail's feet.
  const rect = at(region, fixtureBox(fixture));
  const body =
    fixture.origin === "detected"
      ? []
      : bodyOps(fixture, rect, ink, region.width);
  const slots = slotBoxes(fixture, ink.figure).flatMap((box, index) =>
    wareOps(fixture, at(rect, box), index, ink),
  );
  return [...body, ...slots];
}

/**
 * What the sketch export draws: the region of the photo over the whole sketch, then every
 * fixture from the geometry of step 2 (wall before front, as in the DOM). A fixture from the photo
 * has no body, the photo shows it; an added one has a plain body. The products are drawn as
 * hanging pieces on a hook, folded parcels and garments on a figure. Empty slots draw nothing. A
 * fixture in front is drawn whole inside the region (`fixtureBox` fits it), so nothing is cut off.
 */
export function planSketch(input: {
  readonly region: Region;
  readonly photo: Size;
  readonly fixtures: readonly Fixture[];
  readonly products: readonly Product[];
  /** The figure of the mannequins: the brand's. */
  readonly figure?: Figure;
}): SketchPlan {
  const { region, photo, fixtures, products, figure } = input;
  const size = sketchSize(region, photo);
  const ink: Ink = {
    em: (EM_PER_PHOTO_WIDTH * size.width) / region.width,
    products: new Map(products.map((product) => [product.id, product])),
    ...(figure === undefined ? {} : { figure }),
  };
  const whole: Rect = { x: 0, y: 0, ...size };
  const ordered = [...fixtures].sort(
    (a, b) => stackLevel(a.depth, false) - stackLevel(b.depth, false),
  );
  return {
    size,
    crop: {
      x: region.x * photo.width,
      y: region.y * photo.height,
      width: region.width * photo.width,
      height: region.height * photo.height,
    },
    ops: ordered.flatMap((fixture) => fixtureOps(fixture, whole, ink)),
  };
}

/** Where a photo of `image`'s size is cut from and drawn to, to fill or fit `box` as `fit` says. */
export type FitRects = { readonly from: Rect; readonly to: Rect };

/**
 * `object-fit` and `object-position` for a canvas: the source and destination of `drawImage`.
 * With `crop` (fractions of the photo) only that part of the photo is used. A `stretch` fit takes
 * the whole source into the whole box.
 */
export function fitRects(
  image: Size,
  box: Rect,
  fit: ImageFit,
  crop: Box | null = null,
): FitRects {
  // Not `...image`: an `ImageBitmap` keeps its size in getters, which a spread does not copy.
  const source: Rect =
    crop === null
      ? { x: 0, y: 0, width: image.width, height: image.height }
      : {
          x: crop.left * image.width,
          y: crop.top * image.height,
          width: crop.width * image.width,
          height: crop.height * image.height,
        };
  if (fit.fit === "stretch") {
    return { from: source, to: box };
  }
  if (fit.fit === "strip") {
    const scale = Math.min(
      fit.frame.width / source.width,
      fit.frame.height / source.height,
    );
    const wide = Math.min(box.width / scale, source.width);
    return {
      from: {
        x: source.x + (source.width - wide) * fit.x,
        y: source.y,
        width: wide,
        height: source.height,
      },
      to: {
        x: box.x,
        y: fit.frame.y,
        width: wide * scale,
        height: source.height * scale,
      },
    };
  }
  const scale =
    fit.fit === "cover"
      ? Math.max(box.width / source.width, box.height / source.height)
      : Math.min(box.width / source.width, box.height / source.height);
  const shown: Size = {
    width: source.width * scale,
    height: source.height * scale,
  };
  if (fit.fit === "cover") {
    const from: Size = {
      width: box.width / scale,
      height: box.height / scale,
    };
    return {
      from: {
        x: source.x + (source.width - from.width) * fit.x,
        y: source.y + (source.height - from.height) * fit.y,
        ...from,
      },
      to: box,
    };
  }
  return {
    from: source,
    to: {
      x: box.x + (box.width - shown.width) * fit.x,
      y: box.y + (box.height - shown.height) * fit.y,
      ...shown,
    },
  };
}

/** How wide a garment seen from the side is at its top, as a fraction of its width. */
const SIDE_TOP = 0.45;
/** How far down the shoulder slope reaches full width, as a fraction of the garment's length. */
const SIDE_SHOULDER = 0.12;

/**
 * The outline of a garment seen from the side hanging in `box`: narrow at the hanger, full width
 * from the shoulder down. The corners, clockwise from the top left.
 */
export function sideOutline(box: Rect): readonly { x: number; y: number }[] {
  const inset = (box.width * (1 - SIDE_TOP)) / 2;
  const shoulder = box.y + box.height * SIDE_SHOULDER;
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  return [
    { x: box.x + inset, y: box.y },
    { x: right - inset, y: box.y },
    { x: right, y: shoulder },
    { x: right, y: bottom },
    { x: box.x, y: bottom },
    { x: box.x, y: shoulder },
  ];
}

/** The photo urls a plan draws, each once, in order of first use. */
export function imageUrlsOf(ops: readonly DrawOp[]): readonly string[] {
  return [
    ...new Set(ops.flatMap((op) => (op.kind === "image" ? [op.url] : []))),
  ];
}
