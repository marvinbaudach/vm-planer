import { rotateY, roundCm } from "../geometry.ts";
import { fixtureSize } from "../footprint.ts";
import type { Fixture, Room, StoreFormat } from "../schemas/format.ts";
import type { Vec3 } from "../vocab.ts";

/** Spots hang this far below the ceiling. */
const SPOT_DROP_CM = 5;
/** Spots sit this far in front of a wall fixture's front edge. */
const SPOT_FRONT_OFFSET_CM = 60;
/** About one spot per this much wall fixture run. */
const RUN_PER_SPOT_CM = 150;
/** Two spots over the centre zone, this far either side of its centroid. */
const CENTER_SPOT_SPREAD_CM = 100;

const WALL_ZONES = new Set(["wall-left", "wall-back", "wall-right"]);

function wallFixtureSpots(fixture: Fixture, ceilingY: number): Vec3[] {
  const { widthCm, depthCm } = fixtureSize(fixture);
  const count = Math.max(1, Math.round(widthCm / RUN_PER_SPOT_CM));
  return Array.from({ length: count }, (_, i) => {
    const localX = -widthCm / 2 + (widthCm * (i + 0.5)) / count;
    const offset = rotateY(
      localX,
      depthCm / 2 + SPOT_FRONT_OFFSET_CM,
      fixture.rotationY,
    );
    return {
      x: roundCm(fixture.position.x + offset.x),
      y: ceilingY,
      z: roundCm(fixture.position.z + offset.z),
    };
  });
}

function centerSpots(fixtures: Fixture[], ceilingY: number): Vec3[] {
  if (fixtures.length === 0) return [];
  const cx =
    fixtures.reduce((sum, f) => sum + f.position.x, 0) / fixtures.length;
  const cz =
    fixtures.reduce((sum, f) => sum + f.position.z, 0) / fixtures.length;
  return [-CENTER_SPOT_SPREAD_CM, CENTER_SPOT_SPREAD_CM].map((dx) => ({
    x: roundCm(cx + dx),
    y: ceilingY,
    z: roundCm(cz),
  }));
}

/**
 * Track spots: about one per 150 cm of each wall fixture run, 60 cm in front
 * of it, plus two over the centre zone when the format has one. A double hang
 * shares its spots.
 */
export function ceilingTrackFor(
  room: Room,
  fixtures: Fixture[],
): StoreFormat["ceilingTrack"] {
  const ceilingY = room.heightCm - SPOT_DROP_CM;
  const all = [
    ...fixtures
      .filter((f) => WALL_ZONES.has(f.zone))
      .flatMap((f) => wallFixtureSpots(f, ceilingY)),
    ...centerSpots(
      fixtures.filter((f) => f.zone === "center"),
      ceilingY,
    ),
  ];
  const seen = new Set<string>();
  const positions = all.filter((p) => {
    const key = `${String(p.x)},${String(p.z)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { positions };
}
