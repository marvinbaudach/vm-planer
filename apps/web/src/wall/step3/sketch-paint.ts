import type { Box } from "../step2/geometry.ts";
import { knockOutBackdrop, visibleBounds } from "./sketch-cutout.ts";
import { fitRects, sideOutline } from "./sketch-layout.ts";
import type { DrawOp, Rect, SketchPlan } from "./sketch-ops.ts";
import { backdropMask, solidWindow } from "./sketch-window.ts";

/** A product photo as the painter needs it: drawable, with its own size. */
export type LoadedImage = ImageBitmap;

/** What `drawImage` takes here: a loaded photo or the canvas a cut-out of it was made on. */
type Drawable = LoadedImage | HTMLCanvasElement;

/** A photo's cut-out: what is drawn, and for a parcel's fabric the crop of it that is solid. */
type Cut = {
  readonly drawable: Drawable;
  /** The crop the fabric is taken from, or `null` when none is solid; `undefined` for a plain cut-out. */
  readonly fabric: Box | null | undefined;
  /** The crop the fabric was chosen for, so a different one is chosen again. */
  readonly planned: Box | null;
};

/**
 * The photo trimmed to the garment, on its own canvas, with its plain backdrop made transparent;
 * `opaque` keeps every pixel of the trimmed part as it is and finds, from where the knock-out
 * saw the backdrop, the window nearest `planned` that is fabric (`solidWindow`).
 */
function cutOut(image: LoadedImage, opaque: boolean, planned: Box | null): Cut {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d");
  if (ctx === null) {
    return { drawable: image, fabric: undefined, planned };
  }
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const knocked = knockOutBackdrop(pixels.data, pixels.width, pixels.height);
  const bounds = visibleBounds(knocked, pixels.width, pixels.height);
  const data = opaque ? pixels.data : knocked;
  canvas.width = bounds.width;
  canvas.height = bounds.height;
  // A resized canvas is blank; the dirty rectangle puts the garment's bounds at its origin.
  ctx.putImageData(
    new ImageData(data, pixels.width, pixels.height),
    -bounds.x,
    -bounds.y,
    bounds.x,
    bounds.y,
    bounds.width,
    bounds.height,
  );
  const fabric =
    opaque && planned !== null
      ? solidWindow(
          backdropMask(knocked, pixels.width, bounds, planned),
          planned,
        )
      : undefined;
  return { drawable: canvas, fabric, planned };
}

/**
 * What the cut-out of a photo is, by the photo: the repeated paints of one picture (step 2 draws it
 * again on every change) cut each photo once. A photo that is closed and dropped takes its entry.
 */
const cutouts = new WeakMap<LoadedImage, Cut>();
const opaqueCutouts = new WeakMap<LoadedImage, Cut>();

function cutOutOnce(
  image: LoadedImage,
  opaque: boolean,
  planned: Box | null,
): Cut {
  const cache = opaque ? opaqueCutouts : cutouts;
  const known = cache.get(image);
  if (known !== undefined && (!opaque || known.planned === planned)) {
    return known;
  }
  const cut = cutOut(image, opaque, planned);
  cache.set(image, cut);
  return cut;
}

/** The path of a rectangle with every corner rounded by `radius`, at most half its shorter side. */
function roundedRect(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  radius: number,
): void {
  const r = Math.max(Math.min(radius, rect.width / 2, rect.height / 2), 0);
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  ctx.beginPath();
  ctx.moveTo(rect.x + r, rect.y);
  ctx.arcTo(right, rect.y, right, bottom, r);
  ctx.arcTo(right, bottom, rect.x, bottom, r);
  ctx.arcTo(rect.x, bottom, rect.x, rect.y, r);
  ctx.arcTo(rect.x, rect.y, right, rect.y, r);
  ctx.closePath();
}

function paintBox(
  ctx: CanvasRenderingContext2D,
  op: Extract<DrawOp, { kind: "box" }>,
): void {
  const { rect, fill, radius, edge } = op;
  roundedRect(ctx, rect, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  if (edge !== null) {
    // The border lies inside the box: the stroke is centred on a path drawn half a line in.
    const half = edge.width / 2;
    roundedRect(
      ctx,
      {
        x: rect.x + half,
        y: rect.y + half,
        width: rect.width - edge.width,
        height: rect.height - edge.width,
      },
      radius - half,
    );
    ctx.strokeStyle = edge.color;
    ctx.lineWidth = edge.width;
    ctx.stroke();
  }
}

function paintPath(
  ctx: CanvasRenderingContext2D,
  op: Extract<DrawOp, { kind: "path" }>,
): void {
  const { rect, view, d, fill, edge } = op;
  const path = new Path2D();
  path.addPath(
    new Path2D(d),
    new DOMMatrix()
      .translate(rect.x, rect.y)
      .scale(rect.width / view.width, rect.height / view.height),
  );
  ctx.save();
  if (edge !== undefined) {
    // Stroked first, at twice the width: the fill covers the inner half and the seams between
    // the shape's parts, so only the contour stays.
    ctx.strokeStyle = edge.color;
    ctx.lineWidth = 2 * edge.width;
    ctx.lineJoin = "round";
    ctx.stroke(path);
  }
  ctx.fillStyle = fill;
  ctx.fill(path);
  ctx.restore();
}

const SHADOW_DARKNESS = 0.38;

/** A soft ellipse: darkest in the middle, fading out to nothing at its edge. */
function paintShadow(
  ctx: CanvasRenderingContext2D,
  op: Extract<DrawOp, { kind: "shadow" }>,
): void {
  const { rect } = op;
  const radius = rect.width / 2;
  ctx.save();
  ctx.translate(rect.x + radius, rect.y + rect.height / 2);
  ctx.scale(1, rect.height / rect.width);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  gradient.addColorStop(0, `rgba(0, 0, 0, ${String(SHADOW_DARKNESS)})`);
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, 2 * Math.PI);
  ctx.fill();
  ctx.restore();
}

const SIDE_SHADE = "rgba(20, 19, 18, 0.4)";
/** The shade along a side piece's left edge, as a fraction of its width. */
const SIDE_SHADE_WIDTH = 0.3;

/**
 * A side piece's source rectangle on a canvas of its own, with a shade over its left edge. The
 * shade is laid with `source-atop`, so it falls on the garment's own pixels only: where the
 * cut-out is transparent (the slope of a shoulder, a sleeve's gap, between trouser legs) the
 * wall photo below stays as it is. `null` where the browser gives no 2D canvas: no shade then.
 */
function shadedStrip(image: Drawable, from: Rect): HTMLCanvasElement | null {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(from.width));
  canvas.height = Math.max(1, Math.round(from.height));
  const ctx = canvas.getContext("2d");
  if (ctx === null) {
    return null;
  }
  ctx.drawImage(
    image,
    from.x,
    from.y,
    from.width,
    from.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  // A shade along the strip's left edge, so neighbouring pieces read as separate garments.
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = SIDE_SHADE;
  ctx.fillRect(0, 0, canvas.width * SIDE_SHADE_WIDTH, canvas.height);
  return canvas;
}

function paintImage(
  ctx: CanvasRenderingContext2D,
  op: Extract<DrawOp, { kind: "image" }>,
  image: Drawable,
): void {
  const { from, to } = fitRects(image, op.rect, op.fit, op.crop);
  const strip = op.fit.fit === "strip" ? shadedStrip(image, from) : null;
  const source = strip ?? image;
  const crop =
    strip === null
      ? from
      : { x: 0, y: 0, width: strip.width, height: strip.height };
  ctx.save();
  if (op.fit.fit === "strip") {
    ctx.beginPath();
    sideOutline(to).forEach(({ x, y }, index) => {
      if (index === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.closePath();
  } else {
    roundedRect(ctx, op.rect, op.radius);
  }
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    source,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    to.x,
    to.y,
    to.width,
    to.height,
  );
  ctx.restore();
}

/**
 * Draws a plan's ops onto the context, over whatever it holds. A photo that did not load
 * (`images` has no entry for its url) is left out; the box under it, if any, stays. A photo
 * drawn `cutout` is cut out once per loaded photo, however often it is drawn or painted; one
 * drawn `opaque` takes its crop from where the photo is solid fabric, or is left out when none is.
 */
export function paintSketch(
  ctx: CanvasRenderingContext2D,
  plan: SketchPlan,
  images: ReadonlyMap<string, LoadedImage>,
): void {
  for (const op of plan.ops) {
    switch (op.kind) {
      case "box":
        paintBox(ctx, op);
        break;
      case "path":
        paintPath(ctx, op);
        break;
      case "shadow":
        paintShadow(ctx, op);
        break;
      case "image": {
        const image = images.get(op.url);
        if (image === undefined) {
          break;
        }
        if (!op.cutout) {
          paintImage(ctx, op, image);
          break;
        }
        const { drawable, fabric } = cutOutOnce(image, op.opaque, op.crop);
        // No solid fabric in the photo: the box under the image stays, as for a photo not loaded.
        if (fabric !== null) {
          paintImage(
            ctx,
            fabric === undefined ? op : { ...op, crop: fabric },
            drawable,
          );
        }
        break;
      }
    }
  }
}
