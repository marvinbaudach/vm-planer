import {
  GEOMETRY_TOLERANCE,
  boxOf,
  draftFixture,
  floorLine,
  moveFixture,
  moveFixtureY,
  snapTo,
  standsOnFloor,
  toFloor,
  type Fixture,
  type FixtureDraft,
} from "@vm-planner/wall";
import { FRONT_DROP, fixtureBox } from "./geometry.ts";

/** The id the ghost carries on the stage; the fixture placed from it gets the store's own. */
export const GHOST_ID = "ghost";

/** A place in the region box, as fractions of its width and height. */
export type Point = { readonly x: number; readonly y: number };

/**
 * The ghost: the draft at its start place, or with the bottom centre of its drawn body at `at`,
 * the stored bottom snapped to the floor line, or on it exactly for a fixture that stands on the
 * floor (`standsOnFloor`). The stage draws it and the store places it.
 * A fixture in front is drawn `FRONT_DROP` lower than the box it stores, but never below the
 * region's bottom edge (`fixtureBox`).
 */
export function ghostOf(
  fixtures: readonly Fixture[],
  id: string,
  draft: FixtureDraft,
  at?: Point,
): Fixture {
  const start = draftFixture(fixtures, id, draft);
  if (at === undefined) {
    return start;
  }
  const sideways = moveFixture(start, at.x - start.width / 2);
  const floor = floorLine(fixtures);
  if (standsOnFloor(sideways)) {
    return toFloor(sideways, floor);
  }
  // The drawn bottom is `FRONT_DROP` below the stored one.
  const bottom = snapTo(at.y - (draft.depth === "front" ? FRONT_DROP : 0), [
    floor,
  ]);
  return moveFixtureY(sideways, bottom - boxOf(sideways).height);
}

/** The drawn boxes overlap, edges that only touch do not count. */
function overlap(a: Fixture, b: Fixture): boolean {
  const boxA = fixtureBox(a);
  const boxB = fixtureBox(b);
  return (
    boxA.left < boxB.left + boxB.width - GEOMETRY_TOLERANCE &&
    boxB.left < boxA.left + boxA.width - GEOMETRY_TOLERANCE &&
    boxA.top < boxB.top + boxB.height - GEOMETRY_TOLERANCE &&
    boxB.top < boxA.top + boxA.height - GEOMETRY_TOLERANCE
  );
}

/** The fixture of the same depth whose drawn box overlaps the candidate's, if there is one. */
export function takenBy(
  fixtures: readonly Fixture[],
  candidate: Fixture,
): Fixture | undefined {
  return fixtures.find(
    (fixture) =>
      fixture.id !== candidate.id &&
      fixture.depth === candidate.depth &&
      overlap(fixture, candidate),
  );
}
