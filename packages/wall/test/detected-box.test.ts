import { describe, expect, it } from "vitest";
import {
  ProjectSchema,
  adoptDetected,
  createFixture,
  draftFixture,
  newDraft,
  type DetectedFixture,
  type Fixture,
} from "../src/index.ts";
import { emptyProject } from "./builders.ts";

const entry = (over: Partial<DetectedFixture> = {}): DetectedFixture => ({
  id: "det-1",
  type: "rail",
  x: 0.1,
  width: 0.3,
  keep: true,
  ...over,
});

const detected = (over: Partial<Fixture> = {}): Fixture => ({
  id: "det-1",
  type: "rail",
  origin: "detected",
  x: 0.1,
  width: 0.3,
  depth: "wall",
  columns: 4,
  rows: 1,
  slots: [null, null, null, null],
  ...over,
});

describe("adoptDetected with a reported box", () => {
  it("creates the fixture with the sketch box of an entry that has y and height", () => {
    const project = adoptDetected(
      emptyProject({ detected: [entry({ y: 0.2, height: 0.5 })] }),
    );
    expect(project.fixtures[0]).toMatchObject({ y: 0.2, height: 0.5 });
  });

  it("adds the goods zone above a detected table", () => {
    const project = adoptDetected(
      emptyProject({
        detected: [entry({ type: "table", y: 0.7, height: 0.2 })],
      }),
    );
    const fixture = project.fixtures[0];
    expect(fixture?.height).toBeCloseTo(0.2 / 0.53);
    expect((fixture?.y ?? 0) + (fixture?.height ?? 0)).toBeCloseTo(0.9);
  });

  it("boxes a detected shelf so its boards lie at the thirds of the box, on the detected boards", () => {
    const project = adoptDetected(
      emptyProject({
        detected: [entry({ type: "shelf", y: 0.33, height: 0.37 })],
      }),
    );
    const { y = NaN, height = NaN } = project.fixtures[0] ?? {};
    expect(y + height / 3).toBeCloseTo(0.33);
    expect(y + (2 * height) / 3).toBeCloseTo(0.515);
    expect(y + height).toBeCloseTo(0.7);
  });

  it("cuts a detected shelf's box at the region's top and keeps its bottom edge", () => {
    const project = adoptDetected(
      emptyProject({
        detected: [entry({ type: "shelf", y: 0.1, height: 0.4 })],
      }),
    );
    expect(project.fixtures[0]?.y).toBe(0);
    expect(project.fixtures[0]?.height).toBeCloseTo(0.5);
  });

  it("converts a detected shelf's box once: a box it already has stays", () => {
    const once = adoptDetected(
      emptyProject({
        detected: [entry({ type: "shelf", y: 0.33, height: 0.37 })],
      }),
    );
    expect(adoptDetected(once)).toBe(once);
  });

  it("leaves a shelf the user added as it was made", () => {
    const added = createFixture({
      id: "s",
      type: "shelf",
      origin: "added",
      x: 0.4,
      width: 0.21,
      y: 0.33,
      height: 0.37,
    });
    const project = emptyProject({ fixtures: [added] });
    expect(adoptDetected(project)).toBe(project);
    expect(added).toMatchObject({ y: 0.33, height: 0.37 });
  });

  it("creates a fixture without a box for an entry that has only one of the two", () => {
    const project = adoptDetected(
      emptyProject({
        detected: [entry({ y: 0.2 }), entry({ id: "det-2", height: 0.4 })],
      }),
    );
    for (const fixture of project.fixtures) {
      expect(fixture).not.toHaveProperty("y");
      expect(fixture).not.toHaveProperty("height");
    }
  });

  it("gives a detected fixture that has no box the entry's, and keeps a box it has", () => {
    const bare = adoptDetected(
      emptyProject({
        detected: [entry({ y: 0.2, height: 0.5 })],
        fixtures: [detected()],
      }),
    );
    expect(bare.fixtures[0]).toMatchObject({ y: 0.2, height: 0.5 });
    const own = emptyProject({
      detected: [entry({ y: 0.2, height: 0.5 })],
      fixtures: [detected({ y: 0.4, height: 0.3 })],
    });
    expect(adoptDetected(own)).toBe(own);
  });

  it("keeps the placements of the fixture it boxes", () => {
    const slots = [
      { productId: "maxmara-icon-coat", display: "hanging_front", quantity: 1 },
      null,
      null,
      null,
    ] as const;
    const project = adoptDetected(
      emptyProject({
        detected: [entry({ y: 0.2, height: 0.5 })],
        fixtures: [detected({ slots: [...slots] })],
      }),
    );
    expect(project.fixtures[0]?.slots).toEqual(slots);
  });

  it("is idempotent: the second call answers the project it was given", () => {
    const once = adoptDetected(
      emptyProject({ detected: [entry({ y: 0.2, height: 0.5 })] }),
    );
    expect(adoptDetected(once)).toBe(once);
  });

  it("leaves an entry without a box as it was, and a stored project without boxes parses", () => {
    const project = adoptDetected(emptyProject({ detected: [entry()] }));
    expect(project.fixtures[0]).not.toHaveProperty("y");
    expect(ProjectSchema.safeParse(project).success).toBe(true);
  });
});

describe("draftFixture on the photo's scale", () => {
  const photo = emptyProject({
    fixtures: [detected({ x: 0, width: 0.2, y: 0.3, height: 0.47 * 1.4 })],
  });

  it("gives a new fixture the type's height times the scale, standing on the floor", () => {
    const fixture = draftFixture(photo.fixtures, "m", newDraft("mannequin"));
    expect(fixture.height).toBeCloseTo(0.47 * 1.4);
    expect((fixture.y ?? 0) + (fixture.height ?? 0)).toBeCloseTo(
      0.3 + 0.47 * 1.4,
    );
  });

  it("scales a table by its own type's height", () => {
    const fixture = draftFixture(photo.fixtures, "t", newDraft("table"));
    expect(fixture.height).toBeCloseTo(0.29 * 1.4);
  });

  it("keeps the photo's floor when the draft has a height of its own", () => {
    const fixture = draftFixture(photo.fixtures, "r", {
      ...newDraft("rail"),
      height: 0.2,
    });
    expect(fixture.height).toBeCloseTo(0.2);
    expect((fixture.y ?? 0) + (fixture.height ?? 0)).toBeCloseTo(
      0.3 + 0.47 * 1.4,
    );
  });

  it("gives no box when no detected fixture has one", () => {
    expect(draftFixture([], "m", newDraft("mannequin"))).not.toHaveProperty(
      "y",
    );
    const bare = draftFixture([detected()], "m", newDraft("rail"));
    expect(bare).not.toHaveProperty("height");
  });

  it("keeps the new fixture inside the region", () => {
    const fixtures = [detected({ y: 0, height: 1 })];
    const fixture = draftFixture(fixtures, "r", newDraft("rail"));
    expect((fixture.y ?? 0) + (fixture.height ?? 0)).toBeLessThanOrEqual(
      1 + 1e-9,
    );
    expect(
      ProjectSchema.safeParse({ ...photo, fixtures: [...fixtures, fixture] })
        .success,
    ).toBe(true);
  });
});
