import { describe, expect, it } from "vitest";
import {
  ProjectSchema,
  placeProduct,
  withoutUnknownWare,
  type Fixture,
  type Project,
  type Proposal,
} from "../src/index.ts";
import { emptyProject, emptyRail } from "./builders.ts";

/** A product of a brand that left the catalogue: in no collection. */
const GONE = "zwirn-waistcoat";

const railWith = (...productIds: string[]): Fixture =>
  productIds.reduce(
    (rail, productId, index) => placeProduct(rail, index, productId),
    emptyRail({ id: "r" }),
  );

const idsOf = (fixture: Fixture | undefined): (string | null)[] =>
  fixture?.slots.map((slot) => slot?.productId ?? null) ?? [];

describe("withoutUnknownWare", () => {
  const stored = (extra: Partial<Project> = {}): Project =>
    emptyProject({
      fixtures: [railWith("maxmara-blazer", GONE, "boss-shirt")],
      ...extra,
    });

  it("empties a slot whose product is in no collection and keeps the others", () => {
    const rail = railWith("maxmara-blazer", "boss-shirt");
    const gone: Fixture = {
      ...rail,
      slots: rail.slots.map((slot, index) =>
        index === 1
          ? { productId: GONE, display: "hanging_side", quantity: 1 }
          : slot,
      ),
    };
    expect(idsOf(withoutUnknownWare({ fixtures: [gone] }).fixtures[0])).toEqual(
      ["maxmara-blazer", null, null, null],
    );
  });

  it("is a read of the project: an unknown product comes back as an empty slot, with no error", () => {
    const parsed = ProjectSchema.safeParse(
      JSON.parse(JSON.stringify(stored())),
    );
    expect(parsed.success).toBe(true);
    expect(idsOf(parsed.data?.fixtures[0])).toEqual([
      "maxmara-blazer",
      null,
      "boss-shirt",
      null,
    ]);
  });

  it("empties the fixtures a sample added too", () => {
    const parsed = ProjectSchema.parse(
      stored({ sampleAdded: [railWith(GONE, "boss-polo")] }),
    );
    expect(idsOf(parsed.sampleAdded?.[0])).toEqual([
      null,
      "boss-polo",
      null,
      null,
    ]);
  });

  it("drops the proposal's placements of such products, and the proposal when none is left", () => {
    const placement = (productId: string, slotIndex: number) => ({
      fixtureId: "r",
      slotIndex,
      productId,
      display: "hanging_front" as const,
      quantity: 1,
      reason: "Weil.",
    });
    const partly: Proposal = {
      placements: [placement(GONE, 0), placement("boss-shirt", 1)],
      notes: [],
    };
    const some = ProjectSchema.parse(stored({ proposal: partly }));
    expect(some.proposal?.placements.map((entry) => entry.productId)).toEqual([
      "boss-shirt",
    ]);
    const none = ProjectSchema.parse(
      stored({ proposal: { placements: [placement(GONE, 0)], notes: [] } }),
    );
    expect(none.proposal).toBeUndefined();
  });

  it("leaves a version's snapshot as it was: history, read without an error", () => {
    const snapshotFixtures = [railWith(GONE)];
    const parsed = ProjectSchema.parse(
      stored({
        versions: [
          {
            id: "v1",
            createdAt: "2026-11-25T10:00:00.000Z",
            imageUrl: "idb:v1",
            snapshot: {
              fixtures: snapshotFixtures,
              light: { kelvin: 3500, intensity: 80 },
            },
          },
        ],
      }),
    );
    expect(parsed.versions[0]?.snapshot.fixtures).toEqual(snapshotFixtures);
  });

  it("returns a project of known ware as it is, and leaves its input alone", () => {
    const known = emptyProject({
      fixtures: [railWith("maxmara-blazer", "boss-shirt")],
    });
    const out = withoutUnknownWare(known);
    expect(out.fixtures[0]).toBe(known.fixtures[0]);
    const before = JSON.stringify(stored());
    const input = stored();
    withoutUnknownWare(input);
    expect(JSON.stringify(input)).toBe(before);
  });

  it("falls back to BOSS for the id of a removed brand, and still reads the project", () => {
    const parsed = ProjectSchema.parse({ ...stored(), collectionId: "zwirn" });
    expect(parsed.collectionId).toBeUndefined();
    expect(parsed.fixtures).toHaveLength(1);
  });
});
