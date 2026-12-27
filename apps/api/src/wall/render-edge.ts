import sharp from "sharp";
import { MAX_INPUT_PIXELS, openImage } from "../image/open.ts";
import type { ImageSize, PixelRect } from "../image/region.ts";
import { sideFeathers } from "./render-blend.ts";

export type EdgeSide = "top" | "right" | "bottom" | "left";
/** The largest correction made along each side, in pixels; a side left alone is absent. */
export type EdgeShifts = Partial<Record<EdgeSide, number>>;

export type EdgeLineUp = {
  /** The render with its structures moved onto the photo's along the edges. */
  readonly render: Buffer;
  readonly shifts: EdgeShifts;
};

/** The strip that is compared starts this far inside the edge: the outermost rows are the photo's under the feather. */
const STRIP_INSET = 8;
const STRIP_DEPTH = 32;
/** Along the edge the shift is estimated per window, windows overlapping by half. */
const WINDOW = 160;
const SEARCH = 64;
/** A larger shift is the model redrawing an object, not distorting the room: left alone. */
const MAX_SHIFT = 16;
/**
 * A smaller shift is not corrected: a seam of two or three pixels does not show,
 * while the bend a correction leaves in a table's rim or a rail does.
 */
const MIN_SHIFT = 5;
/** A window counts when its best match is this good and this far above the best one elsewhere. */
const MIN_PEAK = 0.75;
const MIN_LEAD = 0.3;
/** Shifts closer than this belong to the same peak when looking for the runner-up. */
const PEAK_WIDTH = 5;
/**
 * The correction fades out over the margin beyond the feather. Where that
 * stretch is shorter, a shift of several pixels bends a rail or a rim visibly
 * (measured: 8 px over 30 px), so such a side is left alone.
 */
const MIN_TAPER = 48;
/** A side with less photo than this beyond it is as good as on the photo's border: the sliver is not worth lining up with. */
const MIN_OUTSIDE = 48;
/** Below this the correction is not worth a pass over the image. */
const MIN_APPLIED = 0.5;
const RGB = 3;

const SIDES: readonly EdgeSide[] = ["top", "right", "bottom", "left"];

type Grey = {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
};

/** Mean of the strip next to `side`, per pixel along that side. */
function stripMeans(grey: Grey, side: EdgeSide): Float64Array {
  const vertical = side === "left" || side === "right";
  const length = vertical ? grey.height : grey.width;
  const across = vertical ? grey.width : grey.height;
  const first =
    side === "left" || side === "top"
      ? STRIP_INSET
      : across - STRIP_INSET - STRIP_DEPTH;
  const means = new Float64Array(length);
  for (let along = 0; along < length; along += 1) {
    let sum = 0;
    for (let k = first; k < first + STRIP_DEPTH; k += 1) {
      sum +=
        grey.data[vertical ? along * grey.width + k : k * grey.width + along] ??
        0;
    }
    means[along] = sum / STRIP_DEPTH;
  }
  return means;
}

function derivative(values: Float64Array): Float64Array {
  const out = new Float64Array(values.length - 1);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = (values[i + 1] ?? 0) - (values[i] ?? 0);
  }
  return out;
}

type Match = {
  readonly shift: number;
  readonly peak: number;
  readonly lead: number;
};

/**
 * Where the render's window `[start, start + WINDOW)` lies in the photo's
 * profile, as a shift: render position + shift = photo position. Correlation
 * of the zero-mean windows; the photo's profile is read past its ends as its
 * first and last value.
 */
function matchWindow(
  render: Float64Array,
  photo: Float64Array,
  start: number,
): Match | undefined {
  const a = render.subarray(start, start + WINDOW);
  const meanA = a.reduce((sum, value) => sum + value, 0) / WINDOW;
  let normA = 0;
  for (const value of a) normA += (value - meanA) ** 2;
  if (normA < 1e-6) return undefined;
  const scores: number[] = [];
  for (let shift = -SEARCH; shift <= SEARCH; shift += 1) {
    let meanB = 0;
    for (let i = 0; i < WINDOW; i += 1) meanB += at(photo, start + i + shift);
    meanB /= WINDOW;
    let dot = 0;
    let normB = 0;
    for (let i = 0; i < WINDOW; i += 1) {
      const b = at(photo, start + i + shift) - meanB;
      dot += ((a[i] ?? 0) - meanA) * b;
      normB += b * b;
    }
    scores.push(normB < 1e-6 ? -1 : dot / Math.sqrt(normA * normB));
  }
  let best = 0;
  scores.forEach((score, i) => {
    if (score > (scores[best] ?? -1)) best = i;
  });
  let runnerUp = -1;
  scores.forEach((score, i) => {
    if (Math.abs(i - best) > PEAK_WIDTH && score > runnerUp) runnerUp = score;
  });
  const peak = scores[best] ?? -1;
  return { shift: best - SEARCH, peak, lead: peak - runnerUp };
}

function at(values: Float64Array, index: number): number {
  return values[Math.min(Math.max(index, 0), values.length - 1)] ?? 0;
}

function windowStarts(length: number): number[] {
  const starts: number[] = [];
  const step = WINDOW / 2;
  for (let start = 0; start + WINDOW <= length; start += step)
    starts.push(start);
  const last = length - WINDOW;
  if (last > 0 && starts[starts.length - 1] !== last) starts.push(last);
  return starts;
}

/**
 * The shift to apply at every position along one side: the windows' reliable
 * shifts, blended with a raised-cosine weight where they overlap. A window
 * that is unreliable or whose shift is above `MAX_SHIFT` counts as shift 0, so
 * it pulls its neighbourhood towards "leave alone". All zeros when no window
 * qualified.
 */
function shiftsAlong(render: Float64Array, photo: Float64Array): Float64Array {
  const length = render.length;
  const total = new Float64Array(length);
  const weights = new Float64Array(length);
  let reliable = 0;
  for (const start of windowStarts(length)) {
    const match = matchWindow(render, photo, start);
    const good =
      match !== undefined &&
      match.peak >= MIN_PEAK &&
      match.lead >= MIN_LEAD &&
      Math.abs(match.shift) >= MIN_SHIFT &&
      Math.abs(match.shift) <= MAX_SHIFT;
    if (good) reliable += 1;
    for (let k = 0; k < WINDOW; k += 1) {
      const weight = Math.sin((Math.PI * (k + 0.5)) / WINDOW) ** 2;
      weights[start + k] = (weights[start + k] ?? 0) + weight;
      if (good)
        total[start + k] = (total[start + k] ?? 0) + weight * match.shift;
    }
  }
  const shifts = new Float64Array(length);
  if (reliable === 0) return shifts;
  for (let i = 0; i < length; i += 1) {
    const weight = weights[i] ?? 0;
    shifts[i] = weight > 0 ? (total[i] ?? 0) / weight : 0;
  }
  return shifts;
}

/** How much of the correction applies `distance` pixels from the edge: all of it over `full`, none from `margin` on. */
function falloff(distance: number, full: number, margin: number): number {
  if (distance <= full) return 1;
  if (distance >= margin) return 0;
  return 0.5 * (1 + Math.cos((Math.PI * (distance - full)) / (margin - full)));
}

type SideField = {
  readonly side: EdgeSide;
  /** Shift along the side, per pixel along it. */
  readonly shifts: Float64Array;
  readonly full: number;
  readonly margin: number;
};

async function greyOf(
  image: Uint8Array,
  rect: PixelRect | undefined,
): Promise<Grey> {
  let pipeline = (await openImage(image)).rotate();
  if (rect !== undefined) pipeline = pipeline.extract(rect);
  const { data, info } = await pipeline
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

function sampleRgb(
  rgb: Uint8Array,
  size: ImageSize,
  x: number,
  y: number,
): [number, number, number] {
  const cx = Math.min(Math.max(x, 0), size.width - 1);
  const cy = Math.min(Math.max(y, 0), size.height - 1);
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(x0 + 1, size.width - 1);
  const y1 = Math.min(y0 + 1, size.height - 1);
  const fx = cx - x0;
  const fy = cy - y0;
  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < RGB; c += 1) {
    const p = (px: number, py: number): number =>
      rgb[(py * size.width + px) * RGB + c] ?? 0;
    const top = p(x0, y0) * (1 - fx) + p(x1, y0) * fx;
    const bottom = p(x0, y1) * (1 - fx) + p(x1, y1) * fx;
    out[c] = top * (1 - fy) + bottom * fy;
  }
  return out;
}

/** Shifts of the vertical sides move pixels up or down, those of the horizontal sides left or right. */
function displace(
  fields: readonly SideField[],
  size: ImageSize,
  x: number,
  y: number,
): [number, number] {
  let dx = 0;
  let dy = 0;
  for (const field of fields) {
    const { side } = field;
    const distance =
      side === "left"
        ? x
        : side === "right"
          ? size.width - 1 - x
          : side === "top"
            ? y
            : size.height - 1 - y;
    const gain = falloff(distance, field.full, field.margin);
    if (gain === 0) continue;
    const along = side === "left" || side === "right" ? y : x;
    const shift = field.shifts[Math.min(along, field.shifts.length - 1)] ?? 0;
    if (side === "left" || side === "right") dy += gain * shift;
    else dx += gain * shift;
  }
  return [dx, dy];
}

/**
 * The model bends the room a little differently from place to place, so after
 * the global alignment a structure that crosses the render's edge (a rail, a
 * table's rim) can still sit a few pixels off from the same structure in the
 * photo it fades into. On every side of `rect` that is not on the photo's
 * border, this finds, per window along the side, how far the render has to
 * move to meet the photo (a 1-D correlation of a strip next to the edge), and
 * warps the render by that: in full across the feather, fading out to nothing
 * at the frame, so the frame itself is never touched. Windows that do not
 * match clearly, or want more than `MAX_SHIFT`, change nothing. Undefined when
 * no side was moved.
 */
export async function lineUpEdges(
  photo: Uint8Array,
  render: Uint8Array,
  rect: PixelRect,
  regionRect: PixelRect,
  photoSize: ImageSize,
): Promise<EdgeLineUp | undefined> {
  const feathers = sideFeathers(rect, regionRect, photoSize);
  const margins: Record<EdgeSide, number> = {
    top: regionRect.top - rect.top,
    left: regionRect.left - rect.left,
    right: rect.left + rect.width - (regionRect.left + regionRect.width),
    bottom: rect.top + rect.height - (regionRect.top + regionRect.height),
  };
  const open: Record<EdgeSide, boolean> = {
    top: rect.top >= MIN_OUTSIDE,
    left: rect.left >= MIN_OUTSIDE,
    right: photoSize.width - (rect.left + rect.width) >= MIN_OUTSIDE,
    bottom: photoSize.height - (rect.top + rect.height) >= MIN_OUTSIDE,
  };
  const sides = SIDES.filter(
    (side) => open[side] && margins[side] - feathers[side] >= MIN_TAPER,
  );
  if (sides.length === 0) return undefined;

  const [renderGrey, photoGrey] = await Promise.all([
    greyOf(render, undefined),
    greyOf(photo, rect),
  ]);
  if (renderGrey.width !== rect.width || renderGrey.height !== rect.height) {
    return undefined;
  }
  const minSide = Math.min(rect.width, rect.height);
  if (minSide < STRIP_INSET + STRIP_DEPTH || minSide < WINDOW + 1)
    return undefined;

  const fields: SideField[] = [];
  const shifts: EdgeShifts = {};
  for (const side of sides) {
    const along = shiftsAlong(
      derivative(stripMeans(renderGrey, side)),
      derivative(stripMeans(photoGrey, side)),
    );
    const largest = along.reduce(
      (max, value) => Math.max(max, Math.abs(value)),
      0,
    );
    if (largest < MIN_APPLIED) continue;
    fields.push({
      side,
      shifts: along,
      full: feathers[side],
      margin: margins[side],
    });
    shifts[side] = Math.round(largest * 10) / 10;
  }
  if (fields.length === 0) return undefined;

  const rgb = await sharp(render, { limitInputPixels: MAX_INPUT_PIXELS })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer();
  const size: ImageSize = { width: rect.width, height: rect.height };
  const out = Buffer.from(rgb);
  for (let y = 0; y < size.height; y += 1) {
    for (let x = 0; x < size.width; x += 1) {
      const [dx, dy] = displace(fields, size, x, y);
      if (dx === 0 && dy === 0) continue;
      const [r, g, b] = sampleRgb(rgb, size, x - dx, y - dy);
      const to = (y * size.width + x) * RGB;
      out[to] = Math.round(r);
      out[to + 1] = Math.round(g);
      out[to + 2] = Math.round(b);
    }
  }
  const png = await sharp(out, {
    raw: { width: size.width, height: size.height, channels: RGB },
  })
    .png({ compressionLevel: 1 })
    .toBuffer();
  return { render: png, shifts };
}
