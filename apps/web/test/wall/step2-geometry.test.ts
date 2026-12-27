import {
  MANNEQUIN_HEAD_SLOT,
  TABLE_BODY_FROM,
  createFixture,
  setDepth,
  type Fixture,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import {
  FIXTURE_HEIGHT,
  bodyParts,
  fixtureBox,
  markIn,
  placementMarks,
  placeBoxes,
  slotBoxes,
  stackLevel,
  type Box,
} from "../../src/wall/step2/geometry.ts";

const make = (
  type: Fixture["type"],
  x = 0.2,
  width = 0.3,
  depth: Fixture["depth"] = "wall",
): Fixture =>
  setDepth(createFixture({ id: "f", type, origin: "added", x, width }), depth);

/** A mannequin built by hand, so its slot count does not depend on what `createFixture` makes. */
const mannequinOf = (slotCount: 2 | 3): Fixture => ({
  id: "m",
  type: "mannequin",
  origin: "added",
  x: 0.2,
  width: 0.1,
  depth: "wall",
  columns: 1,
  rows: slotCount,
  slots: Array.from({ length: slotCount }, () => null),
});

const EMPTY_BOX: Box = { left: 0, top: 0, width: 0, height: 0 };
const right = (box: Box): number => box.left + box.width;
const bottom = (box: Box): number => box.top + box.height;

describe("fixtureBox", () => {
  it("stands on the bottom edge of the region at the height of its type", () => {
    expect(FIXTURE_HEIGHT).toEqual({
      rail: 0.47,
      table: 0.29,
      shelf: 0.45,
      mannequin: 0.47,
      cabinet: 0.41,
    });
    const box = fixtureBox(make("rail"));
    expect(box.left).toBe(0.2);
    expect(box.width).toBe(0.3);
    expect(box.height).toBe(0.47);
    expect(bottom(box)).toBeCloseTo(1, 12);
  });

  it("draws a fixture in front 1.12 times as large around its bottom centre, standing on the region's bottom edge", () => {
    const box = fixtureBox(make("shelf", 0.5, 0.2, "front"));
    expect(box.width).toBeCloseTo(0.224, 12);
    expect(box.height).toBeCloseTo(0.504, 12);
    expect(box.left + box.width / 2).toBeCloseTo(0.6, 12);
    expect(bottom(box)).toBeCloseTo(1, 12);
  });
});

describe("fixtureBox with a box of its own", () => {
  const boxed = (
    type: Fixture["type"],
    origin: Fixture["origin"],
    depth: Fixture["depth"],
  ): Fixture => ({
    ...createFixture({ id: "f", type, origin, x: 0.2, width: 0.3, depth }),
    y: 0.25,
    height: 0.5,
  });

  it("is as it is without a box, so today's drawing stays", () => {
    const rail = make("rail");
    expect(rail).not.toHaveProperty("y");
    expect(fixtureBox(rail)).toEqual({
      left: 0.2,
      top: 1 - 0.47,
      width: 0.3,
      height: 0.47,
    });
  });

  it("puts a registered rail where its box says", () => {
    expect(fixtureBox(boxed("rail", "detected", "wall"))).toEqual({
      left: 0.2,
      top: 0.25,
      width: 0.3,
      height: 0.5,
    });
  });

  it("neither scales nor drops a registered fixture in front", () => {
    const registered = boxed("table", "detected", "front");
    expect(fixtureBox(registered)).toEqual(
      fixtureBox({ ...registered, depth: "wall" }),
    );
    expect(fixtureBox(registered).height).toBe(0.5);
  });

  it("scales an added fixture in front around its bottom centre and drops it", () => {
    const box = fixtureBox(boxed("mannequin", "added", "front"));
    expect(box.width).toBeCloseTo(0.336, 12);
    expect(box.height).toBeCloseTo(0.56, 12);
    expect(box.left + box.width / 2).toBeCloseTo(0.35, 12);
    expect(bottom(box)).toBeCloseTo(0.75 + 0.09, 12);
  });

  it("keeps an added fixture at the wall as its box says", () => {
    expect(fixtureBox(boxed("mannequin", "added", "wall"))).toMatchObject({
      top: 0.25,
      height: 0.5,
    });
  });
});

describe("stackLevel", () => {
  it("puts the wall below the front and the selected one above both", () => {
    expect(stackLevel("wall", false)).toBeLessThan(stackLevel("front", false));
    expect(stackLevel("front", false)).toBeLessThan(stackLevel("wall", true));
    expect(stackLevel("wall", true)).toBe(stackLevel("front", true));
  });

  it("puts the reached fixture above the selected one, whichever depth", () => {
    expect(stackLevel("wall", false, true)).toBeGreaterThan(
      stackLevel("front", true),
    );
    expect(stackLevel("front", false, true)).toBeGreaterThan(
      stackLevel("wall", true),
    );
    expect(stackLevel("wall", true, true)).toBe(
      stackLevel("front", false, true),
    );
  });
});

describe("slotBoxes", () => {
  it("gives the four slots of a rail the same size between 0.05 and 0.95 without overlap", () => {
    const slots = slotBoxes(make("rail"));
    expect(slots).toHaveLength(4);
    const [first, ...rest] = slots;
    if (first === undefined) {
      throw new Error("no slots");
    }
    expect(first.left).toBeGreaterThanOrEqual(0.05);
    expect(right(slots[3] ?? first)).toBeLessThanOrEqual(0.95);
    for (const slot of rest) {
      expect(slot.width).toBeCloseTo(first.width, 12);
      expect(slot.top).toBe(0.02);
      expect(slot.height).toBe(0.65);
    }
    for (let i = 1; i < slots.length; i += 1) {
      const before = slots[i - 1];
      const slot = slots[i];
      if (before === undefined || slot === undefined) {
        throw new Error("no slot");
      }
      expect(slot.left).toBeGreaterThan(right(before));
    }
    expect(first.width).toBeCloseTo(0.2025, 12);
    expect(first.left).toBeCloseTo(0.06125, 12);
  });

  it("takes 0.9 of each cell of a six-column rail", () => {
    const slots = slotBoxes(
      setDepth(
        {
          ...make("rail"),
          columns: 6,
          slots: Array.from({ length: 6 }, () => null),
        },
        "wall",
      ),
    );
    expect(slots).toHaveLength(6);
    expect(slots[0]?.width).toBeCloseTo(0.135, 12);
  });

  it("stands the slots of a table on the top: they end where the table body starts", () => {
    const slots = slotBoxes(make("table"));
    expect(slots).toHaveLength(3);
    for (const slot of slots) {
      expect(slot.top).toBe(0);
      expect(bottom(slot)).toBe(TABLE_BODY_FROM);
    }
  });

  it("gives a shelf three rows in index order, row 2 under row 1", () => {
    const slots = slotBoxes(make("shelf"));
    expect(slots).toHaveLength(6);
    expect(slots[0]?.top).toBeCloseTo(0.03, 12);
    expect(slots[2]?.top).toBeCloseTo(1 / 3 + 0.03, 12);
    expect(slots[4]?.top).toBeCloseTo(2 / 3 + 0.03, 12);
    for (const slot of slots) {
      expect(slot.height).toBe(0.29);
    }
    // Index 2 is row 2, column 1: under index 0, in the same cell.
    expect(slots[2]?.left).toBeCloseTo(slots[0]?.left ?? Number.NaN, 12);
    expect(slots[1]?.left).toBeGreaterThan(right(slots[0] ?? EMPTY_BOX));
  });

  it("gives a mannequin a rounded top slot over the torso and a bottom slot from the waist to the ankles", () => {
    const boxes = slotBoxes(mannequinOf(2));
    const [top, lower, ...none] = boxes;
    expect(none).toHaveLength(0);
    expect(top).toEqual({
      left: expect.closeTo(0.03, 12) as number,
      top: 0.133,
      width: 0.94,
      height: expect.closeTo(0.33, 12) as number,
      roundedTop: true,
    });
    expect(lower?.roundedTop).toBe(false);
    expect(lower?.width).toBe(0.86);
    expect(lower?.left).toBeCloseTo(0.07, 12);
    expect(lower?.top).toBe(0.455);
    expect(bottom(lower ?? EMPTY_BOX)).toBeCloseTo(0.95, 12);
  });

  it("gives a woman's mannequin narrower worn-piece boxes, centred, on the same vertical extents", () => {
    const [manTop, manLower, manHead] = slotBoxes(mannequinOf(3), "man");
    const [top, lower, head] = slotBoxes(mannequinOf(3), "woman");
    expect(slotBoxes(mannequinOf(3))).toEqual(slotBoxes(mannequinOf(3), "man"));
    expect(top?.width).toBeLessThan(manTop?.width ?? Number.NaN);
    expect(lower?.width).toBeLessThan(manLower?.width ?? Number.NaN);
    for (const [box, other] of [
      [top, manTop],
      [lower, manLower],
    ] as const) {
      expect(box?.top).toBe(other?.top);
      expect(box?.height).toBe(other?.height);
      expect((box?.left ?? 0) + (box?.width ?? 0) / 2).toBeCloseTo(0.5, 12);
    }
    // Inside her shoulders-and-hands and hips (x 18..82 and 28..72 of the view box).
    expect(top?.left).toBeGreaterThanOrEqual(0.18);
    expect(right(top ?? EMPTY_BOX)).toBeLessThanOrEqual(0.82 + 1e-9);
    expect(lower?.left).toBeGreaterThanOrEqual(0.25);
    expect(right(lower ?? EMPTY_BOX)).toBeLessThanOrEqual(0.75 + 1e-9);
    expect(head).toEqual(manHead);
  });

  it("gives only a mannequin figure-dependent boxes", () => {
    expect(slotBoxes(make("rail"), "woman")).toEqual(slotBoxes(make("rail")));
    expect(placeBoxes(mannequinOf(2), "woman")).toEqual(
      slotBoxes(mannequinOf(2), "woman"),
    );
  });

  it("gives a three-slot mannequin the same two boxes and a third for the head", () => {
    const [top, lower, head, ...none] = slotBoxes(mannequinOf(3));
    expect(none).toHaveLength(0);
    expect([top, lower]).toEqual(slotBoxes(mannequinOf(2)));
    expect(MANNEQUIN_HEAD_SLOT).toBe(2);
    expect(head?.roundedTop).toBe(true);
    expect(head?.top).toBe(0);
    expect(head?.width).toBe(0.6);
    expect(head?.height).toBe(0.095);
    // Inside the fixture's box, centred, and ending above the top slot's upper edge.
    expect(head?.left).toBeGreaterThanOrEqual(0);
    expect(right(head ?? EMPTY_BOX)).toBeLessThanOrEqual(1);
    expect((head?.left ?? 0) + (head?.width ?? 0) / 2).toBeCloseTo(0.5, 12);
    expect(bottom(head ?? EMPTY_BOX)).toBeLessThan(top?.top ?? Number.NaN);
  });

  it("starts the mannequin's bottom slot just inside the top slot's lower edge", () => {
    const [top, lower] = slotBoxes(make("mannequin"));
    const overlap = bottom(top ?? EMPTY_BOX) - (lower?.top ?? Number.NaN);
    expect(overlap).toBeGreaterThan(0);
    expect(overlap).toBeLessThan(0.02);
  });

  it("gives a cabinet none", () => {
    expect(slotBoxes(make("cabinet", 0, 0.14))).toEqual([]);
  });
});

describe("placeBoxes", () => {
  const withPlacement = (placement: Fixture["slots"][number]): Fixture => ({
    ...make("table"),
    slots: [placement, null, null],
  });

  it("sizes an empty table place to one folded piece and keeps its bottom and width", () => {
    const fixture = make("table");
    const [slot] = slotBoxes(fixture);
    const [place] = placeBoxes(fixture);
    expect(place?.height).toBeCloseTo((slot?.height ?? 0) * 0.19, 12);
    expect(bottom(place ?? EMPTY_BOX)).toBe(TABLE_BODY_FROM);
    expect(place).toMatchObject({
      left: slot?.left,
      width: slot?.width,
      roundedTop: false,
    });
  });

  it.each([
    ["flat", 1, 0.19],
    ["folded_single", 1, 0.19],
    ["folded_stack", 2, 0.266],
    ["folded_stack", 3, 0.407],
    ["folded_stack", 6, 0.83],
  ] as const)(
    "uses the visible height of %s quantity %i",
    (display, quantity, share) => {
      const [place] = placeBoxes(
        withPlacement({ productId: "boss-suede-jacket", display, quantity }),
      );
      expect(place?.height).toBeCloseTo(TABLE_BODY_FROM * share, 3);
    },
  );

  it("gives a standing accessory on a table the full slot as its place", () => {
    const fixture = withPlacement({
      productId: "boss-test-bag",
      display: "standing",
      quantity: 1,
    });
    const [slot] = slotBoxes(fixture);
    const [place] = placeBoxes(fixture);
    expect(place).toEqual(slot);
  });

  it.each(["shelf", "rail", "mannequin"] as const)(
    "leaves %s boxes unchanged",
    (type) => {
      const fixture = make(type);
      expect(placeBoxes(fixture)).toEqual(slotBoxes(fixture));
    },
  );
});

describe("markIn", () => {
  it("maps a parcel to the bottom of its table place", () => {
    const fixture = withPlacementForMark({
      productId: "boss-suede-jacket",
      display: "folded_stack",
      quantity: 3,
    });
    const slot = slotBoxes(fixture)[0];
    const place = placeBoxes(fixture)[0];
    const placement = fixture.slots[0];
    if (slot === undefined || place === undefined || placement == null)
      throw new Error("missing geometry");
    const mark = placementMarks(placement)[0];
    if (mark === undefined) throw new Error("missing mark");
    const placed = markIn(place, slot, mark);
    expect(bottom(placed)).toBeCloseTo(1, 12);
  });

  it("fills an empty table place with a single-piece ghost", () => {
    const fixture = make("table");
    const slot = slotBoxes(fixture)[0];
    const place = placeBoxes(fixture)[0];
    const [mark] = placementMarks({
      productId: "boss-suede-jacket",
      display: "folded_single",
      quantity: 1,
    });
    if (slot === undefined || place === undefined || mark === undefined)
      throw new Error("missing geometry");
    const ghost = markIn(place, slot, mark);
    expect(ghost.top).toBeCloseTo(0, 12);
    expect(ghost.height).toBeCloseTo(1, 12);
  });
});

function withPlacementForMark(
  placement: NonNullable<Fixture["slots"][number]>,
): Fixture {
  return { ...make("table"), slots: [placement, null, null] };
}

describe("bodyParts", () => {
  it("draws a rail as a bar on top and a post on each side down to the floor", () => {
    const parts = bodyParts("rail");
    expect(parts).toHaveLength(3);
    expect(parts[0]?.box).toEqual({ left: 0, top: 0, width: 1, height: 0.02 });
    for (const post of parts.slice(1)) {
      expect(bottom(post.box)).toBe(1);
    }
  });

  it("draws a table top from 0.47 to 0.51 and two legs set in 0.06", () => {
    const [top, ...legs] = bodyParts("table");
    expect(top?.box.top).toBe(0.47);
    expect(bottom(top?.box ?? EMPTY_BOX)).toBeCloseTo(0.51, 12);
    expect(legs).toHaveLength(2);
    expect(legs[0]?.box.left).toBe(0.06);
    expect(right(legs[1]?.box ?? EMPTY_BOX)).toBeCloseTo(0.94, 12);
    for (const leg of legs) {
      expect(leg.box.top).toBe(0.51);
      expect(bottom(leg.box)).toBeCloseTo(1, 12);
    }
  });

  it("draws a shelf as a frame with a board at the bottom of each third", () => {
    const [frame, ...boards] = bodyParts("shelf");
    expect(frame?.shape).toBe("frame");
    expect(boards.map((board) => bottom(board.box))).toEqual([
      expect.closeTo(1 / 3, 12) as number,
      expect.closeTo(2 / 3, 12) as number,
      expect.closeTo(1, 12) as number,
    ]);
  });

  it("draws a mannequin with a round head, a pole from 0.87 to 0.97 and a base 0.63 wide", () => {
    const [head, pole, base] = bodyParts("mannequin");
    expect(head?.shape).toBe("ellipse");
    expect(head?.box.top).toBe(0);
    expect(head?.box.height).toBe(0.1);
    expect(head?.box.left).toBeCloseTo((1 - (head?.box.width ?? 0)) / 2, 12);
    expect(pole?.box.top).toBe(0.87);
    expect(bottom(pole?.box ?? EMPTY_BOX)).toBeCloseTo(0.97, 12);
    expect(base?.box.width).toBe(0.63);
    expect(base?.box.top).toBe(0.97);
    expect(bottom(base?.box ?? EMPTY_BOX)).toBeCloseTo(1, 12);
  });

  it("draws a cabinet as a frame split by a centre line", () => {
    const [frame, line] = bodyParts("cabinet");
    expect(frame?.shape).toBe("frame");
    expect((line?.box.left ?? 0) + (line?.box.width ?? 0) / 2).toBeCloseTo(
      0.5,
      12,
    );
  });
});

describe("placementMarks", () => {
  const marks = (
    display:
      "hanging_front" | "hanging_side" | "folded_single" | "flat" | "worn",
  ): readonly Box[] =>
    placementMarks({ productId: "boss-suede-jacket", display, quantity: 1 });

  it("hangs one bar from the top, centred", () => {
    for (const display of ["hanging_front", "hanging_side"] as const) {
      const [mark, ...rest] = marks(display);
      expect(rest).toHaveLength(0);
      expect(mark?.top).toBe(0);
      expect(mark?.height).toBe(0.87);
      expect((mark?.left ?? 0) + (mark?.width ?? 0) / 2).toBeCloseTo(0.5, 12);
    }
  });

  it("stands a folded single and a flat piece on the bottom", () => {
    const [single] = marks("folded_single");
    expect(single?.width).toBe(0.79);
    expect(single?.height).toBe(0.19);
    expect(bottom(single ?? EMPTY_BOX)).toBeCloseTo(1, 12);
    const [flat] = marks("flat");
    expect(flat?.width).toBe(0.96);
    expect(flat?.height).toBe(0.08);
    expect(flat?.left).toBeCloseTo(0.02, 12);
    expect(bottom(flat ?? EMPTY_BOX)).toBeCloseTo(1, 12);
  });

  it("has no marks for a worn piece", () => {
    expect(marks("worn")).toEqual([]);
  });

  it("stacks as many bars from the bottom as the quantity says", () => {
    const stack = (quantity: number): readonly Box[] =>
      placementMarks({
        productId: "boss-knit-polo",
        display: "folded_stack",
        quantity,
      });
    const three = stack(3);
    expect(three).toHaveLength(3);
    expect(bottom(three[0] ?? EMPTY_BOX)).toBeCloseTo(1, 12);
    expect(three[0]?.height).toBe(0.125);
    expect(three[0]?.width).toBe(0.79);
    expect((three[0]?.top ?? 0) - bottom(three[1] ?? EMPTY_BOX)).toBeCloseTo(
      0.016,
      12,
    );
  });

  it("fits a stack of 6 in its slot", () => {
    const six = placementMarks({
      productId: "boss-knit-polo",
      display: "folded_stack",
      quantity: 6,
    });
    expect(six).toHaveLength(6);
    expect(six[5]?.top).toBeCloseTo(1 - 6 * 0.125 - 5 * 0.016, 12);
    expect(six[5]?.top).toBeCloseTo(0.17, 12);
    for (const mark of six) {
      expect(mark.top).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("placementMarks of a hanging group", () => {
  const group = (
    display: "hanging_front" | "hanging_side",
    quantity: number,
  ): readonly Box[] =>
    placementMarks({ productId: "boss-suede-jacket", display, quantity });

  it("returns one mark per piece, the leftmost last so it paints on top", () => {
    for (const display of ["hanging_front", "hanging_side"] as const) {
      for (const n of [2, 3, 6]) {
        const marks = group(display, n);
        expect(marks).toHaveLength(n);
        marks.forEach((mark, index) => {
          expect(mark.top).toBe(0);
          expect(mark.height).toBe(0.87);
          if (index > 0) {
            expect(mark.left).toBeLessThan(marks[index - 1]?.left ?? Infinity);
          }
        });
      }
    }
  });

  it("keeps the marks of every quantity inside the slot", () => {
    for (const display of ["hanging_front", "hanging_side"] as const) {
      for (const n of [1, 2, 3, 4, 5, 6]) {
        for (const mark of group(display, n)) {
          expect(mark.left).toBeGreaterThanOrEqual(-1e-12);
          expect(mark.left + mark.width).toBeLessThanOrEqual(1 + 1e-12);
        }
      }
    }
  });
});
