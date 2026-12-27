import type { Opening, StoreFormat, Wall } from "@vm-planner/core";
import { cmToM, degToRad, type Tuple3 } from "./units.ts";

/** Wall material above an opening, so a tall opening never reaches the ceiling. */
export const MIN_LINTEL_CM = 5;

/** A flat rectangle of wall, facing into the room. Metres and radians. */
export type WallPiece = {
  wall: Wall;
  position: Tuple3;
  rotationY: number;
  width: number;
  height: number;
};

type WallFrame = {
  /** Wall centre on the floor, in cm. */
  centerX: number;
  centerZ: number;
  /** Degrees about +Y that turn the plane's +Z normal into the room. */
  rotationYDeg: number;
  /**
   * Openings are measured from the minimum-coordinate end of the wall. When the
   * plane's local +X runs the other way, offsets are mirrored.
   */
  mirrored: boolean;
  lengthCm: number;
};

function frameOf(format: StoreFormat, wall: Wall): WallFrame {
  const { widthCm, depthCm } = format.room;
  switch (wall) {
    case "back":
      return {
        centerX: 0,
        centerZ: -depthCm / 2,
        rotationYDeg: 0,
        mirrored: false,
        lengthCm: widthCm,
      };
    case "front":
      return {
        centerX: 0,
        centerZ: depthCm / 2,
        rotationYDeg: 180,
        mirrored: true,
        lengthCm: widthCm,
      };
    case "left":
      return {
        centerX: -widthCm / 2,
        centerZ: 0,
        rotationYDeg: 90,
        mirrored: true,
        lengthCm: depthCm,
      };
    case "right":
      return {
        centerX: widthCm / 2,
        centerZ: 0,
        rotationYDeg: -90,
        mirrored: false,
        lengthCm: depthCm,
      };
  }
}

/** An opening as a span along the plane's local X, centred on the wall, in cm. */
type LocalSpan = { from: number; to: number; heightCm: number };

function localSpan(opening: Opening, frame: WallFrame): LocalSpan {
  const start = opening.offsetCm - frame.lengthCm / 2;
  const end = start + opening.widthCm;
  return frame.mirrored
    ? { from: -end, to: -start, heightCm: opening.heightCm }
    : { from: start, to: end, heightCm: opening.heightCm };
}

/**
 * Sorted, non-overlapping spans. Openings run from the floor, so a wall is
 * piers between them plus a lintel above each. Overlaps are merged to the taller.
 */
function openingSpans(
  openings: readonly Opening[],
  frame: WallFrame,
  wallHeightCm: number,
): LocalSpan[] {
  const maxHeight = wallHeightCm - MIN_LINTEL_CM;
  const sorted = openings
    .map((opening) => localSpan(opening, frame))
    .map((span) => ({ ...span, heightCm: Math.min(span.heightCm, maxHeight) }))
    .sort((a, b) => a.from - b.from);
  const merged: LocalSpan[] = [];
  for (const span of sorted) {
    const last = merged.at(-1);
    if (last && span.from < last.to) {
      merged[merged.length - 1] = {
        from: last.from,
        to: Math.max(last.to, span.to),
        heightCm: Math.max(last.heightCm, span.heightCm),
      };
    } else {
      merged.push(span);
    }
  }
  return merged;
}

function pieceFor(
  wall: Wall,
  frame: WallFrame,
  localFromCm: number,
  localToCm: number,
  bottomCm: number,
  topCm: number,
): WallPiece | undefined {
  const widthCm = localToCm - localFromCm;
  const heightCm = topCm - bottomCm;
  if (widthCm <= 0 || heightCm <= 0) return undefined;
  const localCenter = (localFromCm + localToCm) / 2;
  const yaw = degToRad(frame.rotationYDeg);
  // The plane's local +X in world: (cos yaw, 0, -sin yaw).
  const x = frame.centerX + localCenter * Math.cos(yaw);
  const z = frame.centerZ - localCenter * Math.sin(yaw);
  return {
    wall,
    position: [cmToM(x), cmToM(bottomCm + heightCm / 2), cmToM(z)],
    rotationY: yaw,
    width: cmToM(widthCm),
    height: cmToM(heightCm),
  };
}

/** The pieces of one wall: piers between openings and a lintel above each. */
export function wallPieces(format: StoreFormat, wall: Wall): WallPiece[] {
  const frame = frameOf(format, wall);
  const wallHeightCm = format.room.heightCm;
  const spans = openingSpans(
    format.openings.filter((opening) => opening.wall === wall),
    frame,
    wallHeightCm,
  );
  const half = frame.lengthCm / 2;
  const pieces: (WallPiece | undefined)[] = [];
  let cursor = -half;
  for (const span of spans) {
    pieces.push(
      pieceFor(wall, frame, cursor, span.from, 0, wallHeightCm),
      pieceFor(wall, frame, span.from, span.to, span.heightCm, wallHeightCm),
    );
    cursor = span.to;
  }
  pieces.push(pieceFor(wall, frame, cursor, half, 0, wallHeightCm));
  return pieces.filter((piece): piece is WallPiece => piece !== undefined);
}

/** Every built wall; walls in `openWalls` produce nothing. */
export function roomWalls(format: StoreFormat): WallPiece[] {
  return (["back", "front", "left", "right"] as const)
    .filter((wall) => !format.openWalls.includes(wall))
    .flatMap((wall) => wallPieces(format, wall));
}

/** An opening of a built wall, placed in the scene: where its frame stands. Metres and radians. */
export type OpeningPlacement = {
  wall: Wall;
  kind: Opening["kind"];
  /** The centre of the opening at floor level, on the wall plane. */
  position: Tuple3;
  rotationY: number;
  width: number;
  height: number;
};

/** Every opening of a built wall, with the height clamped as the wall cut-out is. */
export function openingPlacements(format: StoreFormat): OpeningPlacement[] {
  return format.openings
    .filter((opening) => !format.openWalls.includes(opening.wall))
    .map((opening) => {
      const frame = frameOf(format, opening.wall);
      const span = localSpan(opening, frame);
      const localCenter = (span.from + span.to) / 2;
      const yaw = degToRad(frame.rotationYDeg);
      const heightCm = Math.min(
        opening.heightCm,
        format.room.heightCm - MIN_LINTEL_CM,
      );
      return {
        wall: opening.wall,
        kind: opening.kind,
        position: [
          cmToM(frame.centerX + localCenter * Math.cos(yaw)),
          0,
          cmToM(frame.centerZ - localCenter * Math.sin(yaw)),
        ],
        rotationY: yaw,
        width: cmToM(opening.widthCm),
        height: cmToM(heightCm),
      };
    });
}
