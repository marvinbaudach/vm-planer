import { describe, expect, it } from "vitest";
import {
  DetectedFixtureSchema,
  FixtureSchema,
  createFixture,
  LightSchema,
  MAX_FABRIC_LOOK_CHARS,
  PlacementSchema,
  ProductSchema,
  ProjectSchema,
  RegionSchema,
  RenderVersionSchema,
} from "../src/index.ts";
import { emptyProject, emptyRail, placement } from "./builders.ts";

describe("ProductSchema", () => {
  const product = {
    id: "maxmara-icon-coat",
    name: "Wollmantel",
    category: "coat",
    colorName: "Camel",
    imageUrl: "/wall/collection/maxmara-icon-coat.webp",
    swatch: "#B88A5B",
  };

  it("accepts a product with and without fabric", () => {
    expect(ProductSchema.safeParse(product).success).toBe(true);
    expect(
      ProductSchema.safeParse({ ...product, fabric: "Wolle" }).success,
    ).toBe(true);
  });

  it("takes a fabric look of 1 to MAX_FABRIC_LOOK_CHARS characters, and no more", () => {
    const parses = (fabricLook: string): boolean =>
      ProductSchema.safeParse({ ...product, fabricLook }).success;
    expect(parses("wool flannel, soft brushed surface")).toBe(true);
    expect(parses("x".repeat(MAX_FABRIC_LOOK_CHARS))).toBe(true);
    expect(parses("")).toBe(false);
    expect(parses("x".repeat(MAX_FABRIC_LOOK_CHARS + 1))).toBe(false);
  });

  it("rejects a product without a swatch and a swatch that is not #rrggbb", () => {
    const withoutSwatch: Record<string, unknown> = { ...product };
    delete withoutSwatch["swatch"];
    expect(ProductSchema.safeParse(withoutSwatch).success).toBe(false);
    for (const swatch of ["B88A5B", "#B88A5", "#B88A5BB", "#GGGGGG", ""]) {
      expect(ProductSchema.safeParse({ ...product, swatch }).success).toBe(
        false,
      );
    }
  });

  it("rejects an empty name and an unknown category", () => {
    expect(ProductSchema.safeParse({ ...product, name: "" }).success).toBe(
      false,
    );
    expect(
      ProductSchema.safeParse({ ...product, category: "scarf" }).success,
    ).toBe(false);
  });
});

describe("PlacementSchema", () => {
  it("lets a folded stack hold 2 to 6 pieces", () => {
    for (const quantity of [2, 6]) {
      expect(
        PlacementSchema.safeParse(
          placement({ display: "folded_stack", quantity }),
        ).success,
      ).toBe(true);
    }
    for (const quantity of [1, 7, 2.5]) {
      expect(
        PlacementSchema.safeParse(
          placement({ display: "folded_stack", quantity }),
        ).success,
      ).toBe(false);
    }
  });

  it("lets a hanging piece hold 2 to 6 pieces", () => {
    for (const display of ["hanging_front", "hanging_side"] as const) {
      for (const quantity of [2, 3, 6]) {
        expect(
          PlacementSchema.safeParse(placement({ display, quantity })).success,
        ).toBe(true);
      }
      for (const quantity of [7, 2.5]) {
        expect(
          PlacementSchema.safeParse(placement({ display, quantity })).success,
        ).toBe(false);
      }
    }
  });

  it("reads a hanging piece stored as 1 as 3, and still rejects 0 and below", () => {
    for (const display of ["hanging_front", "hanging_side"] as const) {
      const parsed = PlacementSchema.safeParse(
        placement({ display, quantity: 1 }),
      );
      expect(parsed.success && parsed.data.quantity).toBe(3);
      for (const quantity of [0, -1]) {
        expect(
          PlacementSchema.safeParse(placement({ display, quantity })).success,
        ).toBe(false);
      }
    }
    expect(
      PlacementSchema.safeParse(placement({ display: "worn", quantity: 1 }))
        .success,
    ).toBe(true);
    expect(
      PlacementSchema.safeParse(
        placement({ display: "folded_stack", quantity: 1 }),
      ).success,
    ).toBe(false);
  });

  it("requires exactly one piece for every other display", () => {
    for (const display of ["flat", "folded_single", "worn"] as const) {
      expect(PlacementSchema.safeParse(placement({ display })).success).toBe(
        true,
      );
      expect(
        PlacementSchema.safeParse(placement({ display, quantity: 2 })).success,
      ).toBe(false);
    }
  });
});

describe("FixtureSchema", () => {
  it("accepts a valid rail", () => {
    expect(FixtureSchema.safeParse(emptyRail()).success).toBe(true);
  });

  it("accepts a cabinet with no slots", () => {
    const cabinet = emptyRail({
      type: "cabinet",
      columns: 0,
      rows: 0,
      slots: [],
    });
    expect(FixtureSchema.safeParse(cabinet).success).toBe(true);
  });

  it("rejects a column count the type does not allow", () => {
    const rail = emptyRail({ columns: 3, slots: [null, null, null] });
    expect(FixtureSchema.safeParse(rail).success).toBe(false);
  });

  it("rejects a wrong row count", () => {
    expect(FixtureSchema.safeParse(emptyRail({ rows: 2 })).success).toBe(false);
  });

  it("rejects slots that do not match rows times columns", () => {
    expect(
      FixtureSchema.safeParse(emptyRail({ slots: [null, null] })).success,
    ).toBe(false);
  });

  it("rejects a display the type does not allow", () => {
    const rail = emptyRail({
      slots: [placement({ display: "flat" }), null, null, null],
    });
    expect(FixtureSchema.safeParse(rail).success).toBe(false);
  });

  it("accepts a rail of hanging pieces in threes", () => {
    const rail = emptyRail({
      slots: [placement({ quantity: 3 }), null, null, null],
    });
    expect(FixtureSchema.safeParse(rail).success).toBe(true);
  });

  it("rejects a placement whose quantity breaks its display rule", () => {
    const rail = emptyRail({
      slots: [placement({ quantity: 7 }), null, null, null],
    });
    expect(FixtureSchema.safeParse(rail).success).toBe(false);
    const flat = emptyRail({
      slots: [placement({ display: "flat", quantity: 2 }), null, null, null],
    });
    expect(FixtureSchema.safeParse(flat).success).toBe(false);
  });

  it("rejects geometry outside the region", () => {
    expect(FixtureSchema.safeParse(emptyRail({ x: -0.1 })).success).toBe(false);
    expect(FixtureSchema.safeParse(emptyRail({ width: 0 })).success).toBe(
      false,
    );
    expect(FixtureSchema.safeParse(emptyRail({ width: 1.2 })).success).toBe(
      false,
    );
    expect(
      FixtureSchema.safeParse(emptyRail({ x: 0.8, width: 0.3 })).success,
    ).toBe(false);
  });

  it("tolerates rounding at the right edge", () => {
    expect(
      FixtureSchema.safeParse(emptyRail({ x: 0.7, width: 0.3 + 1e-12 }))
        .success,
    ).toBe(true);
  });

  it("reports a wrong type without throwing", () => {
    expect(
      FixtureSchema.safeParse({ ...emptyRail(), type: "wardrobe" }).success,
    ).toBe(false);
  });
});

describe("a mannequin of the older two-slot kind", () => {
  const old = {
    id: "m",
    type: "mannequin",
    origin: "added",
    x: 0.2,
    width: 0.1,
    depth: "front",
    columns: 1,
    rows: 2,
    slots: [placement({ productId: "maxmara-knit", display: "worn" }), null],
  };

  it("reads as a mannequin with a third, empty slot", () => {
    const parsed = FixtureSchema.parse(old);
    expect(parsed.rows).toBe(3);
    expect(parsed.slots).toEqual([old.slots[0], null, null]);
  });

  it("reads inside a stored project and a render version's snapshot", () => {
    const project = ProjectSchema.parse(
      emptyProject({ fixtures: [old as never] }),
    );
    expect(project.fixtures[0]?.slots).toHaveLength(3);
    const version = RenderVersionSchema.parse({
      id: "v",
      createdAt: "2026-11-29",
      imageUrl: "idb:v",
      snapshot: { fixtures: [old], light: { kelvin: 3500, intensity: 80 } },
    });
    expect(version.snapshot.fixtures[0]?.rows).toBe(3);
  });

  it("is read only when it has exactly the two old slots, a new one stays as it is", () => {
    const three = { ...old, rows: 3, slots: [null, null, null] };
    expect(FixtureSchema.parse(three).slots).toHaveLength(3);
    expect(FixtureSchema.safeParse({ ...old, slots: [null] }).success).toBe(
      false,
    );
    expect(
      FixtureSchema.safeParse({ ...old, rows: 3, slots: [null, null] }).success,
    ).toBe(false);
  });
});

describe("ProjectSchema collectionId", () => {
  it("reads a project without one, with one, and drops an unknown one", () => {
    expect(
      ProjectSchema.parse(emptyProject({ collectionId: undefined }))
        .collectionId,
    ).toBeUndefined();
    expect(
      ProjectSchema.parse(emptyProject({ collectionId: "akris" })).collectionId,
    ).toBe("akris");
    const unknown = { ...emptyProject(), collectionId: "nope" };
    const parsed = ProjectSchema.safeParse(unknown);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.collectionId).toBeUndefined();
  });
});

describe("ProjectSchema sampleAdded", () => {
  it("reads a project without it as it was, and keeps the fixtures a sample added", () => {
    const old = ProjectSchema.parse(emptyProject());
    expect("sampleAdded" in old).toBe(false);
    const mannequin = FixtureSchema.parse(
      createFixture({
        id: "m",
        type: "mannequin",
        origin: "added",
        x: 0.1,
        width: 0.1,
      }),
    );
    expect(
      ProjectSchema.parse(emptyProject({ sampleAdded: [mannequin] }))
        .sampleAdded,
    ).toEqual([mannequin]);
  });
});

describe("RegionSchema", () => {
  it("accepts a region inside the photo", () => {
    expect(
      RegionSchema.safeParse({ x: 0.225, y: 0.12, width: 0.55, height: 0.7 })
        .success,
    ).toBe(true);
  });

  it("rejects an empty region and one that leaves the photo", () => {
    expect(
      RegionSchema.safeParse({ x: 0, y: 0, width: 0, height: 0.5 }).success,
    ).toBe(false);
    expect(
      RegionSchema.safeParse({ x: 0.6, y: 0, width: 0.6, height: 0.5 }).success,
    ).toBe(false);
  });

  describe("shape", () => {
    const box = { x: 0.2, y: 0.1, width: 0.4, height: 0.5 };
    const triangle: [number, number][] = [
      [0.2, 0.1],
      [0.6, 0.35],
      [0.2, 0.6],
    ];
    // A rectangle with `count` points: half along the top, half back along the bottom.
    const ring = (count: number): [number, number][] =>
      Array.from({ length: count }, (_, i) => {
        const half = Math.ceil(count / 2);
        const along =
          i < half ? i / (half - 1) : (count - 1 - i) / (count - half - 1);
        return [0.2 + 0.4 * along, i < half ? 0.1 : 0.6];
      });

    it("parses a region without a shape as before", () => {
      const parsed = RegionSchema.safeParse(box);
      expect(parsed.success).toBe(true);
      expect(parsed.data).toEqual(box);
    });

    it("accepts a shape whose bounding box is the region's", () => {
      expect(RegionSchema.safeParse({ ...box, shape: triangle }).success).toBe(
        true,
      );
      expect(RegionSchema.safeParse({ ...box, shape: ring(16) }).success).toBe(
        true,
      );
    });

    it("refuses 2 points and 17 points", () => {
      expect(
        RegionSchema.safeParse({ ...box, shape: triangle.slice(0, 2) }).success,
      ).toBe(false);
      expect(RegionSchema.safeParse({ ...box, shape: ring(17) }).success).toBe(
        false,
      );
    });

    it("refuses a point outside 0..1", () => {
      expect(
        RegionSchema.safeParse({
          ...box,
          shape: [triangle[0], triangle[1], [0.2, 1.2]],
        }).success,
      ).toBe(false);
    });

    it("refuses a shape that encloses no area", () => {
      const diagonal = box;
      const collinear: [number, number][] = [
        [0.2, 0.1],
        [0.4, 0.35],
        [0.6, 0.6],
      ];
      expect(
        RegionSchema.safeParse({ ...diagonal, shape: collinear }).success,
      ).toBe(false);
      const coinciding: [number, number][] = [
        [0.2, 0.1],
        [0.6, 0.6],
        [0.2, 0.1],
      ];
      expect(
        RegionSchema.safeParse({ ...diagonal, shape: coinciding }).success,
      ).toBe(false);
      // A sliver of 0.00005, below the least area of 0.0001.
      const sliver: [number, number][] = [
        [0.2, 0.1],
        [0.6, 0.6],
        [0.6, 0.60025],
      ];
      expect(
        RegionSchema.safeParse({ ...diagonal, height: 0.50025, shape: sliver })
          .success,
      ).toBe(false);
    });

    it("accepts a shape just above the least area", () => {
      const thin: [number, number][] = [
        [0.2, 0.1],
        [0.6, 0.6],
        [0.6, 0.6006],
      ];
      expect(
        RegionSchema.safeParse({ ...box, height: 0.5006, shape: thin }).success,
      ).toBe(true);
    });

    it("refuses a shape whose box differs from the region's", () => {
      expect(
        RegionSchema.safeParse({ ...box, width: 0.3, shape: triangle }).success,
      ).toBe(false);
      expect(
        RegionSchema.safeParse({
          ...box,
          shape: [triangle[0], triangle[1], [0.2, 0.5]],
        }).success,
      ).toBe(false);
    });
  });
});

describe("LightSchema", () => {
  it("accepts the range ends", () => {
    expect(LightSchema.safeParse({ kelvin: 2700, intensity: 20 }).success).toBe(
      true,
    );
    expect(
      LightSchema.safeParse({ kelvin: 6500, intensity: 100 }).success,
    ).toBe(true);
  });

  it("rejects values outside the range", () => {
    expect(LightSchema.safeParse({ kelvin: 9000, intensity: 80 }).success).toBe(
      false,
    );
    expect(LightSchema.safeParse({ kelvin: 3500, intensity: 10 }).success).toBe(
      false,
    );
  });
});

describe("DetectedFixtureSchema", () => {
  const detected = {
    id: "det-1",
    type: "rail",
    x: 0.2,
    width: 0.3,
    keep: true,
  };

  it("accepts an entry with an id", () => {
    expect(DetectedFixtureSchema.safeParse(detected).success).toBe(true);
  });

  it("accepts the optional vertical extent and an entry without it", () => {
    expect(
      DetectedFixtureSchema.safeParse({ ...detected, y: 0.1, height: 0.5 })
        .success,
    ).toBe(true);
    expect(DetectedFixtureSchema.safeParse(detected).success).toBe(true);
    expect(
      DetectedFixtureSchema.safeParse({ ...detected, y: 1.5 }).success,
    ).toBe(false);
  });

  it("rejects a missing id and a zero width", () => {
    expect(
      DetectedFixtureSchema.safeParse({ ...detected, id: "" }).success,
    ).toBe(false);
    expect(
      DetectedFixtureSchema.safeParse({ ...detected, width: 0 }).success,
    ).toBe(false);
  });
});

describe("RenderVersionSchema", () => {
  it("accepts a version with a snapshot", () => {
    const version = {
      id: "v1",
      createdAt: "2026-11-23T10:00:00.000Z",
      imageUrl: "/renders/v1.webp",
      requestId: "req-1",
      snapshot: {
        fixtures: [emptyRail()],
        light: { kelvin: 3500, intensity: 80 },
      },
    };
    expect(RenderVersionSchema.safeParse(version).success).toBe(true);
    expect(
      RenderVersionSchema.safeParse({ ...version, requestId: "" }).success,
    ).toBe(false);
    const withoutRequest = Object.fromEntries(
      Object.entries(version).filter(([key]) => key !== "requestId"),
    );
    expect(RenderVersionSchema.safeParse(withoutRequest).success).toBe(true);
  });

  it("reads a stored version with and without a clip key", () => {
    const version = {
      id: "v1",
      createdAt: "2026-11-23T10:00:00.000Z",
      imageUrl: "idb:image",
      snapshot: {
        fixtures: [emptyRail()],
        light: { kelvin: 3500, intensity: 80 },
      },
    };
    const plain = RenderVersionSchema.parse(version);
    expect(plain.videoUrl).toBeUndefined();
    const withClip = RenderVersionSchema.parse({
      ...version,
      videoUrl: "idb:clip",
    });
    expect(withClip.videoUrl).toBe("idb:clip");
    expect(
      RenderVersionSchema.safeParse({ ...version, videoUrl: "" }).success,
    ).toBe(false);
  });
});

describe("RenderVersionSchema, the quantities of the snapshot", () => {
  const railWith = (quantity: number): Record<string, unknown> => ({
    ...emptyRail(),
    slots: [placement({ quantity }), null, null, null],
  });
  const version = (quantity: number) => ({
    id: "v1",
    createdAt: "2026-11-29T10:00:00.000Z",
    imageUrl: "idb:image",
    snapshot: {
      fixtures: [railWith(quantity)],
      light: { kelvin: 3500, intensity: 80 },
    },
  });

  it("keeps a hanging piece of 1 as it was stored, where the live fixture reads 3", () => {
    const parsed = RenderVersionSchema.parse(version(1));
    expect(parsed.snapshot.fixtures[0]?.slots[0]?.quantity).toBe(1);
    expect(FixtureSchema.parse(railWith(1)).slots[0]?.quantity).toBe(3);
  });

  it("still rejects what no version could have shown", () => {
    for (const quantity of [0, -1, 7]) {
      expect(RenderVersionSchema.safeParse(version(quantity)).success).toBe(
        false,
      );
    }
  });
});

describe("RenderVersionSchema, the brand of the snapshot", () => {
  const version = {
    id: "v1",
    createdAt: "2026-12-02T10:00:00.000Z",
    imageUrl: "idb:image",
    snapshot: {
      fixtures: [emptyRail()],
      light: { kelvin: 3500, intensity: 80 },
    },
  };

  it("reads a version stored without a brand, and keeps a valid one", () => {
    expect(
      RenderVersionSchema.parse(version).snapshot.collectionId,
    ).toBeUndefined();
    const named = RenderVersionSchema.parse({
      ...version,
      snapshot: { ...version.snapshot, collectionId: "maxmara" },
    });
    expect(named.snapshot.collectionId).toBe("maxmara");
  });

  it("drops an unknown brand and keeps the version", () => {
    const parsed = RenderVersionSchema.safeParse({
      ...version,
      snapshot: { ...version.snapshot, collectionId: "gone" },
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.snapshot.collectionId).toBeUndefined();
  });
});

describe("RenderVersionSchema, the render check", () => {
  const version = {
    id: "v1",
    createdAt: "2026-11-23T10:00:00.000Z",
    imageUrl: "idb:image",
    snapshot: {
      fixtures: [emptyRail()],
      light: { kelvin: 3500, intensity: 80 },
    },
  };
  const check = {
    verdict: "major",
    findings: [
      {
        kind: "extra_piece",
        severity: "major",
        text: "Ein Cardigan ist zu viel.",
        fix: "Remove the cardigan.",
      },
    ],
  };

  it("reads a stored version without a check and without the corrected mark", () => {
    const parsed = RenderVersionSchema.parse(version);
    expect(parsed.check).toBeUndefined();
    expect(parsed.corrected).toBeUndefined();
  });

  it("keeps a check and the corrected mark", () => {
    const parsed = RenderVersionSchema.parse({
      ...version,
      check,
      corrected: true,
    });
    expect(parsed.check).toEqual(check);
    expect(parsed.corrected).toBe(true);
  });

  it("drops a broken check and keeps the version", () => {
    const parsed = RenderVersionSchema.safeParse({
      ...version,
      check: { verdict: "major", findings: [{ kind: "nonsense" }] },
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.check).toBeUndefined();
    expect(parsed.data?.imageUrl).toBe("idb:image");
  });

  it("does not lose the project over a broken check", () => {
    const parsed = ProjectSchema.safeParse(
      emptyProject({
        versions: [{ ...version, check: "broken" } as never],
      }),
    );
    expect(parsed.success).toBe(true);
    expect(parsed.data?.versions[0]?.check).toBeUndefined();
  });
});

describe("ProjectSchema", () => {
  it("reads a project without removeUnlisted as false, and keeps a stored true", () => {
    const old = Object.fromEntries(
      Object.entries(emptyProject()).filter(
        ([key]) => key !== "removeUnlisted",
      ),
    );
    const parsed = ProjectSchema.parse(old);
    expect(parsed.removeUnlisted).toBe(false);
    expect(
      ProjectSchema.parse({ ...old, removeUnlisted: true }).removeUnlisted,
    ).toBe(true);
    expect(
      ProjectSchema.safeParse({ ...old, removeUnlisted: "yes" }).success,
    ).toBe(false);
  });

  it("accepts a fresh project", () => {
    expect(ProjectSchema.safeParse(emptyProject()).success).toBe(true);
  });

  it("accepts a photo URL and rejects a non-positive region width", () => {
    expect(
      ProjectSchema.safeParse(emptyProject({ photoUrl: "/photo.jpg" })).success,
    ).toBe(true);
    expect(
      ProjectSchema.safeParse(emptyProject({ regionWidthMeters: 0 })).success,
    ).toBe(false);
  });

  it("rejects duplicate fixture ids", () => {
    const project = emptyProject({ fixtures: [emptyRail(), emptyRail()] });
    expect(ProjectSchema.safeParse(project).success).toBe(false);
  });

  it("rejects duplicate detected ids", () => {
    const entry = {
      id: "d",
      type: "rail",
      x: 0,
      width: 0.2,
      keep: true,
    } as const;
    const project = emptyProject({ detected: [entry, entry] });
    expect(ProjectSchema.safeParse(project).success).toBe(false);
  });
});

describe("ProjectSchema sign", () => {
  const sign = { x: 0.532, y: 0.272, size: 0.052, shown: true };

  it("reads a project without one as it was", () => {
    const parsed = ProjectSchema.parse(emptyProject());
    expect(parsed.sign).toBeUndefined();
  });

  it("keeps a stored sign, hidden or shown", () => {
    expect(ProjectSchema.parse(emptyProject({ sign })).sign).toEqual(sign);
    const hidden = { ...sign, shown: false };
    expect(ProjectSchema.parse(emptyProject({ sign: hidden })).sign).toEqual(
      hidden,
    );
  });

  it("drops a broken sign and keeps the project", () => {
    for (const broken of [
      { ...sign, size: 0.5 },
      { ...sign, x: 4 },
      { x: 0.5 },
      "sign",
    ]) {
      const parsed = ProjectSchema.safeParse({
        ...emptyProject(),
        sign: broken,
      });
      expect(parsed.success).toBe(true);
      expect(parsed.data?.sign).toBeUndefined();
      expect(parsed.data?.id).toBe("project-1");
    }
  });
});

describe("RenderVersionSchema, the wordmark", () => {
  const version = {
    id: "v1",
    createdAt: "2026-11-23T10:00:00.000Z",
    imageUrl: "idb:branded",
    snapshot: {
      fixtures: [emptyRail()],
      light: { kelvin: 3500, intensity: 80 },
    },
  };
  const set = { collectionId: "akris", x: 0.5, y: 0.3, size: 0.06 };

  it("reads a version without the new fields", () => {
    const parsed = RenderVersionSchema.parse(version);
    expect(parsed.plainUrl).toBeUndefined();
    expect(parsed.snapshot.sign).toBeUndefined();
  });

  it("keeps the plain picture's key and what was set in", () => {
    const parsed = RenderVersionSchema.parse({
      ...version,
      plainUrl: "idb:plain",
      snapshot: { ...version.snapshot, sign: set },
    });
    expect(parsed.plainUrl).toBe("idb:plain");
    expect(parsed.snapshot.sign).toEqual(set);
    expect(
      RenderVersionSchema.safeParse({ ...version, plainUrl: "" }).success,
    ).toBe(false);
  });

  it("drops a broken snapshot sign and keeps the version", () => {
    for (const broken of [
      { ...set, collectionId: "nope" },
      { ...set, size: 1 },
      { ...set, shown: true, y: -1 },
    ]) {
      const parsed = RenderVersionSchema.safeParse({
        ...version,
        snapshot: { ...version.snapshot, sign: broken },
      });
      expect(parsed.success).toBe(true);
      expect(parsed.data?.snapshot.sign).toBeUndefined();
      expect(parsed.data?.imageUrl).toBe("idb:branded");
    }
  });
});
