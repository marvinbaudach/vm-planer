import { createFixture, type Fixture } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { fixtureBox } from "../../src/wall/step2/geometry.ts";
import { tagLayout } from "../../src/wall/step2/tag-layout.ts";

const REGION_WIDTH = 0.55;

const make = (id: string, type: Fixture["type"], x: number, width: number) =>
  createFixture({ id, type, origin: "added", x, width });

const lanesOf = (fixtures: readonly Fixture[]): number[] => {
  const places = tagLayout(fixtures, REGION_WIDTH);
  return fixtures.map((fixture) => places.get(fixture.id)?.lane ?? -1);
};

describe("tagLayout", () => {
  it("keeps tags that stand apart in the lowest lane, each over its own fixture", () => {
    const rail = make("a", "rail", 0, 0.2);
    const table = make("b", "table", 0.7, 0.3);
    const places = tagLayout([rail, table], REGION_WIDTH);
    expect(lanesOf([rail, table])).toEqual([0, 0]);
    expect(places.get("a")?.baseline).toBe(fixtureBox(rail).top);
    expect(places.get("b")?.baseline).toBe(fixtureBox(table).top);
  });

  it("lifts a tag that would run into its neighbour's and gives both one baseline", () => {
    // A table in front of a shelf, both centred on the same spot.
    const shelf = make("shelf", "shelf", 0.4, 0.2);
    const table = make("table", "table", 0.35, 0.3);
    const places = tagLayout([shelf, table], REGION_WIDTH);
    expect(new Set(lanesOf([shelf, table]))).toEqual(new Set([0, 1]));
    // The shelf is the higher one: no tag may cover it.
    expect(places.get("shelf")?.baseline).toBe(fixtureBox(shelf).top);
    expect(places.get("table")?.baseline).toBe(fixtureBox(shelf).top);
  });

  it("puts a tag over a taller fixture that stands under it, though it has no part in its group", () => {
    // The mannequin's tag is wider than the mannequin and reaches over the shelf's body.
    const mannequin = make("m", "mannequin", 0.1, 0.05);
    const shelf = make("s", "shelf", 0.15, 0.2);
    const places = tagLayout([mannequin, shelf], REGION_WIDTH);
    expect(places.get("m")?.baseline).toBeLessThanOrEqual(
      fixtureBox(shelf).top,
    );
  });

  it("gives the same places whatever the order of the fixtures", () => {
    const a = make("a", "rail", 0.1, 0.3);
    const b = make("b", "table", 0.2, 0.3);
    const c = make("c", "shelf", 0.25, 0.2);
    const forward = tagLayout([a, b, c], REGION_WIDTH);
    const backward = tagLayout([c, b, a], REGION_WIDTH);
    for (const id of ["a", "b", "c"]) {
      expect(backward.get(id)).toEqual(forward.get(id));
    }
  });

  it("gives tags that all run into each other a lane each", () => {
    const fixtures = [
      make("a", "rail", 0.05, 0.28),
      make("b", "table", 0.15, 0.3),
      make("c", "shelf", 0.2, 0.21),
      make("d", "mannequin", 0.25, 0.11),
    ];
    expect(new Set(lanesOf(fixtures)).size).toBe(4);
  });

  it("tells each tag how many lanes its group uses", () => {
    const rail = make("a", "rail", 0, 0.2);
    const table = make("b", "table", 0.7, 0.3);
    const apart = tagLayout([rail, table], REGION_WIDTH);
    expect(apart.get("a")?.lanes).toBe(1);
    expect(apart.get("b")?.lanes).toBe(1);
    const stacked = tagLayout(
      [make("a", "rail", 0.05, 0.28), make("b", "table", 0.15, 0.3)],
      REGION_WIDTH,
    );
    expect(stacked.get("a")?.lanes).toBe(2);
    expect(stacked.get("b")?.lanes).toBe(2);
  });

  it("centres each tag over its fixture when no bounds are given", () => {
    const rail = make("a", "rail", 0.1, 0.2);
    const places = tagLayout([rail], REGION_WIDTH);
    expect(places.get("a")?.centre).toBeCloseTo(0.2, 12);
  });

  it("moves a tag in until it lies within the bounds the stage shows, and leaves the others", () => {
    const left = make("left", "mannequin", 0, 0.1);
    const middle = make("middle", "rail", 0.4, 0.2);
    const bounds = { left: -0.1, right: 1.1 };
    const places = tagLayout([left, middle], REGION_WIDTH, bounds);
    expect(places.get("middle")?.centre).toBeCloseTo(0.5, 12);
    // The mannequin's centre is 0.05, too near the left bound for its tag to fit around it.
    expect(places.get("left")?.centre).toBeGreaterThan(0.05);
    const unbounded = tagLayout([left, middle], REGION_WIDTH);
    expect(unbounded.get("left")?.centre).toBeCloseTo(0.05, 12);
  });

  it("keeps a tag at the right bound too, and centres one that is wider than the view", () => {
    const right = make("right", "mannequin", 0.9, 0.1);
    const near = tagLayout([right], REGION_WIDTH, { left: -0.1, right: 1.1 });
    expect(near.get("right")?.centre).toBeLessThan(0.95);
    const narrow = tagLayout([right], REGION_WIDTH, { left: 0.4, right: 0.6 });
    expect(narrow.get("right")?.centre).toBeCloseTo(0.5, 12);
  });
});
