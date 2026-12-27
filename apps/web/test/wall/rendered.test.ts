import {
  createFixture,
  createProject,
  versionSignOf,
  type Project,
  type RenderVersion,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { renderedVersion, unrendered } from "../../src/wall/rendered.ts";
import { placedRail, REGION } from "./world.ts";
import { TEST_COLLECTION_ID } from "./test-collection.ts";

const project = (overrides: Partial<Project> = {}): Project => ({
  ...createProject("p"),
  photoUrl: "idb:photo",
  clearedPhotoUrl: "idb:cleared",
  region: REGION,
  collectionId: TEST_COLLECTION_ID,
  fixtures: [placedRail()],
  ...overrides,
});

const version = (
  id: string,
  of: Project,
  overrides: Partial<RenderVersion> = {},
): RenderVersion => ({
  id,
  createdAt: "2026-12-02T10:00:00.000Z",
  imageUrl: `idb:${id}`,
  snapshot: { fixtures: of.fixtures, light: of.light },
  ...overrides,
});

describe("renderedVersion", () => {
  it("finds nothing for an arrangement without a version", () => {
    expect(unrendered(project())).toBe(true);
  });

  it("does not ask for a render of what cannot be rendered", () => {
    expect(unrendered(project({ fixtures: [] }))).toBe(false);
  });

  it("finds the version of the same arrangement, whatever the key order", () => {
    const live = project();
    const stored = JSON.parse(
      JSON.stringify(version("v1", live), (_key, value: unknown) =>
        typeof value === "object" && value !== null && !Array.isArray(value)
          ? Object.fromEntries(Object.entries(value).reverse())
          : value,
      ),
    ) as RenderVersion;
    expect(renderedVersion({ ...live, versions: [stored] })?.id).toBe("v1");
  });

  it("finds an older version when the arrangement is back at it", () => {
    const first = project();
    const second = project({
      light: { ...first.light, kelvin: first.light.kelvin + 100 },
    });
    const versions = [version("v2", second), version("v1", first)];
    expect(renderedVersion({ ...first, versions })?.id).toBe("v1");
    expect(renderedVersion({ ...second, versions })?.id).toBe("v2");
  });

  it("asks for a render once the light has changed", () => {
    const first = project();
    const live = {
      ...first,
      light: { ...first.light, kelvin: first.light.kelvin + 100 },
      versions: [version("v1", first)],
    };
    expect(unrendered(live)).toBe(true);
  });

  describe("the brand's figure", () => {
    const mannequin = createFixture({
      id: "m",
      type: "mannequin",
      origin: "added",
      x: 0.5,
      width: 0.1,
    });

    it("makes a setup render of mannequins stale when the brand switches to the other figure", () => {
      const boss = project({ collectionId: "boss", fixtures: [mannequin] });
      const versions = [
        version("v1", boss, {
          snapshot: { ...version("v1", boss).snapshot, collectionId: "boss" },
        }),
      ];
      expect(unrendered({ ...boss, versions })).toBe(false);
      expect(unrendered({ ...boss, collectionId: "maxmara", versions })).toBe(
        true,
      );
      // The same figure: nothing visible changes.
      expect(
        unrendered({ ...boss, collectionId: "ralphlauren", versions }),
      ).toBe(false);
    });

    it("does not look at the brand when no mannequin is drawn", () => {
      const rail = project({ collectionId: "boss" });
      const versions = [
        version("v1", rail, {
          snapshot: { ...version("v1", rail).snapshot, collectionId: "boss" },
        }),
      ];
      expect(unrendered({ ...rail, collectionId: "maxmara", versions })).toBe(
        false,
      );
    });

    it("keeps a version stored without a brand current, as it always was", () => {
      const live = project({ fixtures: [mannequin] });
      expect(unrendered({ ...live, versions: [version("v1", live)] })).toBe(
        false,
      );
    });
  });

  it("counts a version stored without its wordmark, but not a signed one of another sign", () => {
    const base = project();
    const signed: Project = {
      ...base,
      sign: { shown: true, x: 0.5, y: 0.2, size: 0.2 },
    };
    const sign = versionSignOf(signed);
    expect(sign).toBeDefined();
    // Setting the wordmark in failed: no `plainUrl`, no sign in the snapshot.
    expect(unrendered({ ...signed, versions: [version("v1", signed)] })).toBe(
      false,
    );
    const moved = version("v2", signed, {
      plainUrl: "idb:plain",
      snapshot: {
        fixtures: signed.fixtures,
        light: signed.light,
        sign: sign === undefined ? undefined : { ...sign, x: 0.1 },
      },
    });
    expect(unrendered({ ...signed, versions: [moved] })).toBe(true);
  });
});
