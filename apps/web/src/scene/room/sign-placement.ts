import {
  fixtureFootprint,
  type Fixture,
  type StoreFormat,
} from "@vm-planner/core";
import { SHELF_PANEL_OVERHANG_CM } from "../fixtures/dimensions.ts";
import { cmToM, type Tuple3 } from "../units.ts";
import {
  BACK_WALL_BAND_CM,
  MANNEQUIN_TOP_CM,
  RAIL_HOOK_HEIGHT_CM,
  SIGN_BAND_BIAS,
  SIGN_CAP_HEIGHT_CM,
  SIGN_CEILING_GAP_CM,
  SIGN_FIXTURE_CLEARANCE_CM,
  SIGN_MAX_BAND_SHARE,
  SIGN_MIN_BOTTOM_CM,
  SIGN_MIN_CAP_HEIGHT_CM,
  SIGN_WALL_GAP_M,
  TABLE_GOODS_HEIGHT_CM,
} from "./constants.ts";
import { signLayout } from "./sign-letters.ts";

/** Where the sign stands: the middle of its baseline, on the back wall. Metres. */
export type SignPlacement = {
  /** The middle of the letters' lower edge, just in front of the wall. */
  position: Tuple3;
  capHeightM: number;
  widthM: number;
};

/** An obstacle on the back wall: what it covers along x, and how high it reaches, in cm. */
type Obstacle = { minX: number; maxX: number; topCm: number };

/** How high a fixture, with whatever hangs or stands on it, reaches above the floor, in cm. */
function fixtureTopCm(fixture: Fixture): number {
  switch (fixture.type) {
    case "rail":
      return fixture.params.barHeightCm + RAIL_HOOK_HEIGHT_CM;
    case "wallShelf":
      return (
        Math.max(...fixture.params.levelHeightsCm) + SHELF_PANEL_OVERHANG_CM
      );
    case "table":
      return fixture.params.heightCm + TABLE_GOODS_HEIGHT_CM;
    case "mannequin":
      return MANNEQUIN_TOP_CM;
  }
}

function backWallObstacles(format: StoreFormat): Obstacle[] {
  const { widthCm, depthCm } = format.room;
  const backZ = -depthCm / 2;
  const fixtures = format.fixtures.flatMap((fixture): Obstacle[] => {
    const rect = fixtureFootprint(fixture);
    if (rect.minZ > backZ + BACK_WALL_BAND_CM) return [];
    return [{ minX: rect.minX, maxX: rect.maxX, topCm: fixtureTopCm(fixture) }];
  });
  const openings = format.openings
    .filter((opening) => opening.wall === "back")
    .map((opening): Obstacle => ({
      minX: opening.offsetCm - widthCm / 2,
      maxX: opening.offsetCm + opening.widthCm - widthCm / 2,
      topCm: opening.heightCm,
    }));
  return [...fixtures, ...openings];
}

/**
 * The wall sign of a format, centred on the back wall above everything that
 * stands or opens there, or `undefined` when the wall has no free band tall
 * enough (or is not built). Derived from format data only.
 */
export function signPlacement(format: StoreFormat): SignPlacement | undefined {
  if (format.openWalls.includes("back")) return undefined;
  const { widthCm, depthCm, heightCm } = format.room;
  const layout = signLayout();
  // The widest the sign can get decides which obstacles it may meet.
  const halfWidthCm = (layout.width * SIGN_CAP_HEIGHT_CM) / 2;
  const bottomCm = Math.max(
    SIGN_MIN_BOTTOM_CM,
    ...backWallObstacles(format)
      .filter(
        (obstacle) =>
          obstacle.maxX > -halfWidthCm && obstacle.minX < halfWidthCm,
      )
      .map((obstacle) => obstacle.topCm + SIGN_FIXTURE_CLEARANCE_CM),
  );
  const bandHeightCm = heightCm - SIGN_CEILING_GAP_CM - bottomCm;
  const capHeightCm = Math.min(
    SIGN_CAP_HEIGHT_CM,
    bandHeightCm * SIGN_MAX_BAND_SHARE,
  );
  if (capHeightCm < SIGN_MIN_CAP_HEIGHT_CM) return undefined;
  const signWidthCm = layout.width * capHeightCm;
  if (signWidthCm > widthCm) return undefined;
  const baselineCm = bottomCm + (bandHeightCm - capHeightCm) * SIGN_BAND_BIAS;
  return {
    position: [0, cmToM(baselineCm), cmToM(-depthCm / 2) + SIGN_WALL_GAP_M],
    capHeightM: cmToM(capHeightCm),
    widthM: cmToM(signWidthCm),
  };
}
