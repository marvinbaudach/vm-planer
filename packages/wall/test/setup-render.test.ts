import { describe, expect, it } from "vitest";
import {
  ProjectSchema,
  adoptDetected,
  adoptSetupRender,
  createFixture,
  isSetupVersion,
  placeProduct,
  renderKind,
  type DetectedFixture,
  type Fixture,
  type RenderVersion,
} from "../src/index.ts";
import { emptyProject } from "./builders.ts";

const REGION = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 };

const added = (
  over: Partial<Parameters<typeof createFixture>[0]> = {},
): Fixture =>
  createFixture({
    id: "rail",
    type: "rail",
    origin: "added",
    x: 0.12,
    width: 0.28,
    depth: "front",
    ...over,
  });

const mannequin = (
  over: Partial<Parameters<typeof createFixture>[0]> = {},
): Fixture =>
  createFixture({
    id: "mannequin",
    type: "mannequin",
    origin: "added",
    x: 0.56,
    width: 0.11,
    ...over,
  });

const versionOf = (fixtures: readonly Fixture[]): RenderVersion => ({
  id: "v1",
  createdAt: "2026-11-29T10:00:00.000Z",
  imageUrl: "idb:render",
  videoUrl: "idb:clip",
  snapshot: { fixtures: [...fixtures], light: { kelvin: 3500, intensity: 80 } },
});

const prepared = (over: Parameters<typeof emptyProject>[0] = {}) =>
  emptyProject({
    photoUrl: "idb:photo",
    region: REGION,
    clearedPhotoUrl: "idb:cleared",
    ...over,
  });

describe("renderKind", () => {
  it("is null without a fixture", () => {
    expect(renderKind(prepared())).toBeNull();
  });

  it("is null with only detected fixtures", () => {
    const detected = createFixture({
      id: "d",
      type: "rail",
      origin: "detected",
      x: 0.1,
      width: 0.3,
    });
    expect(renderKind(prepared({ fixtures: [detected] }))).toBeNull();
  });

  it("is setup with an added fixture and no placement", () => {
    expect(renderKind(prepared({ fixtures: [added()] }))).toBe("setup");
  });

  it("is stocked with a placement, added fixture or not", () => {
    const stocked = placeProduct(added(), 0, "maxmara-icon-coat");
    expect(renderKind(prepared({ fixtures: [stocked] }))).toBe("stocked");
    const detected = placeProduct(
      createFixture({
        id: "d",
        type: "rail",
        origin: "detected",
        x: 0,
        width: 0.3,
      }),
      0,
      "maxmara-icon-coat",
    );
    expect(renderKind(prepared({ fixtures: [detected] }))).toBe("stocked");
  });
});

describe("isSetupVersion", () => {
  it("is true when no fixture of the snapshot has a placement", () => {
    expect(isSetupVersion(versionOf([added(), mannequin()]))).toBe(true);
    expect(isSetupVersion(versionOf([]))).toBe(true);
  });

  it("is false when one has", () => {
    expect(
      isSetupVersion(
        versionOf([added(), placeProduct(mannequin(), 0, "maxmara-icon-coat")]),
      ),
    ).toBe(false);
  });
});

describe("adoptSetupRender", () => {
  const rail = added();
  const figure = mannequin();
  const project = prepared({
    fixtures: [figure, rail],
    versions: [versionOf([figure, rail])],
  });
  const adopted = adoptSetupRender(
    project,
    versionOf([figure, rail]),
    "idb:copy",
  );
  const byId = (id: string) => adopted.fixtures.find((f) => f.id === id);
  const entry = (id: string) => adopted.detected.find((e) => e.id === id);

  it("makes the copy the photo and the cleared photo and keeps the frame and the light", () => {
    expect(adopted.photoUrl).toBe("idb:copy");
    expect(adopted.clearedPhotoUrl).toBe("idb:copy");
    expect(adopted.region).toEqual(REGION);
    expect(adopted.light).toEqual(project.light);
    expect(adopted.removeUnlisted).toBe(project.removeUnlisted);
  });

  it("empties the versions", () => {
    expect(adopted.versions).toEqual([]);
  });

  it("turns every fixture into a detected one with the box the sketch drew", () => {
    expect(adopted.fixtures.map((f) => f.origin)).toEqual([
      "detected",
      "detected",
    ]);
    // A wall fixture without a box: today's box by type.
    expect(byId("mannequin")?.x).toBe(0.56);
    expect(byId("mannequin")?.width).toBeCloseTo(0.11);
    expect(byId("mannequin")?.y).toBeCloseTo(0.53);
    expect(byId("mannequin")?.height).toBeCloseTo(0.47);
    // A front fixture without a box: 1.12 times larger, standing on the region's bottom edge.
    expect(byId("rail")?.x).toBeCloseTo(0.1032);
    expect(byId("rail")?.width).toBeCloseTo(0.3136);
    expect(byId("rail")?.y).toBeCloseTo(0.4736);
    expect(byId("rail")?.height).toBeCloseTo(0.5264);
  });

  it("drops the finish: it is in the photo now and a fixture from the photo carries none", () => {
    const finished: Fixture = { ...added(), finish: "brass" };
    const result = adoptSetupRender(
      prepared({ fixtures: [finished] }),
      versionOf([finished]),
      "idb:copy",
    );
    expect(result.fixtures[0]).not.toHaveProperty("finish");
    expect(ProjectSchema.safeParse(result).success).toBe(true);
  });

  it("keeps the columns and the depth", () => {
    expect(byId("rail")).toMatchObject({ columns: 4, depth: "front" });
    expect(byId("mannequin")).toMatchObject({ columns: 1, depth: "wall" });
  });

  it("draws a box that reaches below the region ending at the region's bottom edge", () => {
    const low = added({ y: 0.6, height: 0.4 });
    const result = adoptSetupRender(
      prepared({ fixtures: [low] }),
      versionOf([low]),
      "idb:copy",
    );
    // Drawn: bottom 1 (0.09 lower, clamped), height 0.448, top 0.552.
    const fixture = result.fixtures[0];
    expect(fixture?.y).toBeCloseTo(0.552);
    expect((fixture?.y ?? 0) + (fixture?.height ?? 0)).toBeCloseTo(1);
    expect(ProjectSchema.safeParse(result).success).toBe(true);
  });

  it("cuts a fixture that reaches beyond the region's side", () => {
    const wide = added({ x: 0.7, width: 0.3 });
    const result = adoptSetupRender(
      prepared({ fixtures: [wide] }),
      versionOf([wide]),
      "idb:copy",
    );
    const fixture = result.fixtures[0];
    expect((fixture?.x ?? 0) + (fixture?.width ?? 0)).toBeLessThanOrEqual(1);
    expect(ProjectSchema.safeParse(result).success).toBe(true);
  });

  it("keeps the whole width the sketch drew for a front fixture at the region's left side", () => {
    const left = added({ x: 0, width: 0.3 });
    const result = adoptSetupRender(
      prepared({ fixtures: [left] }),
      versionOf([left]),
      "idb:copy",
    );
    // Drawn: left clamped from -0.018 to 0, width 0.336.
    const fixture = result.fixtures[0];
    expect(fixture?.x).toBe(0);
    expect(fixture?.width).toBeCloseTo(0.336);
    expect(ProjectSchema.safeParse(result).success).toBe(true);
  });

  it("keeps the whole width the sketch drew for a front fixture that ends at 1", () => {
    const right = added({ x: 0.7, width: 0.3 });
    const result = adoptSetupRender(
      prepared({ fixtures: [right] }),
      versionOf([right]),
      "idb:copy",
    );
    // Drawn: left clamped from 0.682 to 0.664, width 0.336, right edge 1.
    const fixture = result.fixtures[0];
    expect(fixture?.x).toBeCloseTo(0.664);
    expect(fixture?.width).toBeCloseTo(0.336);
    expect((fixture?.x ?? 0) + (fixture?.width ?? 0)).toBeCloseTo(1);
    expect(ProjectSchema.safeParse(result).success).toBe(true);
  });

  it("gives every fixture a kept entry with the same box", () => {
    expect(adopted.detected).toHaveLength(2);
    for (const fixture of adopted.fixtures) {
      expect(entry(fixture.id)).toEqual({
        id: fixture.id,
        type: fixture.type,
        x: fixture.x,
        width: fixture.width,
        y: fixture.y,
        height: fixture.height,
        depth: fixture.depth,
        keep: true,
        empty: true,
      });
    }
  });

  it("matches the gate: the added rail and mannequin give the boxes the detection found", () => {
    const near = (entryId: string, expected: Record<string, number>): void => {
      const found = entry(entryId);
      for (const [key, value] of Object.entries(expected)) {
        expect(found?.[key as "x" | "width" | "y" | "height"]).toBeCloseTo(
          value,
          4,
        );
      }
    };
    near("rail", { x: 0.1032, width: 0.3136, y: 0.4736, height: 0.5264 });
    near("mannequin", { x: 0.56, width: 0.11, y: 0.53, height: 0.47 });
  });

  it("keeps the empty flag of an entry that was already detected, as it is", () => {
    const shelf = (empty: boolean | undefined): DetectedFixture => ({
      id: "wall-shelf",
      type: "shelf",
      x: 0.8,
      width: 0.1,
      y: 0.2,
      height: 0.3,
      keep: true,
      ...(empty === undefined ? {} : { empty }),
    });
    const onWall = createFixture({
      id: "wall-shelf",
      type: "shelf",
      origin: "detected",
      x: 0.8,
      width: 0.1,
      y: 0.2,
      height: 0.3,
    });
    for (const empty of [true, false, undefined]) {
      const result = adoptSetupRender(
        prepared({
          detected: [shelf(empty)],
          fixtures: [onWall, figure, rail],
        }),
        versionOf([onWall, figure, rail]),
        "idb:copy",
      );
      expect(result.detected.find((e) => e.id === "wall-shelf")).toEqual(
        shelf(empty),
      );
      expect(result.detected.find((e) => e.id === "rail")?.empty).toBe(true);
    }
  });

  it("carries the current slots of a fixture when the counts match, else takes the snapshot's", () => {
    const filled = placeProduct(rail, 1, "maxmara-icon-coat");
    const resized = {
      ...figure,
      slots: [null],
      columns: 1,
      rows: 1,
    } as Fixture;
    const now = prepared({ fixtures: [resized, filled] });
    const result = adoptSetupRender(now, versionOf([figure, rail]), "idb:copy");
    expect(
      result.fixtures.find((f) => f.id === "rail")?.slots[1],
    ).toMatchObject({
      productId: "maxmara-icon-coat",
    });
    expect(result.fixtures.find((f) => f.id === "mannequin")?.slots).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("drops entries that are not kept or not in the snapshot, and keeps the kept ones of the snapshot", () => {
    const rule = (id: string, keep: boolean): DetectedFixture => ({
      id,
      type: "shelf",
      x: 0.8,
      width: 0.1,
      y: 0.2,
      height: 0.3,
      keep,
    });
    const onWall = createFixture({
      id: "wall-shelf",
      type: "shelf",
      origin: "detected",
      x: 0.8,
      width: 0.1,
      y: 0.2,
      height: 0.3,
    });
    const goneEntry = rule("gone", true);
    const now = prepared({
      detected: [rule("wall-shelf", true), rule("off", false), goneEntry],
      fixtures: [onWall, figure, rail],
    });
    const result = adoptSetupRender(
      now,
      versionOf([onWall, figure, rail]),
      "idb:copy",
    );
    expect(result.detected.map((e) => e.id).sort()).toEqual(
      ["mannequin", "rail", "wall-shelf"].sort(),
    );
    expect(result.detected.find((e) => e.id === "wall-shelf")).toEqual(
      rule("wall-shelf", true),
    );
  });

  it("leaves an added fixture that is not in the snapshot as it is", () => {
    const later = added({
      id: "later",
      x: 0.45,
      width: 0.1,
      y: 0.2,
      height: 0.3,
    });
    const now = prepared({
      fixtures: [figure, rail, later],
    });
    const result = adoptSetupRender(now, versionOf([figure, rail]), "idb:copy");
    expect(result.fixtures.at(-1)).toBe(later);
    expect(result.detected.some((e) => e.id === "later")).toBe(false);
  });

  it("drops a detected fixture that is not in the snapshot with its entry", () => {
    const old = createFixture({
      id: "old",
      type: "rail",
      origin: "detected",
      x: 0.5,
      width: 0.2,
    });
    const now = prepared({
      detected: [{ id: "old", type: "rail", x: 0.5, width: 0.2, keep: true }],
      fixtures: [old, rail],
    });
    const result = adoptSetupRender(now, versionOf([rail]), "idb:copy");
    expect(result.fixtures.map((f) => f.id)).toEqual(["rail"]);
    expect(result.detected.map((e) => e.id)).toEqual(["rail"]);
  });

  it("leaves nothing for adoptDetected to change", () => {
    expect(adoptDetected(adopted)).toEqual(adopted);
    expect(ProjectSchema.safeParse(adopted).success).toBe(true);
  });

  it("does not change its input", () => {
    expect(project.fixtures[1]?.origin).toBe("added");
    expect(project.versions).toHaveLength(1);
  });
});
