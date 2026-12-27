import { FORMATS, type StoreFormat, type Wall } from "@vm-planner/core";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  MIN_LINTEL_CM,
  roomWalls,
  wallPieces,
  type WallPiece,
} from "../../src/scene/wall-geometry.ts";

const flagship = FORMATS.flagship;
const WALLS: readonly Wall[] = ["front", "back", "left", "right"];

/** The plane's front normal (+Z) in the world. */
function normalOf(piece: WallPiece): Vector3 {
  return new Vector3(0, 0, 1).applyAxisAngle(
    new Vector3(0, 1, 0),
    piece.rotationY,
  );
}

/** World x or z (in cm) of the piece's left and right edge along the wall's axis. */
function extentCm(piece: WallPiece): { from: number; to: number } {
  const along = new Vector3(1, 0, 0).applyAxisAngle(
    new Vector3(0, 1, 0),
    piece.rotationY,
  );
  const axis = Math.abs(along.x) > 0.5 ? "x" : "z";
  const center = (axis === "x" ? piece.position[0] : piece.position[2]) * 100;
  const half = (piece.width * 100) / 2;
  return { from: center - half, to: center + half };
}

describe("wall pieces", () => {
  it("faces every wall into the room", () => {
    for (const format of Object.values(FORMATS)) {
      for (const piece of roomWalls(format)) {
        const toCenter = new Vector3(-piece.position[0], 0, -piece.position[2]);
        expect(
          normalOf(piece).dot(toCenter),
          `${format.id} ${piece.wall}`,
        ).toBeGreaterThan(0);
      }
    }
  });

  it("builds no pieces for open walls", () => {
    const walls = new Set(
      roomWalls(FORMATS["shop-in-shop"]).map((p) => p.wall),
    );
    expect([...walls].sort()).toEqual(["back", "left"]);
  });

  it("covers a closed wall without openings with one full piece", () => {
    const pieces = wallPieces(flagship, "back");
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.width).toBeCloseTo(14, 6);
    expect(pieces[0]?.height).toBeCloseTo(4, 6);
  });

  it("leaves the flagship door open at world x = 0 and keeps a lintel above", () => {
    const door = flagship.openings.find((o) => o.kind === "door");
    expect(door).toBeDefined();
    const pieces = wallPieces(flagship, "front");
    const lintel = pieces.find(
      (p) => p.position[1] * 100 > 270 && Math.abs(p.width * 100 - 200) < 1e-6,
    );
    expect(lintel).toBeDefined();
    const { from, to } = extentCm(lintel as WallPiece);
    expect(from).toBeCloseTo(-100, 4);
    expect(to).toBeCloseTo(100, 4);
    // No full-height piece covers the doorway.
    const full = pieces.filter((p) => p.height * 100 > 399);
    for (const piece of full) {
      const e = extentCm(piece);
      expect(e.to <= -100 + 1e-6 || e.from >= 100 - 1e-6).toBe(true);
    }
  });

  it("places openings from the minimum-coordinate end on every wall", () => {
    const base: StoreFormat = { ...flagship, openings: [], openWalls: [] };
    const cases: { wall: Wall; axis: "x" | "z"; min: number }[] = [
      { wall: "front", axis: "x", min: -700 },
      { wall: "back", axis: "x", min: -700 },
      { wall: "left", axis: "z", min: -500 },
      { wall: "right", axis: "z", min: -500 },
    ];
    for (const { wall, axis, min } of cases) {
      const format: StoreFormat = {
        ...base,
        openings: [
          { wall, kind: "window", offsetCm: 100, widthCm: 200, heightCm: 250 },
        ],
      };
      const lintel = wallPieces(format, wall).find(
        (p) => p.position[1] * 100 > 250,
      );
      expect(lintel, wall).toBeDefined();
      const index = axis === "x" ? 0 : 2;
      const centerCm = (lintel as WallPiece).position[index] * 100;
      expect(centerCm, wall).toBeCloseTo(min + 100 + 100, 4);
    }
  });

  it("tiles each wall exactly: piece areas plus opening areas equal the wall", () => {
    for (const format of Object.values(FORMATS)) {
      for (const wall of WALLS) {
        const pieces = wallPieces(format, wall);
        const lengthM =
          (wall === "front" || wall === "back"
            ? format.room.widthCm
            : format.room.depthCm) / 100;
        const openingArea = format.openings
          .filter((o) => o.wall === wall)
          .reduce(
            (sum, o) =>
              sum +
              (o.widthCm / 100) *
                (Math.min(o.heightCm, format.room.heightCm - MIN_LINTEL_CM) /
                  100),
            0,
          );
        const area = pieces.reduce((sum, p) => sum + p.width * p.height, 0);
        expect(area + openingArea, `${format.id} ${wall}`).toBeCloseTo(
          lengthM * (format.room.heightCm / 100),
          6,
        );
      }
    }
  });

  it("merges overlapping openings and clamps a tall opening below the ceiling", () => {
    const format: StoreFormat = {
      ...flagship,
      openings: [
        {
          wall: "back",
          kind: "window",
          offsetCm: 100,
          widthCm: 300,
          heightCm: 200,
        },
        {
          wall: "back",
          kind: "window",
          offsetCm: 300,
          widthCm: 300,
          heightCm: 999,
        },
      ],
    };
    const pieces = wallPieces(format, "back");
    const lintel = pieces.filter((p) => p.position[1] * 100 > 300);
    expect(lintel).toHaveLength(1);
    expect(lintel[0]?.width).toBeCloseTo(5, 6);
    expect((lintel[0]?.height ?? 0) * 100).toBeCloseTo(MIN_LINTEL_CM, 6);
  });
});
