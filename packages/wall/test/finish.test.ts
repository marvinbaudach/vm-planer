import { describe, expect, it } from "vitest";
import {
  FINISH_SWATCH,
  FinishSchema,
  FixtureSchema,
  ProjectSchema,
  canFinish,
  createFixture,
  setColumns,
  setFinish,
  type Fixture,
  type FixtureType,
} from "../src/index.ts";
import { deepFreeze, emptyProject, emptyRail } from "./builders.ts";

const TYPES: readonly FixtureType[] = [
  "rail",
  "mannequin",
  "table",
  "shelf",
  "cabinet",
];
const FINISHABLE: readonly FixtureType[] = ["rail", "table", "shelf"];

const added = (type: FixtureType): Fixture =>
  createFixture({ id: type, type, origin: "added", x: 0.1, width: 0.2 });
const detected = (type: FixtureType): Fixture =>
  createFixture({ id: type, type, origin: "detected", x: 0.1, width: 0.2 });

describe("FINISH_SWATCH", () => {
  it("has one #rrggbb colour per finish", () => {
    expect(Object.keys(FINISH_SWATCH).sort()).toEqual(
      [...FinishSchema.options].sort(),
    );
    for (const swatch of Object.values(FINISH_SWATCH)) {
      expect(swatch).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe("canFinish", () => {
  it.each(TYPES)("answers for an added and a detected %s", (type) => {
    expect(canFinish(added(type))).toBe(FINISHABLE.includes(type));
    expect(canFinish(detected(type))).toBe(false);
  });
});

describe("FixtureSchema finish", () => {
  it("parses a fixture without a finish, as in a project of today", () => {
    expect(FixtureSchema.safeParse(emptyRail()).success).toBe(true);
    const project = emptyProject({ fixtures: [emptyRail()] });
    expect(
      ProjectSchema.safeParse(JSON.parse(JSON.stringify(project))).success,
    ).toBe(true);
  });

  it.each(FINISHABLE)("accepts a finish on an added %s", (type) => {
    expect(
      FixtureSchema.safeParse({ ...added(type), finish: "brass" }).success,
    ).toBe(true);
  });

  it.each(TYPES)("refuses a finish on a detected %s", (type) => {
    expect(
      FixtureSchema.safeParse({ ...detected(type), finish: "brass" }).success,
    ).toBe(false);
  });

  it.each(["mannequin", "cabinet"] as const)(
    "refuses a finish on an added %s",
    (type) => {
      expect(
        FixtureSchema.safeParse({ ...added(type), finish: "oak" }).success,
      ).toBe(false);
    },
  );

  it("refuses a finish the vocabulary does not know", () => {
    expect(
      FixtureSchema.safeParse({ ...emptyRail(), finish: "gold" }).success,
    ).toBe(false);
  });
});

describe("setFinish", () => {
  it("sets a finish and takes it away", () => {
    const rail = deepFreeze(emptyRail());
    const finished = setFinish(rail, "oak");
    expect(finished.finish).toBe("oak");
    expect(FixtureSchema.safeParse(finished).success).toBe(true);
    expect(rail.finish).toBeUndefined();
    const bare = setFinish(finished, null);
    expect("finish" in bare).toBe(false);
    expect(bare).toEqual(rail);
  });

  it("changes one finish to another", () => {
    expect(setFinish(setFinish(emptyRail(), "oak"), "chrome").finish).toBe(
      "chrome",
    );
  });

  it("returns the input when it already has this finish", () => {
    const finished = setFinish(emptyRail(), "brass");
    expect(setFinish(finished, "brass")).toBe(finished);
  });

  it("returns the input when there is nothing to take away", () => {
    const rail = emptyRail();
    expect(setFinish(rail, null)).toBe(rail);
  });

  it.each(["mannequin", "cabinet"] as const)(
    "returns an added %s as it is",
    (type) => {
      const fixture = added(type);
      expect(setFinish(fixture, "white")).toBe(fixture);
    },
  );

  it("returns a fixture from the photo as it is", () => {
    const fixture = detected("rail");
    expect(setFinish(fixture, "white")).toBe(fixture);
  });

  it("is kept by a resize", () => {
    const finished = setFinish(emptyRail(), "brass");
    expect(setColumns(finished, 2, "left").finish).toBe("brass");
  });
});
