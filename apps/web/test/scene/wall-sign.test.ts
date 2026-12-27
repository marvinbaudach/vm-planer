import { FORMATS } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import {
  SIGN_TEXT,
  signLayout,
  type PlacedLetter,
  type Point,
} from "../../src/scene/room/sign-letters.ts";
import { signPlacement } from "../../src/scene/room/sign-placement.ts";
import { SIGN_MIN_CAP_HEIGHT_CM } from "../../src/scene/room/constants.ts";

const EPSILON = 1e-9;

function box(points: readonly Point[]) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

const placedBox = (letter: PlacedLetter) => {
  const local = box(letter.outer);
  return { ...local, minX: local.minX + letter.x, maxX: local.maxX + letter.x };
};

describe("signLayout", () => {
  it("spells TALVERN, seven letters in order", () => {
    expect(SIGN_TEXT).toBe("TALVERN");
    const { letters } = signLayout();
    expect(letters.map((letter) => letter.char).join("")).toBe("TALVERN");
    expect(letters.map((letter) => letter.x)).toEqual(
      [...letters.map((letter) => letter.x)].sort((a, b) => a - b),
    );
  });

  it("keeps every letter inside its box, one capital height tall", () => {
    for (const letter of signLayout().letters) {
      const { minX, maxX, minY, maxY } = box(letter.outer);
      expect(minX).toBeGreaterThanOrEqual(-EPSILON);
      expect(maxX).toBeLessThanOrEqual(letter.width + EPSILON);
      expect(minY).toBeCloseTo(0, 9);
      expect(maxY).toBeCloseTo(1, 9);
    }
  });

  it("leaves a gap between neighbours", () => {
    const boxes = signLayout().letters.map(placedBox);
    boxes.slice(1).forEach((next, index) => {
      expect((boxes[index]?.maxX ?? Infinity) + EPSILON).toBeLessThan(
        next.minX,
      );
    });
  });

  it("measures the whole sign from the first to the last letter", () => {
    const layout = signLayout();
    const boxes = layout.letters.map(placedBox);
    expect(boxes[0]?.minX).toBeCloseTo(0, 9);
    expect(boxes.at(-1)?.maxX).toBeCloseTo(layout.width, 9);
  });

  it("gives A and R a hole, inside the outline", () => {
    const layout = signLayout();
    for (const char of ["A", "R"]) {
      const letter = layout.letters.find((entry) => entry.char === char);
      expect(letter?.holes).toHaveLength(1);
      const outer = box(letter?.outer ?? []);
      const hole = box(letter?.holes[0] ?? []);
      expect(hole.minX).toBeGreaterThan(outer.minX);
      expect(hole.maxX).toBeLessThan(outer.maxX);
      expect(hole.minY).toBeGreaterThan(outer.minY);
      expect(hole.maxY).toBeLessThan(outer.maxY);
    }
    for (const char of ["T", "L", "V", "E", "N"]) {
      expect(
        layout.letters.find((entry) => entry.char === char)?.holes,
      ).toHaveLength(0);
    }
  });

  it("throws for a letter without an outline", () => {
    expect(() => signLayout("Q")).toThrow();
  });
});

describe("signPlacement", () => {
  const formats = Object.values(FORMATS);

  it("covers the three formats", () => {
    expect(formats).toHaveLength(3);
  });

  it("puts the sign on the back wall, centred and inside the room", () => {
    for (const format of formats) {
      const placement = signPlacement(format);
      expect(placement).toBeDefined();
      if (!placement) continue;
      const { widthCm, depthCm, heightCm } = format.room;
      const [x, y, z] = placement.position;
      expect(x).toBe(0);
      expect(z).toBeGreaterThan(-depthCm / 200);
      expect(z).toBeLessThan(-depthCm / 200 + 0.05);
      expect(placement.widthM * 100).toBeLessThan(widthCm);
      expect(y + placement.capHeightM).toBeLessThan(heightCm / 100);
      expect(placement.capHeightM * 100).toBeGreaterThanOrEqual(
        SIGN_MIN_CAP_HEIGHT_CM,
      );
    }
  });

  it("stands above everything at the back wall", () => {
    for (const format of formats) {
      const placement = signPlacement(format);
      const backZ = -format.room.depthCm / 2;
      const tops = format.fixtures
        .filter((fixture) => fixture.position.z < backZ + 60)
        .map((fixture) => {
          switch (fixture.type) {
            case "rail":
              return fixture.params.barHeightCm;
            case "wallShelf":
              return Math.max(...fixture.params.levelHeightsCm);
            case "table":
              return fixture.params.heightCm;
            case "mannequin":
              return 175;
          }
        });
      expect((placement?.position[1] ?? 0) * 100).toBeGreaterThan(
        Math.max(...tops),
      );
    }
  });

  it("leaves the sign out where the back wall is not built", () => {
    const format = Object.values(FORMATS)[0];
    if (!format) throw new Error("no format");
    expect(signPlacement({ ...format, openWalls: ["back"] })).toBeUndefined();
  });

  it("leaves the sign out when no band of the wall is free", () => {
    const format = Object.values(FORMATS)[0];
    if (!format) throw new Error("no format");
    const low = { ...format, room: { ...format.room, heightCm: 230 } };
    expect(signPlacement(low)).toBeUndefined();
  });

  it("keeps clear of an opening in the back wall", () => {
    const format = Object.values(FORMATS)[0];
    if (!format) throw new Error("no format");
    const withDoor = {
      ...format,
      fixtures: [],
      openings: [
        {
          wall: "back" as const,
          kind: "door" as const,
          offsetCm: format.room.widthCm / 2 - 50,
          widthCm: 100,
          heightCm: 250,
        },
      ],
    };
    const placement = signPlacement(withDoor);
    expect((placement?.position[1] ?? 0) * 100).toBeGreaterThan(250);
  });
});
