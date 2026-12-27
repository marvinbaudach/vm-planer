import { describe, expect, it } from "vitest";
import {
  clearSlot,
  createFixture,
  maxReachableStep,
  placeProduct,
  type Project,
} from "../src/index.ts";
import { emptyProject } from "./builders.ts";

const REGION = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 };

const rail = createFixture({
  id: "rail",
  type: "rail",
  origin: "added",
  x: 0.1,
  width: 0.3,
});

const detectedRail = createFixture({
  id: "photo-rail",
  type: "rail",
  origin: "detected",
  x: 0.1,
  width: 0.3,
});

const prepared = (overrides: Partial<Project> = {}): Project =>
  emptyProject({
    photoUrl: "idb:a",
    region: REGION,
    clearedPhotoUrl: "idb:b",
    ...overrides,
  });

describe("maxReachableStep", () => {
  it("is 2 with a photo, a frame and a cleared photo but nothing to render", () => {
    expect(maxReachableStep(prepared())).toBe(2);
    expect(maxReachableStep(prepared({ fixtures: [detectedRail] }))).toBe(2);
  });

  it("is 3 with only an added fixture, the setup can be rendered", () => {
    expect(maxReachableStep(prepared({ fixtures: [rail] }))).toBe(3);
  });

  it("is 3 once a product is placed", () => {
    expect(
      maxReachableStep(
        prepared({ fixtures: [placeProduct(rail, 0, "maxmara-icon-coat")] }),
      ),
    ).toBe(3);
  });

  it("is 2 again after the last placement is cleared, with no added fixture", () => {
    const filled = placeProduct(detectedRail, 0, "maxmara-icon-coat");
    expect(
      maxReachableStep(prepared({ fixtures: [clearSlot(filled, 0)] })),
    ).toBe(2);
  });

  it.each([
    ["nothing", {}],
    ["only a photo", { photoUrl: "idb:a" }],
    ["a photo and a frame", { photoUrl: "idb:a", region: REGION }],
    ["no photo", { region: REGION, clearedPhotoUrl: "idb:b" }],
    ["no frame", { photoUrl: "idb:a", clearedPhotoUrl: "idb:b" }],
  ])("is 1 with %s, placement or not", (_name, overrides) => {
    const fixtures = [placeProduct(rail, 0, "maxmara-icon-coat")];
    expect(maxReachableStep(emptyProject(overrides))).toBe(1);
    expect(maxReachableStep(emptyProject({ ...overrides, fixtures }))).toBe(1);
  });
});
