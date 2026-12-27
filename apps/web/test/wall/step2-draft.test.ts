import {
  boxOf,
  createFixture,
  newDraft,
  type Fixture,
  type FixtureDraft,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { ghostOf, takenBy } from "../../src/wall/step2/draft.ts";
import { fixtureBox } from "../../src/wall/step2/geometry.ts";

/** A rail from the photo with a box: standing on the line 0.8, which is the floor line. */
const photoRail = (over: Partial<Fixture> = {}): Fixture => ({
  ...createFixture({
    id: "photo",
    type: "rail",
    origin: "detected",
    x: 0,
    width: 0.2,
    y: 0.4,
    height: 0.4,
  }),
  ...over,
});

const added = (
  id: string,
  x: number,
  width: number,
  over: Partial<Fixture> = {},
): Fixture => ({
  ...createFixture({ id, type: "table", origin: "added", x, width }),
  ...over,
});

const drawnBottomCentre = (fixture: Fixture): { x: number; y: number } => {
  const box = fixtureBox(fixture);
  return { x: box.left + box.width / 2, y: box.top + box.height };
};

const draft = (over: Partial<FixtureDraft> = {}): FixtureDraft => ({
  ...newDraft("rail"),
  ...over,
});

describe("ghostOf", () => {
  it("is the draft at its start place without a pointer", () => {
    const ghost = ghostOf([], "g", draft());
    expect(ghost).toMatchObject({ id: "g", origin: "added", x: 0.4 });
  });

  it("puts the drawn bottom centre of a wall fixture at the pointer", () => {
    const ghost = ghostOf([], "g", draft(), { x: 0.5, y: 0.6 });
    const centre = drawnBottomCentre(ghost);
    expect(centre.x).toBeCloseTo(0.5);
    expect(centre.y).toBeCloseTo(0.6);
  });

  it("puts a fixture in front on the floor line, whatever the pointer says", () => {
    const ghost = ghostOf([], "g", draft({ depth: "front" }), {
      x: 0.5,
      y: 0.6,
    });
    expect(ghost.depth).toBe("front");
    expect(drawnBottomCentre(ghost).x).toBeCloseTo(0.5);
    const box = boxOf(ghost);
    expect(box.y + box.height).toBeCloseTo(1);
  });

  it("puts a table dropped 0.2 above the floor line on the floor line", () => {
    const ghost = ghostOf([photoRail()], "g", newDraft("table"), {
      x: 0.5,
      y: 0.8 - 0.2,
    });
    expect((ghost.y ?? 0) + (ghost.height ?? 0)).toBeCloseTo(0.8);
  });

  it("keeps the draft's height and columns", () => {
    const ghost = ghostOf([], "g", draft({ columns: 2, height: 0.3 }), {
      x: 0.5,
      y: 0.9,
    });
    expect(ghost.height).toBeCloseTo(0.3);
    expect(ghost.columns).toBe(2);
  });

  it("snaps the stored bottom to the photo's floor line when the pointer is near it", () => {
    const ghost = ghostOf([photoRail()], "g", draft({ height: 0.3 }), {
      x: 0.5,
      y: 0.8 + 0.02,
    });
    expect((ghost.y ?? 0) + (ghost.height ?? 0)).toBeCloseTo(0.8);
  });

  it("snaps the stored bottom of a fixture in front, not its drawn one", () => {
    const ghost = ghostOf(
      [photoRail()],
      "g",
      draft({ depth: "front", height: 0.3 }),
      { x: 0.5, y: 0.8 + 0.09 + 0.02 },
    );
    expect((ghost.y ?? 0) + (ghost.height ?? 0)).toBeCloseTo(0.8);
  });

  it("does not snap when the pointer is farther from the line than the snap distance", () => {
    const ghost = ghostOf([photoRail()], "g", draft({ height: 0.3 }), {
      x: 0.5,
      y: 0.6,
    });
    expect((ghost.y ?? 0) + (ghost.height ?? 0)).toBeCloseTo(0.6);
  });

  it("snaps to the region's bottom edge when the photo gives no floor", () => {
    const ghost = ghostOf([], "g", draft(), { x: 0.5, y: 0.98 });
    expect(drawnBottomCentre(ghost).y).toBeCloseTo(1);
  });

  it("stays inside the region wherever the pointer is", () => {
    for (const at of [
      { x: -1, y: -1 },
      { x: 2, y: 2 },
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ]) {
      const ghost = ghostOf([], "g", draft(), at);
      expect(ghost.x).toBeGreaterThanOrEqual(0);
      expect(ghost.x + ghost.width).toBeLessThanOrEqual(1 + 1e-9);
      expect(ghost.y ?? 0).toBeGreaterThanOrEqual(0);
      expect((ghost.y ?? 0) + (ghost.height ?? 0)).toBeLessThanOrEqual(
        1 + 1e-9,
      );
    }
  });
});

describe("takenBy", () => {
  const candidate = added("c", 0.4, 0.2);

  it("names the fixture of the same depth whose drawn box overlaps", () => {
    const other = added("o", 0.5, 0.2);
    expect(takenBy([other], candidate)).toBe(other);
  });

  it("is nothing when the place is free", () => {
    expect(takenBy([], candidate)).toBeUndefined();
    expect(takenBy([added("o", 0.7, 0.2)], candidate)).toBeUndefined();
  });

  it("does not count edges that only touch", () => {
    expect(takenBy([added("o", 0.6, 0.2)], candidate)).toBeUndefined();
  });

  it("does not count a fixture of the other depth: a table in front of a rail", () => {
    const rail = added("o", 0.4, 0.2, { depth: "wall" });
    expect(takenBy([rail], { ...candidate, depth: "front" })).toBeUndefined();
  });

  it("does not count a box above another one", () => {
    const above = added("o", 0.4, 0.2, { y: 0.1, height: 0.2 });
    const below = { ...candidate, y: 0.5, height: 0.2 };
    expect(takenBy([above], below)).toBeUndefined();
    expect(takenBy([above], { ...below, y: 0.2 })).toBe(above);
  });

  it("does not name the candidate itself", () => {
    expect(takenBy([candidate], candidate)).toBeUndefined();
  });

  it("measures the drawn box: a fixture in front is larger than its width", () => {
    const front = { ...candidate, depth: "front" as const };
    // Stored edges touch (0.6), but the drawn box of the one in front reaches 0.012 over.
    const neighbour = added("o", 0.6, 0.2, { depth: "front" });
    expect(takenBy([neighbour], front)).toBe(neighbour);
  });
});
