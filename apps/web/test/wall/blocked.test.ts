import {
  createFixture,
  createProject,
  maxReachableStep,
  placeProduct,
  type Project,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { blockedReason } from "../../src/wall/blocked.ts";

const REGION = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };

const base = (): Project => createProject("p");
const withPhoto = (): Project => ({ ...base(), photoUrl: "idb:photo" });
const withRegion = (): Project => ({ ...withPhoto(), region: REGION });
const cleared = (): Project => ({
  ...withRegion(),
  clearedPhotoUrl: "idb:cleared",
  fixtures: [
    createFixture({
      id: "r",
      type: "rail",
      origin: "added",
      x: 0.1,
      width: 0.3,
    }),
  ],
});
const placed = (): Project => {
  const project = cleared();
  return {
    ...project,
    fixtures: project.fixtures.map((f) =>
      placeProduct(f, 0, "boss-suede-jacket"),
    ),
  };
};

describe("blockedReason", () => {
  it("names what step 1 still lacks, in the order it is done", () => {
    expect(blockedReason(base(), 1)).toBe("Erst ein Foto wählen.");
    expect(blockedReason(withPhoto(), 1)).toBe(
      "Erst den Bereich im Foto markieren.",
    );
    expect(blockedReason(withRegion(), 1)).toBe(
      "Erst den Bereich leeren oder «Bereich ist schon leer» wählen.",
    );
    expect(blockedReason(cleared(), 1)).toBeNull();
  });

  it("asks for a fixture or a placement in step 2, and has nothing for step 3", () => {
    const empty: Project = { ...cleared(), fixtures: [] };
    expect(blockedReason(empty, 2)).toBe(
      "Erst ein Möbel hinzufügen oder ein Teil auf einen Platz legen.",
    );
    expect(blockedReason(placed(), 2)).toBeNull();
    expect(blockedReason(placed(), 3)).toBeNull();
  });

  it("lets step 2 go on with an added fixture alone, but not with a detected one", () => {
    expect(blockedReason(cleared(), 2)).toBeNull();
    const detected: Project = {
      ...cleared(),
      fixtures: cleared().fixtures.map((f) => ({
        ...f,
        origin: "detected" as const,
      })),
    };
    expect(blockedReason(detected, 2)).toBe(
      "Erst ein Möbel hinzufügen oder ein Teil auf einen Platz legen.",
    );
  });

  it("is null exactly when the next step is open", () => {
    for (const project of [
      base(),
      withPhoto(),
      withRegion(),
      cleared(),
      placed(),
    ]) {
      for (const step of [1, 2] as const) {
        expect(blockedReason(project, step) === null).toBe(
          step < maxReachableStep(project),
        );
      }
    }
  });
});
