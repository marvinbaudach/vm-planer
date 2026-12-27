import { describe, expect, it } from "vitest";
import { FORMATS } from "../src/data/formats/index.ts";
import { fixtureFootprint, fixtureSize, type Rect } from "../src/footprint.ts";
import {
  StoreFormatSchema,
  type Fixture,
  type StoreFormat,
} from "../src/schemas/format.ts";
import { deriveSlots } from "../src/slots.ts";
import { ZONES, type Zone } from "../src/vocab.ts";

const formats = Object.values(FORMATS);

/** Expected `[slots, band]` per fixture, from the plan's format table. */
const EXPECTED_SLOTS: Record<string, Record<string, [number, string]>> = {
  flagship: {
    "window-mq-1": [1, "eye"],
    "window-mq-2": [1, "eye"],
    "window-plinth": [3, "low"],
    "entrance-mq": [1, "eye"],
    "entrance-rail": [6, "eye"],
    "entrance-table": [4, "reach"],
    "back-rail-1": [9, "eye"],
    "back-rail-2": [9, "eye"],
    "left-rail-upper": [9, "high"],
    "left-rail-lower": [9, "reach"],
    "right-rail": [9, "eye"],
    "center-table-1": [4, "reach"],
    "center-table-2": [4, "reach"],
  },
  store: {
    "window-mq": [1, "eye"],
    "window-plinth": [2, "low"],
    "entrance-mq": [1, "eye"],
    "entrance-rail": [4, "eye"],
    "back-rail": [9, "eye"],
    "left-rail": [8, "eye"],
    "right-rail": [8, "eye"],
    "center-table": [4, "reach"],
  },
  "shop-in-shop": {
    "entrance-mq": [1, "eye"],
    "entrance-rail": [4, "eye"],
    "back-rail": [8, "eye"],
    "left-rail": [6, "reach"],
  },
};

const SHELF_BANDS: Record<string, Record<string, string[]>> = {
  flagship: {
    "back-shelf": ["low", "reach", "eye", "high"],
    "right-shelf": ["low", "reach", "eye", "high"],
  },
  store: { "back-shelf": ["low", "reach", "eye", "high"] },
  "shop-in-shop": { "back-shelf": ["low", "reach", "eye"] },
};

const SHELF_SLOTS_PER_LEVEL: Record<string, Record<string, number>> = {
  flagship: { "back-shelf": 4, "right-shelf": 3 },
  store: { "back-shelf": 3 },
  "shop-in-shop": { "back-shelf": 2 },
};

const overlaps = (a: Rect, b: Rect): boolean =>
  a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;

const isWallFixture = (f: Fixture): boolean => f.zone.startsWith("wall-");

function frontEdgeDistance(format: StoreFormat, fixture: Fixture): number {
  return format.room.depthCm / 2 - fixtureFootprint(fixture).maxZ;
}

describe.each(formats)("format $id", (format) => {
  const slots = deriveSlots(format);
  const room = format.room;

  it("parses with the schema unchanged", () => {
    expect(StoreFormatSchema.parse(format)).toEqual(format);
  });

  it("has the planned slot count and band for every fixture", () => {
    for (const [fixtureId, [count, band]] of Object.entries(
      EXPECTED_SLOTS[format.id] ?? {},
    )) {
      const own = slots.filter((s) => s.fixtureId === fixtureId);
      expect(own, fixtureId).toHaveLength(count);
      expect(new Set(own.map((s) => s.band)), fixtureId).toEqual(
        new Set([band]),
      );
    }
  });

  it("has one row per shelf level with the planned bands", () => {
    for (const [fixtureId, bands] of Object.entries(
      SHELF_BANDS[format.id] ?? {},
    )) {
      const perLevel = SHELF_SLOTS_PER_LEVEL[format.id]?.[fixtureId];
      bands.forEach((band, level) => {
        const row = slots.filter(
          (s) => s.row === `${fixtureId}:${String(level)}`,
        );
        expect(row, `${fixtureId} level ${String(level)}`).toHaveLength(
          perLevel ?? -1,
        );
        expect(new Set(row.map((s) => s.band))).toEqual(new Set([band]));
      });
    }
    const fixtureIds = new Set(format.fixtures.map((f) => f.id));
    const covered = new Set([
      ...Object.keys(EXPECTED_SLOTS[format.id] ?? {}),
      ...Object.keys(SHELF_BANDS[format.id] ?? {}),
    ]);
    expect(covered).toEqual(fixtureIds);
  });

  it("keeps every fixture inside the room", () => {
    for (const fixture of format.fixtures) {
      const rect = fixtureFootprint(fixture);
      expect(rect.minX, fixture.id).toBeGreaterThanOrEqual(-room.widthCm / 2);
      expect(rect.maxX, fixture.id).toBeLessThanOrEqual(room.widthCm / 2);
      expect(rect.minZ, fixture.id).toBeGreaterThanOrEqual(-room.depthCm / 2);
      expect(rect.maxZ, fixture.id).toBeLessThanOrEqual(room.depthCm / 2);
    }
  });

  it("keeps wall fixtures within 40 cm of their wall, rotated to face the room", () => {
    const walls: Record<
      string,
      { rotationY: number; gap: (r: Rect) => number }
    > = {
      "wall-back": { rotationY: 0, gap: (r) => r.minZ + room.depthCm / 2 },
      "wall-left": { rotationY: 90, gap: (r) => r.minX + room.widthCm / 2 },
      "wall-right": { rotationY: -90, gap: (r) => room.widthCm / 2 - r.maxX },
    };
    for (const fixture of format.fixtures.filter(isWallFixture)) {
      const wall = walls[fixture.zone];
      expect(wall, fixture.id).toBeDefined();
      expect(fixture.rotationY, fixture.id).toBe(wall?.rotationY);
      const gap = wall?.gap(fixtureFootprint(fixture)) ?? Infinity;
      expect(gap, fixture.id).toBeGreaterThanOrEqual(0);
      expect(gap, fixture.id).toBeLessThanOrEqual(40);
    }
  });

  it("keeps window fixtures within 120 cm of the front wall, facing the street", () => {
    for (const fixture of format.fixtures.filter((f) => f.zone === "window")) {
      expect(
        frontEdgeDistance(format, fixture),
        fixture.id,
      ).toBeLessThanOrEqual(120);
      expect(
        frontEdgeDistance(format, fixture),
        fixture.id,
      ).toBeGreaterThanOrEqual(0);
      if (fixture.type === "mannequin") expect(fixture.rotationY).toBe(0);
    }
  });

  it("keeps entrance fixtures near the door, or near the open front", () => {
    const door = format.openings.find((o) => o.kind === "door");
    for (const fixture of format.fixtures.filter(
      (f) => f.zone === "entrance",
    )) {
      // Entrance fixtures face into the store from the front.
      expect(fixture.rotationY, fixture.id).toBe(180);
      if (door) {
        const doorX = -room.widthCm / 2 + door.offsetCm + door.widthCm / 2;
        const distance = Math.hypot(
          fixture.position.x - doorX,
          fixture.position.z - room.depthCm / 2,
        );
        expect(distance, fixture.id).toBeLessThanOrEqual(300);
      } else {
        expect(format.openWalls).toContain("front");
        expect(
          frontEdgeDistance(format, fixture),
          fixture.id,
        ).toBeLessThanOrEqual(150);
      }
    }
  });

  it("never overlaps fixtures, except rails sharing a double hang", () => {
    const { fixtures } = format;
    fixtures.forEach((a, i) => {
      fixtures.slice(i + 1).forEach((b) => {
        if (!overlaps(fixtureFootprint(a), fixtureFootprint(b))) return;
        expect([a.type, b.type], `${a.id} / ${b.id}`).toEqual(["rail", "rail"]);
        if (a.type !== "rail" || b.type !== "rail") return;
        expect(
          Math.abs(a.params.barHeightCm - b.params.barHeightCm),
          `${a.id} / ${b.id}`,
        ).toBeGreaterThanOrEqual(90);
      });
    });
  });

  it("keeps every slot inside the room", () => {
    for (const slot of slots) {
      expect(Math.abs(slot.position.x), slot.id).toBeLessThanOrEqual(
        room.widthCm / 2,
      );
      expect(Math.abs(slot.position.z), slot.id).toBeLessThanOrEqual(
        room.depthCm / 2,
      );
    }
  });

  it("places ceiling spots below the ceiling and inside the room", () => {
    expect(format.ceilingTrack.positions.length).toBeGreaterThan(0);
    for (const p of format.ceilingTrack.positions) {
      expect(p.y).toBe(room.heightCm - 5);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(room.widthCm / 2);
      expect(Math.abs(p.z)).toBeLessThanOrEqual(room.depthCm / 2);
    }
  });

  it("puts a spot 60 cm in front of every wall fixture run", () => {
    for (const fixture of format.fixtures.filter(isWallFixture)) {
      const { depthCm } = fixtureSize(fixture);
      const rect = fixtureFootprint(fixture);
      const frontEdge: Record<string, (p: { x: number; z: number }) => number> =
        {
          "wall-back": (p) => p.z - rect.maxZ,
          "wall-left": (p) => p.x - rect.maxX,
          "wall-right": (p) => rect.minX - p.x,
        };
      const distances = format.ceilingTrack.positions.map(
        (p) => frontEdge[fixture.zone]?.(p) ?? NaN,
      );
      expect(depthCm).toBeGreaterThan(0);
      expect(
        distances.some((d) => Math.abs(d - 60) < 0.01),
        fixture.id,
      ).toBe(true);
    }
  });
});

describe("zones present", () => {
  const zonesOf = (format: StoreFormat): Set<Zone> =>
    new Set(format.fixtures.map((f) => f.zone));

  it("flagship and store have all six zones", () => {
    expect(zonesOf(FORMATS.flagship)).toEqual(new Set(ZONES));
    expect(zonesOf(FORMATS.store)).toEqual(new Set(ZONES));
  });

  it("shop-in-shop has no window, wall-right or center", () => {
    const zones = zonesOf(FORMATS["shop-in-shop"]);
    expect(zones).toEqual(new Set(["entrance", "wall-back", "wall-left"]));
    expect(FORMATS["shop-in-shop"].openings).toEqual([]);
    expect(FORMATS["shop-in-shop"].openWalls).toEqual(["front", "right"]);
  });

  it("only the shop-in-shop leaves walls open", () => {
    expect(FORMATS.flagship.openWalls).toEqual([]);
    expect(FORMATS.store.openWalls).toEqual([]);
  });

  it("has one spot per 150 cm of wall run, plus two over the centre zone", () => {
    // Double hangs share spots; the shop-in-shop has no centre zone.
    expect(FORMATS.flagship.ceilingTrack.positions).toHaveLength(10 + 2);
    expect(FORMATS.store.ceilingTrack.positions).toHaveLength(5 + 2);
    expect(FORMATS["shop-in-shop"].ceilingTrack.positions).toHaveLength(3);
  });

  it("centres the two centre spots on the centre fixtures", () => {
    const centre = FORMATS.flagship.fixtures.filter((f) => f.zone === "center");
    const cx = centre.reduce((sum, f) => sum + f.position.x, 0) / centre.length;
    const cz = centre.reduce((sum, f) => sum + f.position.z, 0) / centre.length;
    const spots = FORMATS.flagship.ceilingTrack.positions;
    expect(spots).toContainEqual({ x: cx - 100, y: 395, z: cz });
    expect(spots).toContainEqual({ x: cx + 100, y: 395, z: cz });
  });

  it("describes the openings of the flagship and the store", () => {
    expect(FORMATS.flagship.openings.map((o) => o.kind)).toEqual([
      "window",
      "door",
      "window",
    ]);
    expect(FORMATS.store.openings.map((o) => o.kind)).toEqual([
      "window",
      "door",
    ]);
  });
});

describe("StoreFormatSchema consistency", () => {
  const messages = (input: unknown): string[] => {
    const result = StoreFormatSchema.safeParse(input);
    return result.success ? [] : result.error.issues.map((i) => i.message);
  };
  const base = FORMATS.store;

  it("rejects a duplicated fixture id", () => {
    const [first] = base.fixtures;
    if (!first) throw new Error("no fixture");
    expect(messages({ ...base, fixtures: [...base.fixtures, first] })).toEqual([
      `Fixture id "${first.id}" is used twice.`,
    ]);
  });

  it("rejects an opening that overruns its wall, measuring left/right by depth", () => {
    const opening = { kind: "window", heightCm: 100, widthCm: 100 };
    const room = { widthCm: 500, depthCm: 800, heightCm: 300 };
    const fits = (wall: string, offsetCm: number) =>
      messages({ ...base, room, openings: [{ ...opening, wall, offsetCm }] });
    expect(fits("front", 400)).toEqual([]);
    expect(fits("back", 401)).toHaveLength(1);
    expect(fits("left", 700)).toEqual([]);
    expect(fits("right", 701)).toEqual([
      "Opening 701..801 cm exceeds the right wall (800 cm).",
    ]);
  });

  it("rejects an id that is not a known format id", () => {
    expect(messages({ ...base, id: "kiosk" })).toHaveLength(1);
  });

  it("keys every format by its own id", () => {
    for (const [key, format] of Object.entries(FORMATS)) {
      expect(format.id).toBe(key);
    }
  });
});
