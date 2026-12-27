import type { Vec3 } from "@vm-planner/core";
import {
  TRACK_LINE_TOLERANCE_CM,
  TRACK_MAX_GAP_CM,
  TRACK_PAIR_AXIS_TOLERANCE,
  TRACK_OVERHANG_CM,
  TRACK_STUB_LENGTH_CM,
} from "./constants.ts";

/** One straight track bar on the ceiling, in cm, in the horizontal plane. */
export type TrackBar = {
  centerX: number;
  centerZ: number;
  lengthCm: number;
  /** Direction of the bar in the XZ plane: atan2(dz, dx). */
  angleRad: number;
  /** The bar's spots: index into the input, and where the spot's head sits on the bar. */
  heads: readonly { index: number; x: number; z: number }[];
};

type Line = { x: number; z: number; dx: number; dz: number };

function lineThrough(a: Vec3, b: Vec3): Line | undefined {
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  if (length === 0) return undefined;
  return { x: a.x, z: a.z, dx: (b.x - a.x) / length, dz: (b.z - a.z) / length };
}

function distanceToLine(line: Line, point: Vec3): number {
  return Math.abs((point.x - line.x) * line.dz - (point.z - line.z) * line.dx);
}

function along(line: Line, point: Vec3): number {
  return (point.x - line.x) * line.dx + (point.z - line.z) * line.dz;
}

/** Tracks run parallel to the walls; only a bar of three or more spots may leave the axes. */
function isAxisAligned(line: Line): boolean {
  return (
    Math.abs(line.dx) <= TRACK_PAIR_AXIS_TOLERANCE ||
    Math.abs(line.dz) <= TRACK_PAIR_AXIS_TOLERANCE
  );
}

/** Splits spots, sorted along a line, wherever two neighbours are too far apart. */
function chains(
  line: Line,
  positions: readonly Vec3[],
  members: readonly number[],
): number[][] {
  const sorted = [...members].sort(
    (a, b) =>
      along(line, positions[a] ?? { x: 0, y: 0, z: 0 }) -
      along(line, positions[b] ?? { x: 0, y: 0, z: 0 }),
  );
  const out: number[][] = [];
  let previous = Number.NEGATIVE_INFINITY;
  for (const index of sorted) {
    const offset = along(line, positions[index] ?? { x: 0, y: 0, z: 0 });
    const last = out.at(-1);
    if (last && offset - previous <= TRACK_MAX_GAP_CM) last.push(index);
    else out.push([index]);
    previous = offset;
  }
  return out;
}

/**
 * The largest group of remaining spots that share one line through two of
 * them and sit close enough to be one bar, and that line.
 */
function bestLine(
  positions: readonly Vec3[],
  remaining: readonly number[],
): { line: Line; members: number[] } | undefined {
  let best: { line: Line; members: number[] } | undefined;
  remaining.forEach((first, at) => {
    for (const second of remaining.slice(at + 1)) {
      const a = positions[first];
      const b = positions[second];
      if (!a || !b) continue;
      const line = lineThrough(a, b);
      if (!line) continue;
      const near = remaining.filter((index) => {
        const point = positions[index];
        return (
          point !== undefined &&
          distanceToLine(line, point) <= TRACK_LINE_TOLERANCE_CM
        );
      });
      const chain = chains(line, positions, near).find(
        (members) => members.includes(first) && members.includes(second),
      );
      if (
        chain &&
        (chain.length > 2 || isAxisAligned(line)) &&
        chain.length > (best?.members.length ?? 1)
      ) {
        best = { line, members: chain };
      }
    }
  });
  return best;
}

function barOf(
  positions: readonly Vec3[],
  line: Line,
  members: readonly number[],
  overhangCm: number,
): TrackBar {
  const heads = members
    .map((index) => {
      const offset = along(line, positions[index] ?? { x: 0, y: 0, z: 0 });
      return {
        index,
        offset,
        x: line.x + line.dx * offset,
        z: line.z + line.dz * offset,
      };
    })
    .sort((a, b) => a.offset - b.offset);
  const first = heads[0]?.offset ?? 0;
  const last = heads.at(-1)?.offset ?? 0;
  const middle = (first + last) / 2;
  return {
    centerX: line.x + line.dx * middle,
    centerZ: line.z + line.dz * middle,
    lengthCm: last - first + 2 * overhangCm,
    angleRad: Math.atan2(line.dz, line.dx),
    heads: heads.map(({ index, x, z }) => ({ index, x, z })),
  };
}

/**
 * Track bars for a format's spots: the largest group of spots on one line
 * (within a tolerance) shares one bar, then the next largest, and so on. A spot
 * on no line with another gets a short stub along X. Every spot belongs to
 * exactly one bar. Deterministic for equal input.
 */
export function trackBars(positions: readonly Vec3[]): TrackBar[] {
  let remaining = positions.map((_, index) => index);
  const bars: TrackBar[] = [];
  while (remaining.length > 0) {
    const found = bestLine(positions, remaining);
    if (found) {
      bars.push(barOf(positions, found.line, found.members, TRACK_OVERHANG_CM));
      const taken = new Set(found.members);
      remaining = remaining.filter((index) => !taken.has(index));
      continue;
    }
    const [index, ...rest] = remaining;
    const point = positions[index ?? 0];
    if (index === undefined || !point) break;
    const stub: Line = { x: point.x, z: point.z, dx: 1, dz: 0 };
    bars.push(barOf(positions, stub, [index], TRACK_STUB_LENGTH_CM / 2));
    remaining = rest;
  }
  return bars;
}
