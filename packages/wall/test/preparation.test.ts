import { describe, expect, it } from "vitest";
import {
  adoptDetected,
  MAX_DETECTED,
  MIN_FIXTURE_WIDTH,
  ProjectSchema,
  confirmRegionEmpty,
  createFixture,
  isConfirmedEmpty,
  resetCleared,
  normalizeBox,
  sanitizeDetected,
  setCleared,
  setDetected,
  setRegion,
  setRegionWidthMeters,
  setRemoveUnlisted,
  startProject,
  type DetectedDraft,
  type Project,
  type Region,
} from "../src/index.ts";
import { deepFreeze, emptyProject, emptyRail } from "./builders.ts";

const REGION: Region = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };
const OTHER_REGION: Region = { x: 0.1, y: 0.1, width: 0.3, height: 0.3 };

const photoProject = (overrides: Partial<Project> = {}): Project =>
  emptyProject({ photoUrl: "idb:photo", ...overrides });

const ids = (): (() => string) => {
  let count = 0;
  return () => `det-${String(++count)}`;
};

const valid = (project: Project): boolean =>
  ProjectSchema.safeParse(project).success;

const draft = (x: number, width: number): DetectedDraft => ({
  type: "rail",
  x,
  width,
});

describe("startProject", () => {
  it("is a fresh project that holds the photo", () => {
    const project = startProject("p-1", "idb:a");
    expect(project).toMatchObject({
      id: "p-1",
      photoUrl: "idb:a",
      region: null,
      detected: [],
      clearedPhotoUrl: null,
      fixtures: [],
    });
    expect(valid(project)).toBe(true);
  });
});

describe("setRegion", () => {
  const detectedRail = createFixture({
    id: "det-1",
    type: "rail",
    origin: "detected",
    x: 0.1,
    width: 0.3,
  });
  const addedTable = createFixture({
    id: "added-1",
    type: "table",
    origin: "added",
    x: 0.5,
    width: 0.2,
  });

  it("sets the frame and drops detection, cleared photo and detected fixtures", () => {
    const project = deepFreeze(
      photoProject({
        region: OTHER_REGION,
        detected: [
          { id: "det-1", type: "rail", x: 0.1, width: 0.3, keep: true },
        ],
        clearedPhotoUrl: "idb:cleared",
        fixtures: [detectedRail, addedTable],
        regionWidthMeters: 3,
      }),
    );
    const next = setRegion(project, REGION);
    expect(next).toMatchObject({
      region: REGION,
      detected: [],
      clearedPhotoUrl: null,
      fixtures: [addedTable],
      regionWidthMeters: 3,
      photoUrl: "idb:photo",
    });
    expect(valid(next)).toBe(true);
  });

  it("returns the identical project for an invalid frame", () => {
    const project = photoProject();
    expect(setRegion(project, { x: 0.8, y: 0, width: 0.5, height: 0.5 })).toBe(
      project,
    );
    expect(setRegion(project, { ...REGION, width: Number.NaN })).toBe(project);
  });

  it("returns the identical project when nothing would change", () => {
    const project = photoProject({ region: REGION, fixtures: [addedTable] });
    expect(setRegion(project, { ...REGION })).toBe(project);
  });

  it("treats a changed shape like a changed frame", () => {
    const shaped: Region = {
      ...REGION,
      shape: [
        [0.2, 0.1],
        [0.7, 0.1],
        [0.7, 0.7],
        [0.45, 0.4],
        [0.2, 0.7],
      ],
    };
    const project = photoProject({
      region: REGION,
      detected: [{ id: "det-1", type: "rail", x: 0.1, width: 0.3, keep: true }],
      clearedPhotoUrl: "idb:cleared",
      fixtures: [detectedRail, addedTable],
    });
    const next = setRegion(project, shaped);
    expect(next).toMatchObject({
      region: shaped,
      detected: [],
      clearedPhotoUrl: null,
      fixtures: [addedTable],
    });
    expect(valid(next)).toBe(true);
    const same = photoProject({ region: shaped, fixtures: [addedTable] });
    expect(setRegion(same, { ...shaped })).toBe(same);
  });
});

describe("sanitizeDetected", () => {
  it("drops entries with values that are not numbers", () => {
    const result = sanitizeDetected([
      draft(Number.NaN, 0.1),
      draft(0.1, Number.POSITIVE_INFINITY),
      draft(0.3, 0.1),
    ]);
    expect(result).toEqual([draft(0.3, 0.1)]);
  });

  it("clamps x and width into the frame", () => {
    const result = sanitizeDetected([
      draft(1.4, 0.2),
      draft(-0.5, 0.2),
      draft(0.7, 0.9),
      draft(0.2, -1),
    ]);
    expect(result.map((entry) => entry.x)).toEqual([
      0,
      0.2,
      0.7,
      1 - MIN_FIXTURE_WIDTH,
    ]);
    expect(result[0]).toEqual(draft(0, 0.2));
    expect(result[1]).toEqual(draft(0.2, MIN_FIXTURE_WIDTH));
    expect(result[2]?.width).toBeCloseTo(0.3);
    expect(result[3]?.width).toBeCloseTo(MIN_FIXTURE_WIDTH);
  });

  it("sorts by x and keeps at most eight", () => {
    const drafts = Array.from({ length: 12 }, (_, index) =>
      draft((11 - index) * 0.07, 0.05),
    );
    const result = sanitizeDetected(drafts);
    expect(result).toHaveLength(MAX_DETECTED);
    expect(result.map((entry) => entry.x)).toEqual(
      [...result.map((entry) => entry.x)].sort((a, b) => a - b),
    );
    expect(result[0]?.x).toBe(0);
  });
});

describe("the box of a detected entry", () => {
  it("keeps a sensible box and cuts one that leaves the frame", () => {
    expect(normalizeBox(0.2, 0.5)).toEqual({ y: 0.2, height: 0.5 });
    const cut = normalizeBox(0.8, 0.5);
    expect(cut?.y).toBe(0.8);
    expect(cut?.height).toBeCloseTo(0.2);
    const above = normalizeBox(-0.1, 0.4);
    expect(above?.y).toBe(0);
    expect(above?.height).toBeCloseTo(0.3);
  });

  it("drops a box that makes no sense", () => {
    expect(normalizeBox(undefined, 0.5)).toBeUndefined();
    expect(normalizeBox(0.2, undefined)).toBeUndefined();
    expect(normalizeBox(Number.NaN, 0.5)).toBeUndefined();
    expect(normalizeBox(0.2, Number.POSITIVE_INFINITY)).toBeUndefined();
    expect(normalizeBox(0.2, 0)).toBeUndefined();
    expect(normalizeBox(0.2, -0.3)).toBeUndefined();
    expect(normalizeBox(1.2, 0.3)).toBeUndefined();
    expect(normalizeBox(-0.5, 0.3)).toBeUndefined();
    expect(normalizeBox(0.5, 0.01)).toBeUndefined();
  });

  it("is carried by sanitizeDetected, which keeps the entry when the box is dropped", () => {
    const result = sanitizeDetected([
      { ...draft(0.1, 0.2), y: 0.3, height: 0.4 },
      { ...draft(0.4, 0.2), y: 0.3 },
      { ...draft(0.7, 0.2), y: Number.NaN, height: 0.4 },
    ]);
    expect(result[0]).toEqual({ ...draft(0.1, 0.2), y: 0.3, height: 0.4 });
    expect(result[1]).toEqual(draft(0.4, 0.2));
    expect(result[2]).toEqual(draft(0.7, 0.2));
  });

  it("is stored, stays valid, and reaches the fixtures as their sketch box", () => {
    const next = setDetected(
      photoProject(),
      [{ ...draft(0.1, 0.3), y: 0.2, height: 0.5 }],
      ids(),
    );
    expect(next.detected[0]).toMatchObject({ y: 0.2, height: 0.5 });
    expect(valid(next)).toBe(true);
    const adopted = adoptDetected(next);
    expect(adopted.fixtures[0]).toMatchObject({ y: 0.2, height: 0.5 });
    expect(valid(adopted)).toBe(true);
  });
});

describe("empty", () => {
  it("is kept by sanitizeDetected only when it is exactly true", () => {
    const result = sanitizeDetected([
      { ...draft(0.1, 0.2), empty: true },
      { ...draft(0.3, 0.2), empty: false },
      draft(0.5, 0.2),
      { ...draft(0.7, 0.2), empty: "true" as unknown as boolean },
    ]);
    expect(result.map((entry) => entry.empty)).toEqual([
      true,
      undefined,
      undefined,
      undefined,
    ]);
    expect(result.every((entry) => !("empty" in entry) || entry.empty)).toBe(
      true,
    );
  });

  it("is stored with the entry and the project stays valid", () => {
    const next = setDetected(
      photoProject(),
      [{ ...draft(0.1, 0.3), empty: true }],
      ids(),
    );
    expect(next.detected[0]).toMatchObject({ empty: true, keep: true });
    expect(valid(next)).toBe(true);
  });
});

describe("setDetected", () => {
  it("stores sanitised drafts with fresh ids and keep true", () => {
    const next = setDetected(
      photoProject(),
      [draft(0.5, 0.2), { type: "shelf", x: 0.1, width: 0.2 }],
      ids(),
    );
    expect(next.detected).toEqual([
      { id: "det-1", type: "shelf", x: 0.1, width: 0.2, keep: true },
      { id: "det-2", type: "rail", x: 0.5, width: 0.2, keep: true },
    ]);
    expect(valid(next)).toBe(true);
  });

  it("stays valid for drafts like x 1.4, width -1 and NaN", () => {
    const next = setDetected(
      photoProject(),
      [draft(1.4, 0.2), draft(0.2, -1), draft(Number.NaN, Number.NaN)],
      ids(),
    );
    expect(next.detected).toHaveLength(2);
    expect(valid(next)).toBe(true);
  });

  it("replaces the old list and removes detected fixtures only", () => {
    const detectedRail = createFixture({
      id: "old",
      type: "rail",
      origin: "detected",
      x: 0.1,
      width: 0.3,
    });
    const added = emptyRail({ id: "mine" });
    const project = deepFreeze(
      photoProject({
        detected: [{ id: "old", type: "rail", x: 0.1, width: 0.3, keep: true }],
        fixtures: [detectedRail, added],
      }),
    );
    const next = setDetected(project, [draft(0.4, 0.2)], ids());
    expect(next.detected.map((entry) => entry.id)).toEqual(["det-1"]);
    expect(next.fixtures).toEqual([added]);
  });

  it("returns the identical project for an empty answer on an empty list", () => {
    const project = photoProject();
    expect(setDetected(project, [], ids())).toBe(project);
    expect(setDetected(project, [draft(Number.NaN, 0.1)], ids())).toBe(project);
  });

  it("empties a stored list when the answer is empty", () => {
    const project = photoProject({
      detected: [{ id: "old", type: "rail", x: 0.1, width: 0.3, keep: true }],
    });
    expect(setDetected(project, [], ids()).detected).toEqual([]);
  });
});

describe("cleared photo", () => {
  const framed = photoProject({ region: REGION });

  it("setCleared stores the key and returns the input for the same key", () => {
    const next = setCleared(framed, "idb:cleared");
    expect(next.clearedPhotoUrl).toBe("idb:cleared");
    expect(valid(next)).toBe(true);
    expect(setCleared(next, "idb:cleared")).toBe(next);
  });

  it("confirmRegionEmpty makes the photo the cleared photo", () => {
    const next = confirmRegionEmpty(framed);
    expect(next.clearedPhotoUrl).toBe("idb:photo");
    expect(isConfirmedEmpty(next)).toBe(true);
    expect(valid(next)).toBe(true);
  });

  it("confirmRegionEmpty needs a photo and a frame and keeps a cleared photo", () => {
    const noRegion = photoProject();
    expect(confirmRegionEmpty(noRegion)).toBe(noRegion);
    const noPhoto = emptyProject({ region: REGION });
    expect(confirmRegionEmpty(noPhoto)).toBe(noPhoto);
    const cleared = setCleared(framed, "idb:cleared");
    expect(confirmRegionEmpty(cleared)).toBe(cleared);
  });

  it("resetCleared removes the cleared photo and is a no-op without one", () => {
    expect(resetCleared(framed)).toBe(framed);
    const next = resetCleared(confirmRegionEmpty(framed));
    expect(next.clearedPhotoUrl).toBeNull();
    expect(isConfirmedEmpty(next)).toBe(false);
  });

  it("isConfirmedEmpty is false for a cleared photo of its own", () => {
    expect(isConfirmedEmpty(setCleared(framed, "idb:cleared"))).toBe(false);
    expect(isConfirmedEmpty(framed)).toBe(false);
  });
});

describe("setRemoveUnlisted", () => {
  const framed = photoProject({ region: REGION });

  it("is off in a new project and switches on and off", () => {
    expect(framed.removeUnlisted).toBe(false);
    const on = setRemoveUnlisted(framed, true);
    expect(on.removeUnlisted).toBe(true);
    expect(setRemoveUnlisted(on, false).removeUnlisted).toBe(false);
    expect(framed.removeUnlisted).toBe(false);
  });

  it("returns the project itself when nothing changes", () => {
    expect(setRemoveUnlisted(framed, false)).toBe(framed);
  });

  it("is locked once the area is cleared, until the reset", () => {
    const cleared = setCleared(framed, "idb:cleared");
    expect(setRemoveUnlisted(cleared, true)).toBe(cleared);
    expect(setRemoveUnlisted(resetCleared(cleared), true).removeUnlisted).toBe(
      true,
    );
  });

  it("stays when the frame or the cleared photo changes", () => {
    const on = setRemoveUnlisted(framed, true);
    expect(setRegion(on, OTHER_REGION).removeUnlisted).toBe(true);
    expect(resetCleared(setCleared(on, "idb:c")).removeUnlisted).toBe(true);
  });
});

describe("setRegionWidthMeters", () => {
  it("stores a positive finite number", () => {
    const next = setRegionWidthMeters(photoProject(), 3.5);
    expect(next.regionWidthMeters).toBe(3.5);
    expect(valid(next)).toBe(true);
    expect(setRegionWidthMeters(next, 3.5)).toBe(next);
  });

  it.each([0, -2, Number.NaN, Number.POSITIVE_INFINITY, undefined])(
    "removes the key for %s",
    (value) => {
      const withWidth = photoProject({ regionWidthMeters: 4 });
      const next = setRegionWidthMeters(withWidth, value);
      expect("regionWidthMeters" in next).toBe(false);
      expect(valid(next)).toBe(true);
    },
  );

  it("returns the identical project when there is no key to remove", () => {
    const project = photoProject();
    expect(setRegionWidthMeters(project, undefined)).toBe(project);
    expect(setRegionWidthMeters(project, -1)).toBe(project);
  });
});
