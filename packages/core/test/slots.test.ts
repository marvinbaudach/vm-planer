import { describe, expect, it } from "vitest";
import { rotateY } from "../src/geometry.ts";
import { deriveSlots } from "../src/slots.ts";
import {
  makeFormat,
  mannequin,
  rail,
  shelfIn,
  table,
  tableIn,
  wallShelf,
} from "./helpers/builders.ts";
import { FORMATS } from "../src/data/formats/index.ts";

describe("rail slot count", () => {
  const count = (lengthCm: number, spacingCm: number) =>
    deriveSlots(
      makeFormat([
        rail(
          { id: "r", zone: "wall-back", x: 0, z: 0, rotationY: 0 },
          { lengthCm, barHeightCm: 180, spacingCm },
        ),
      ]),
    ).length;

  it("is not cut short by floating-point division", () => {
    expect(0.3 / 0.1).toBeLessThan(3);
    expect(count(0.3, 0.1)).toBe(3);
    expect(count(2.4, 0.8)).toBe(3);
  });

  it("still floors when the length is not a whole multiple", () => {
    expect(count(29.9, 10)).toBe(2);
    expect(count(5, 10)).toBe(1);
  });
});

describe("rail slots", () => {
  const format = makeFormat([
    rail(
      { id: "r", zone: "wall-back", x: 10, z: 20, rotationY: 0 },
      { lengthCm: 225, barHeightCm: 180, spacingCm: 25 },
    ),
  ]);
  const slots = deriveSlots(format);

  it("has floor(length / spacing) hanging slots centred on the fixture", () => {
    expect(slots).toHaveLength(9);
    expect(slots.map((s) => s.position.x - 10)).toEqual([
      -100, -75, -50, -25, 0, 25, 50, 75, 100,
    ]);
  });

  it("anchors on the bar and uses the hanging reference height", () => {
    for (const slot of slots) {
      expect(slot).toMatchObject({
        kind: "hanging",
        band: "eye",
        referenceHeightCm: 135,
        row: "r:0",
        fixtureId: "r",
        zone: "wall-back",
      });
      expect(slot.position.y).toBe(180);
      expect(slot.position.z).toBe(20);
    }
    expect(slots.map((s) => s.id)).toEqual(
      Array.from({ length: 9 }, (_, i) => `r:0:${String(i)}`),
    );
  });

  it("has at least one slot, even on a very short rail", () => {
    const short = deriveSlots(
      makeFormat([
        rail(
          { id: "s", zone: "center", x: 0, z: 0, rotationY: 0 },
          { lengthCm: 10, barHeightCm: 180, spacingCm: 25 },
        ),
      ]),
    );
    expect(short).toHaveLength(1);
    expect(short[0]?.position.x).toBe(0);
  });
});

describe("wall shelf slots", () => {
  const format = makeFormat([
    wallShelf(
      { id: "s", zone: "wall-back", x: 0, z: 0, rotationY: 0 },
      { widthCm: 160, levelHeightsCm: [165, 40, 125, 80], slotsPerLevel: 4 },
    ),
  ]);
  const slots = deriveSlots(format);

  it("creates one row per level, sorted ascending", () => {
    expect(new Set(slots.map((s) => s.row))).toEqual(
      new Set(["s:0", "s:1", "s:2", "s:3"]),
    );
    expect(
      slots.filter((s) => s.row === "s:0").every((s) => s.position.y === 40),
    ).toBe(true);
    expect(
      slots.filter((s) => s.row === "s:3").every((s) => s.position.y === 165),
    ).toBe(true);
  });

  it("maps levels 40 / 80 / 125 / 165 to low / reach / eye / high", () => {
    const bandOfRow = (row: string) => slots.find((s) => s.row === row)?.band;
    expect([0, 1, 2, 3].map((i) => bandOfRow(`s:${String(i)}`))).toEqual([
      "low",
      "reach",
      "eye",
      "high",
    ]);
  });

  it("spreads slots evenly across the width", () => {
    const row = slots.filter((s) => s.row === "s:0");
    expect(row.map((s) => s.position.x)).toEqual([-60, -20, 20, 60]);
    expect(row.every((s) => s.kind === "folded")).toBe(true);
    expect(row.map((s) => s.id)).toEqual(["s:0:0", "s:0:1", "s:0:2", "s:0:3"]);
  });
});

describe("table and mannequin slots", () => {
  it("spreads table slots across the width, on the surface", () => {
    const slots = deriveSlots(makeFormat([tableIn("t", "center", 4)]));
    expect(slots.map((s) => s.position.x)).toEqual([-60, -20, 20, 60]);
    expect(slots.every((s) => s.position.y === 80 && s.band === "reach")).toBe(
      true,
    );
    expect(slots.every((s) => s.row === "t:0" && s.kind === "folded")).toBe(
      true,
    );
  });

  it("puts a plinth table in the low band", () => {
    const [slot] = deriveSlots(
      makeFormat([
        table(
          { id: "p", zone: "window", x: 0, z: 0, rotationY: 0 },
          { widthCm: 120, depthCm: 60, heightCm: 45, slots: 1 },
        ),
      ]),
    );
    expect(slot?.band).toBe("low");
    expect(slot?.referenceHeightCm).toBe(55);
  });

  it("gives a mannequin one slot on the floor at its origin", () => {
    const slots = deriveSlots(
      makeFormat([
        mannequin({ id: "m", zone: "window", x: 30, z: 40, rotationY: 0 }),
      ]),
    );
    expect(slots).toEqual([
      {
        id: "m:0:0",
        fixtureId: "m",
        zone: "window",
        band: "eye",
        row: "m:0",
        order: 0,
        kind: "mannequin",
        position: { x: 30, y: 0, z: 40 },
        referenceHeightCm: 140,
      },
    ]);
  });
});

describe("order runs left to right as seen from the shop floor", () => {
  it.each([0, 90, -90, 180])("at rotation %s degrees", (rotationY) => {
    const slots = deriveSlots(
      makeFormat([
        rail(
          { id: "r", zone: "center", x: 0, z: 0, rotationY },
          { lengthCm: 100, barHeightCm: 180, spacingCm: 25 },
        ),
      ]),
    );
    // The shopper stands in front of the fixture (local +Z) and looks at it.
    const front = rotateY(0, 1, rotationY);
    const right = { x: front.z, z: -front.x };
    for (let i = 1; i < slots.length; i += 1) {
      const a = slots[i - 1];
      const b = slots[i];
      if (!a || !b) throw new Error("missing slot");
      const along =
        (b.position.x - a.position.x) * right.x +
        (b.position.z - a.position.z) * right.z;
      expect(along).toBeCloseTo(25, 5);
    }
  });

  it("places slots of a rotated rail on the rotated axis", () => {
    const slots = deriveSlots(
      makeFormat([
        rail(
          { id: "r", zone: "wall-left", x: -400, z: 0, rotationY: 90 },
          { lengthCm: 100, barHeightCm: 180, spacingCm: 25 },
        ),
      ]),
    );
    expect(slots.map((s) => s.position.x)).toEqual([-400, -400, -400, -400]);
    expect(slots.map((s) => s.position.z)).toEqual([37.5, 12.5, -12.5, -37.5]);
  });
});

describe("slot ordering and ids", () => {
  it("sorts by fixture id, row, then order, by code unit", () => {
    const slots = deriveSlots(
      makeFormat([
        tableIn("b", "center", 2),
        tableIn("B", "center", 2),
        shelfIn("a", "wall-back", [40, 125]),
      ]),
    );
    expect(slots.map((s) => s.id)).toEqual([
      "B:0:0",
      "B:0:1",
      "a:0:0",
      "a:0:1",
      "a:1:0",
      "a:1:1",
      "b:0:0",
      "b:0:1",
    ]);
  });

  it("orders numerically within a row", () => {
    const slots = deriveSlots(makeFormat([tableIn("t", "center", 12)]));
    expect(slots.map((s) => s.order)).toEqual(
      Array.from({ length: 12 }, (_, i) => i),
    );
  });

  it.each(Object.values(FORMATS))("slot ids are unique in $id", (format) => {
    const ids = deriveSlots(format).map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("does not mutate the format", () => {
    const format = makeFormat([tableIn("t", "center", 3)]);
    const before = JSON.stringify(format);
    deriveSlots(format);
    expect(JSON.stringify(format)).toBe(before);
  });
});
