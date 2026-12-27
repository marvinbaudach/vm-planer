import {
  CATEGORIES,
  FORMATS,
  deriveSlots,
  rotateY,
  type Category,
  type RailFixture,
  type StoreFormat,
} from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { SHOULDER_DROP_M } from "../../src/scene/garments/templates.ts";

/**
 * Restated from pipeline/src/schemas/category.ts (`CATEGORY_LENGTH_CM`): the
 * pipeline is a separate project the web app does not import. Keep in step.
 */
const CATEGORY_LENGTH_CM: Readonly<Record<Category, number>> = {
  outerwear: 100,
  knit: 68,
  top: 72,
  trousers: 105,
  dress: 115,
};

/** A lower rail within this distance (cm) of a slot's floor position is "below" it. */
const SAME_POSITION_CM = 10;
const CM_PER_M = 100;
const SHOULDER_DROP_CM = SHOULDER_DROP_M * CM_PER_M;

/** Distance from the point (px, pz) to the bar of `rail` in the floor plane, in cm. */
function distanceToBarCm(rail: RailFixture, px: number, pz: number): number {
  const half = rail.params.lengthCm / 2;
  const along = rotateY(1, 0, rail.rotationY);
  const dx = px - rail.position.x;
  const dz = pz - rail.position.z;
  const t = Math.min(half, Math.max(-half, dx * along.x + dz * along.z));
  return Math.hypot(dx - t * along.x, dz - t * along.z);
}

/**
 * The smallest free hang in a format, in cm: for every hanging slot the
 * distance from its bar down to the next rail below at the same position, or
 * to the floor when there is none.
 */
function smallestFreeHangCm(format: StoreFormat): number {
  const rails = format.fixtures.filter(
    (fixture): fixture is RailFixture => fixture.type === "rail",
  );
  const hangs = deriveSlots(format)
    .filter((slot) => slot.kind === "hanging")
    .map((slot) => {
      const below = rails
        .filter((rail) => rail.id !== slot.fixtureId)
        .filter(
          (rail) => rail.position.y + rail.params.barHeightCm < slot.position.y,
        )
        .filter(
          (rail) =>
            distanceToBarCm(rail, slot.position.x, slot.position.z) <=
            SAME_POSITION_CM,
        )
        .map((rail) => rail.position.y + rail.params.barHeightCm);
      return slot.position.y - Math.max(0, ...below);
    });
  return Math.min(...hangs);
}

/**
 * known defect: double hang vs. model length, to be solved in packages/core
 *
 * Cases that fail today: a model hangs `SHOULDER_DROP_M` lower than the bar and
 * is as long as its category, so it overruns the rail below (or the floor).
 * Listed as "format:category" so each one is an explicit, reviewed exception.
 */
const KNOWN_DEFECTS: ReadonlySet<string> = new Set<string>([
  "flagship:outerwear",
  "flagship:trousers",
  "flagship:dress",
]);

describe("free hang under every rail vs. model length", () => {
  for (const format of Object.values(FORMATS)) {
    const freeHangCm = smallestFreeHangCm(format);
    for (const category of CATEGORIES) {
      const key = `${format.id}:${category}`;
      // `it.fails` flips red once the defect is fixed; then drop the key above.
      const run = KNOWN_DEFECTS.has(key) ? it.fails : it;
      run(`${key}: model hangs clear of the rail below`, () => {
        const neededCm = CATEGORY_LENGTH_CM[category] + SHOULDER_DROP_CM;
        expect(neededCm).toBeLessThanOrEqual(freeHangCm);
      });
    }
  }
});
