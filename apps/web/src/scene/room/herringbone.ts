/**
 * The herringbone layout of the floor, as a pure function. Planks are laid at
 * 45 degrees to the room, so the zig-zag runs along its axes like in the
 * reference photos. The layout is one square tile that repeats without a seam:
 * a plank that crosses the tile's edge is listed once, and whoever draws it
 * also draws it shifted by one tile.
 *
 * Construction: in a grid of cells one plank wide, a plank of length `n`
 * cells lies horizontal at (j + 2n*m, j) or vertical at (k + n + 2n*m,
 * k - n + 1), for all integers j, k, m. That tiles the plane exactly once and
 * repeats along (1, 1) and (2n, 0). Turned by 45 degrees, the lattice holds a
 * square tile with side `sqrt(2) * n * c` cells for every whole `c`.
 */

export type HerringboneSpec = {
  plankWidthCm: number;
  plankLengthCm: number;
  /** Whole number of periods per tile; the tile covers `2 * periods^2 * n` planks. */
  periods: number;
  seed: number;
};

export type Plank = {
  /** Centre inside the tile, in cm; both within [0, tileCm). */
  centerXCm: number;
  centerYCm: number;
  /** Direction of the long axis, in radians: +45 or -45 degrees. */
  angleRad: number;
  lengthCm: number;
  widthCm: number;
  /** In [0, 1): picks this plank's colour, so copies of one plank agree. */
  tone: number;
};

const QUARTER_TURN_RAD = Math.PI / 4;
const HALF_CELL_SCALE = 2;
const RANGE_FACTOR = 4;

/** A small seeded generator (mulberry32), so a layout is the same on every run. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function positiveMod(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}

/** Cells per plank length; the plank must be a whole number of widths long. */
function cellsPerPlank(spec: HerringboneSpec): number {
  const cells = spec.plankLengthCm / spec.plankWidthCm;
  if (!Number.isInteger(cells) || cells < 2) {
    throw new Error("A herringbone plank is a whole number of widths long.");
  }
  return cells;
}

/** Side of the square tile, in cm. */
export function herringboneTileCm(spec: HerringboneSpec): number {
  const n = cellsPerPlank(spec);
  return Math.SQRT2 * n * spec.periods * spec.plankWidthCm;
}

type Anchor = { horizontal: boolean; x: number; y: number };

/** Plank anchors over a window big enough to hold every plank of the tile. */
function anchors(n: number, periods: number): Anchor[] {
  const reach = RANGE_FACTOR * n * periods;
  const out: Anchor[] = [];
  for (let j = -reach; j <= reach; j += 1) {
    for (let m = -reach; m <= reach; m += 1) {
      out.push({ horizontal: true, x: j + 2 * n * m, y: j });
      out.push({ horizontal: false, x: j + n + 2 * n * m, y: j - n + 1 });
    }
  }
  return out;
}

/** The planks of one tile, in a fixed order; equal specs give equal layouts. */
export function herringbonePlanks(spec: HerringboneSpec): Plank[] {
  const n = cellsPerPlank(spec);
  // The tile in the turned frame (p, q) = (x + y, x - y), in half cells.
  const period = 2 * n * spec.periods * HALF_CELL_SCALE;
  const unitCm = spec.plankWidthCm / Math.SQRT2 / HALF_CELL_SCALE;
  const byKey = new Map<string, Omit<Plank, "tone">>();
  for (const { horizontal, x, y } of anchors(n, spec.periods)) {
    // Centre in half cells, so every value stays an integer.
    const cx = horizontal ? 2 * x + n : 2 * x + 1;
    const cy = horizontal ? 2 * y + 1 : 2 * y + n;
    const p = positiveMod(cx + cy, period);
    const q = positiveMod(cx - cy, period);
    const key = `${String(p)},${String(q)}`;
    if (byKey.has(key)) continue;
    byKey.set(key, {
      centerXCm: p * unitCm,
      centerYCm: q * unitCm,
      angleRad: horizontal ? QUARTER_TURN_RAD : -QUARTER_TURN_RAD,
      lengthCm: spec.plankLengthCm,
      widthCm: spec.plankWidthCm,
    });
  }
  const random = seededRandom(spec.seed);
  return [...byKey.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, plank]) => ({ ...plank, tone: random() }));
}
