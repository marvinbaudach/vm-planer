import { describe, expect, it } from "vitest";
import {
  ADDABLE_FIXTURE_TYPES,
  DEFAULT_FIXTURE_WIDTH,
  DEFAULT_LIGHT,
  FixtureSchema,
  ProjectSchema,
  adoptDetected,
  canDelete,
  changeDraft,
  clearSlot,
  createFixture,
  freeFixtureX,
  createProject,
  draftFixture,
  hasPlacement,
  moveFixture,
  newDraft,
  placeFixture,
  placeProduct,
  removeFixture,
  setDetectedKeep,
  setLight,
  updateFixture,
  type DetectedFixture,
  type Fixture,
  type Project,
} from "../src/index.ts";
import { deepFreeze, emptyProject } from "./builders.ts";

describe("createProject", () => {
  it("is empty, has the default light and is schema-valid", () => {
    const project = createProject("p-1");
    expect(project).toMatchObject({
      id: "p-1",
      photoUrl: null,
      region: null,
      detected: [],
      clearedPhotoUrl: null,
      fixtures: [],
      versions: [],
      light: { kelvin: 3500, intensity: 80 },
    });
    expect(project.light).toEqual(DEFAULT_LIGHT);
    expect(ProjectSchema.safeParse(project).success).toBe(true);
  });
});

const added = createFixture({
  id: "added-1",
  type: "table",
  origin: "added",
  x: 0.5,
  width: 0.2,
});
const detectedRail = createFixture({
  id: "det-rail",
  type: "rail",
  origin: "detected",
  x: 0.1,
  width: 0.3,
});

describe("removeFixture", () => {
  it("tells which fixtures can be deleted", () => {
    expect(canDelete(added)).toBe(true);
    expect(canDelete(detectedRail)).toBe(false);
  });

  it("removes an added fixture", () => {
    const project = deepFreeze(
      emptyProject({ fixtures: [detectedRail, added] }),
    );
    expect(removeFixture(project, "added-1").fixtures).toEqual([detectedRail]);
  });

  it("keeps a detected fixture and ignores an unknown id", () => {
    const project = deepFreeze(
      emptyProject({ fixtures: [detectedRail, added] }),
    );
    expect(removeFixture(project, "det-rail")).toBe(project);
    expect(removeFixture(project, "nope")).toBe(project);
  });
});

const entry = (
  id: string,
  keep: boolean,
  type: DetectedFixture["type"] = "rail",
): DetectedFixture => ({
  id,
  type,
  x: 0.1,
  width: 0.3,
  keep,
});

describe("setDetectedKeep", () => {
  const withPlacement = (): Project => {
    const filled = placeProduct(detectedRail, 0, "maxmara-icon-coat");
    return deepFreeze(
      emptyProject({
        detected: [entry("det-rail", true)],
        fixtures: [filled, added],
      }),
    );
  };

  it("unchecking removes the fixture with its placements and keeps the others", () => {
    const next = setDetectedKeep(withPlacement(), "det-rail", false);
    expect(next.detected[0]?.keep).toBe(false);
    expect(next.fixtures.map((fixture) => fixture.id)).toEqual(["added-1"]);
  });

  it("checking again only sets the flag; adoptDetected brings the fixture back empty", () => {
    const unchecked = setDetectedKeep(withPlacement(), "det-rail", false);
    const checked = setDetectedKeep(unchecked, "det-rail", true);
    expect(checked.detected[0]?.keep).toBe(true);
    expect(checked.fixtures.map((fixture) => fixture.id)).toEqual(["added-1"]);
    const adopted = adoptDetected(checked);
    const back = adopted.fixtures.find((fixture) => fixture.id === "det-rail");
    expect(back?.origin).toBe("detected");
    expect(back?.slots.every((slot) => slot === null)).toBe(true);
    expect(ProjectSchema.safeParse(adopted).success).toBe(true);
  });

  it("is a no-op for an unknown id or an unchanged flag", () => {
    const project = withPlacement();
    expect(setDetectedKeep(project, "nope", false)).toBe(project);
    expect(setDetectedKeep(project, "det-rail", true)).toBe(project);
  });

  it("removes a stray fixture even when the flag is already off", () => {
    const stray = deepFreeze(
      emptyProject({
        detected: [entry("det-rail", false)],
        fixtures: [detectedRail],
      }),
    );
    expect(setDetectedKeep(stray, "det-rail", false).fixtures).toEqual([]);
  });
});

describe("adoptDetected", () => {
  it("adds a fresh fixture per kept entry, in detected order", () => {
    const project = deepFreeze(
      emptyProject({
        detected: [
          entry("b", true, "table"),
          entry("skip", false),
          entry("a", true),
        ],
      }),
    );
    const adopted = adoptDetected(project);
    expect(
      adopted.fixtures.map((fixture) => [
        fixture.id,
        fixture.type,
        fixture.origin,
      ]),
    ).toEqual([
      ["b", "table", "detected"],
      ["a", "rail", "detected"],
    ]);
    expect(adopted.fixtures[1]).toMatchObject({ x: 0.1, width: 0.3 });
  });

  it("removes detected-origin fixtures without a kept entry and leaves the rest", () => {
    const filled = placeProduct(detectedRail, 0, "maxmara-icon-coat");
    const orphan = createFixture({
      id: "orphan",
      type: "shelf",
      origin: "detected",
      x: 0.5,
      width: 0.2,
    });
    const project = deepFreeze(
      emptyProject({
        detected: [entry("det-rail", true)],
        fixtures: [orphan, filled, added],
      }),
    );
    const adopted = adoptDetected(project);
    expect(adopted.fixtures).toEqual([filled, added]);
  });

  it("applying it twice equals applying it once, and the second call is a no-op", () => {
    const project = deepFreeze(
      emptyProject({
        detected: [entry("a", true), entry("b", false)],
        fixtures: [added],
      }),
    );
    const once = adoptDetected(project);
    expect(adoptDetected(once)).toBe(once);
    expect(adoptDetected(once)).toEqual(once);
  });
});

describe("updateFixture", () => {
  const project = (): Project =>
    deepFreeze(emptyProject({ fixtures: [detectedRail, added] }));

  it("applies the rule to the one fixture and keeps the others", () => {
    const next = updateFixture(project(), "det-rail", (fixture) =>
      moveFixture(fixture, 0.5),
    );
    expect(next.fixtures.map((fixture) => fixture.x)).toEqual([0.5, 0.5]);
    expect(next.fixtures[1]).toBe(added);
    expect(ProjectSchema.safeParse(next).success).toBe(true);
  });

  it("returns the project itself for an unknown id or an unchanged fixture", () => {
    const original = project();
    expect(updateFixture(original, "nope", (f) => moveFixture(f, 0.5))).toBe(
      original,
    );
    expect(
      updateFixture(original, "det-rail", (f) => moveFixture(f, f.x)),
    ).toBe(original);
  });
});

describe("draftFixture", () => {
  it.each(ADDABLE_FIXTURE_TYPES)(
    "makes an empty, valid %s at x 0.4 with its default width on an empty wall",
    (type) => {
      const fixture = draftFixture([], "new-1", newDraft(type));
      expect(FixtureSchema.safeParse(fixture).success).toBe(true);
      expect(fixture).toMatchObject({
        id: "new-1",
        type,
        origin: "added",
        depth: "wall",
        x: 0.4,
        width: DEFAULT_FIXTURE_WIDTH[type],
      });
      expect(fixture.slots.every((slot) => slot === null)).toBe(true);
    },
  );

  it("offers rail, mannequin, table and shelf with the plan's widths", () => {
    expect(ADDABLE_FIXTURE_TYPES).toEqual([
      "rail",
      "mannequin",
      "table",
      "shelf",
    ]);
    expect(DEFAULT_FIXTURE_WIDTH).toEqual({
      rail: 0.28,
      table: 0.3,
      shelf: 0.21,
      mannequin: 0.11,
    });
  });

  it("does not change the fixtures it is given", () => {
    const fixtures = deepFreeze([added]);
    expect(() =>
      draftFixture(fixtures, "new-1", newDraft("rail")),
    ).not.toThrow();
  });

  it("puts a second fixture next to the first, not on top of it", () => {
    const first = draftFixture([], "new-1", newDraft("rail"));
    const second = draftFixture(
      deepFreeze([first]),
      "new-2",
      newDraft("table"),
    );
    expect(first.x).toBe(0.4);
    expect(second.x + second.width).toBeLessThanOrEqual(first.x);
  });

  it("puts the fixture at 0.4 over the others when there is no free place", () => {
    const full = deepFreeze(
      ["l", "r"].map((id, index) =>
        createFixture({
          id,
          type: "table",
          origin: "added",
          x: index * 0.5,
          width: 0.5,
        }),
      ),
    );
    expect(draftFixture(full, "new-1", newDraft("rail")).x).toBe(0.4);
  });

  it("takes the draft's depth, its column count with the width that follows, and its height", () => {
    const fixture = draftFixture(
      [],
      "new-1",
      changeDraft(newDraft("rail", "front"), { columns: 6, height: 0.3 }),
    );
    expect(fixture).toMatchObject({ depth: "front", columns: 6, height: 0.3 });
    expect(fixture.width).toBeCloseTo((0.28 / 4) * 6);
    expect(fixture.slots).toHaveLength(6);
    expect(fixture.y).toBeCloseTo(0.7);
  });

  it("looks for the free place for the width the columns give, not the default one", () => {
    // Gaps of 0.35 on both sides: the default rail (0.28) would fit, the wide one (0.42) does not.
    const middle = createFixture({
      id: "m",
      type: "table",
      origin: "added",
      x: 0.35,
      width: 0.3,
    });
    expect(draftFixture([middle], "a", newDraft("rail")).x).toBe(0);
    expect(
      draftFixture([middle], "b", { ...newDraft("rail"), columns: 6 }).x,
    ).toBe(0.4);
  });
});

describe("newDraft and changeDraft", () => {
  it("starts on the type's default column count, on the wall, without a height", () => {
    expect(newDraft("rail")).toEqual({
      type: "rail",
      columns: 4,
      depth: "wall",
    });
    expect(newDraft("mannequin", "front")).toEqual({
      type: "mannequin",
      columns: 1,
      depth: "front",
    });
  });

  it("changes the columns, the depth and the height, and nothing else", () => {
    const draft = newDraft("table");
    expect(
      changeDraft(draft, { columns: 4, depth: "front", height: 0.2 }),
    ).toEqual({ type: "table", columns: 4, depth: "front", height: 0.2 });
    expect(draft).toEqual({ type: "table", columns: 3, depth: "wall" });
  });

  it("drops a count the type does not allow and a height that is not a number", () => {
    const draft = deepFreeze(newDraft("table"));
    expect(changeDraft(draft, { columns: 5 })).toEqual(draft);
    expect(changeDraft(draft, { columns: 1 })).toEqual(draft);
    expect(changeDraft(draft, { height: Number.NaN })).toEqual(draft);
    expect(changeDraft(draft, { height: Number.POSITIVE_INFINITY })).toEqual(
      draft,
    );
    expect(changeDraft(draft, {})).toEqual(draft);
  });

  it("gives a mannequin no other count than its one", () => {
    const draft = newDraft("mannequin");
    expect(changeDraft(draft, { columns: 2 })).toEqual(draft);
  });

  it("sets, changes and takes away a finish on a type that can carry one", () => {
    const draft = deepFreeze(newDraft("rail"));
    const brass = changeDraft(draft, { finish: "brass" });
    expect(brass).toEqual({ ...draft, finish: "brass" });
    expect(changeDraft(brass, { finish: "oak" }).finish).toBe("oak");
    expect(changeDraft(brass, { columns: 6 }).finish).toBe("brass");
    expect(changeDraft(brass, { finish: null })).toEqual(draft);
    expect("finish" in changeDraft(brass, { finish: null })).toBe(false);
    expect(draft).toEqual({ type: "rail", columns: 4, depth: "wall" });
  });

  it("drops a finish on a type that cannot carry one", () => {
    const mannequin = newDraft("mannequin");
    expect(changeDraft(mannequin, { finish: "brass" })).toEqual(mannequin);
  });

  it("keeps the finish through a switch of the type where the new type can carry it", () => {
    expect(newDraft("table", "wall", "oak").finish).toBe("oak");
    expect(newDraft("shelf", "front", "chrome")).toMatchObject({
      depth: "front",
      finish: "chrome",
    });
    expect(newDraft("mannequin", "wall", "oak")).toEqual(newDraft("mannequin"));
  });
});

describe("draftFixture and the finish", () => {
  it("puts the draft's finish on the added fixture", () => {
    const fixture = draftFixture(
      [],
      "n",
      changeDraft(newDraft("table"), { finish: "oak" }),
    );
    expect(fixture.finish).toBe("oak");
    expect(
      ProjectSchema.safeParse(emptyProject({ fixtures: [fixture] })).success,
    ).toBe(true);
  });

  it("leaves a draft without a finish as it was", () => {
    expect("finish" in draftFixture([], "n", newDraft("table"))).toBe(false);
  });
});

describe("placeFixture", () => {
  it("appends the fixture after the existing ones", () => {
    const fixture = draftFixture([added], "new-1", newDraft("rail"));
    const next = placeFixture(
      deepFreeze(emptyProject({ fixtures: [added] })),
      fixture,
    );
    expect(next.fixtures.map(({ id }) => id)).toEqual(["added-1", "new-1"]);
    expect(ProjectSchema.safeParse(next).success).toBe(true);
  });

  it("returns the project itself for an id that is already used", () => {
    const project = deepFreeze(emptyProject({ fixtures: [added] }));
    const again = draftFixture([], "added-1", newDraft("rail"));
    expect(placeFixture(project, again)).toBe(project);
  });
});

describe("freeFixtureX", () => {
  const at = (id: string, x: number, width: number): Fixture =>
    createFixture({ id, type: "table", origin: "added", x, width });

  it("keeps 0.4 on an empty wall and where that place is free", () => {
    expect(freeFixtureX([], 0.3)).toBe(0.4);
    expect(freeFixtureX([at("a", 0, 0.3), at("b", 0.8, 0.2)], 0.3)).toBe(0.4);
  });

  it("takes the first gap from the left that is wide enough", () => {
    // 0.4 is taken; the gaps 0 to 0.1 and 0.3 to 0.35 are too narrow for 0.15, 0.5 to 0.7 is not.
    const fixtures = [
      at("a", 0.1, 0.2),
      at("b", 0.35, 0.15),
      at("c", 0.7, 0.3),
    ];
    expect(freeFixtureX(fixtures, 0.15)).toBeCloseTo(0.5);
  });

  it("starts at the left edge when the gap there fits", () => {
    expect(freeFixtureX([at("a", 0.3, 0.4)], 0.3)).toBe(0);
  });

  it("uses the gap after the last fixture, and a gap exactly as wide as the fixture", () => {
    expect(freeFixtureX([at("a", 0, 0.5), at("b", 0.5, 0.3)], 0.2)).toBeCloseTo(
      0.8,
    );
    expect(freeFixtureX([at("a", 0, 0.3), at("b", 0.6, 0.4)], 0.3)).toBeCloseTo(
      0.3,
    );
  });

  it("is independent of the order of the fixtures", () => {
    const a = at("a", 0, 0.45);
    const b = at("b", 0.5, 0.5);
    expect(freeFixtureX([b, a], 0.05)).toBeCloseTo(0.45);
  });

  it("answers null when no gap is wide enough", () => {
    expect(freeFixtureX([at("a", 0, 0.5), at("b", 0.5, 0.5)], 0.1)).toBeNull();
  });
});

describe("setLight", () => {
  const project = (): Project => deepFreeze(emptyProject());

  it("sets both values", () => {
    expect(setLight(project(), { kelvin: 5000, intensity: 40 }).light).toEqual({
      kelvin: 5000,
      intensity: 40,
    });
  });

  it("changes one value and keeps the other", () => {
    expect(setLight(project(), { kelvin: 4000 }).light).toEqual({
      kelvin: 4000,
      intensity: 80,
    });
  });

  it("clamps at both ends of both ranges", () => {
    expect(setLight(project(), { kelvin: 100, intensity: 0 }).light).toEqual({
      kelvin: 2700,
      intensity: 20,
    });
    expect(setLight(project(), { kelvin: 9000, intensity: 500 }).light).toEqual(
      { kelvin: 6500, intensity: 100 },
    );
  });

  it("ignores values that are not numbers", () => {
    const original = project();
    expect(setLight(original, { kelvin: Number.NaN })).toBe(original);
    expect(setLight(original, { intensity: Number.POSITIVE_INFINITY })).toBe(
      original,
    );
    expect(
      setLight(original, { kelvin: Number.NaN, intensity: 50 }).light,
    ).toEqual({ kelvin: 3500, intensity: 50 });
  });

  it("returns the project itself when nothing changes", () => {
    const original = project();
    expect(setLight(original, {})).toBe(original);
    expect(setLight(original, { kelvin: 3500, intensity: 80 })).toBe(original);
    expect(setLight(original, { kelvin: 1 }).light.kelvin).toBe(2700);
  });
});

describe("hasPlacement", () => {
  it("is false without fixtures and with only empty slots", () => {
    expect(hasPlacement(emptyProject())).toBe(false);
    expect(
      hasPlacement(emptyProject({ fixtures: [detectedRail, added] })),
    ).toBe(false);
  });

  it("is true once a slot is occupied and false after it is cleared", () => {
    const filled = placeProduct(detectedRail, 1, "maxmara-icon-coat");
    expect(hasPlacement(emptyProject({ fixtures: [added, filled] }))).toBe(
      true,
    );
    const cleared = clearSlot(filled, 1);
    expect(hasPlacement(emptyProject({ fixtures: [added, cleared] }))).toBe(
      false,
    );
  });
});

describe("a stored detected entry's empty flag", () => {
  it("loads with a valid flag and drops an invalid one, the entry stays", () => {
    const stored = {
      ...emptyProject(),
      detected: [
        { id: "a", type: "rail", x: 0.1, width: 0.3, keep: true },
        { id: "b", type: "rail", x: 0.4, width: 0.2, keep: true, empty: true },
        { id: "c", type: "rail", x: 0.7, width: 0.2, keep: true, empty: "yes" },
      ],
    };
    const parsed = ProjectSchema.safeParse(stored);
    expect(parsed.success).toBe(true);
    const entries = parsed.success ? parsed.data.detected : [];
    expect(entries.map((entry) => entry.empty)).toEqual([
      undefined,
      true,
      undefined,
    ]);
  });
});
