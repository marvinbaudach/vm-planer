import {
  createFixture,
  placeProduct,
  sketchBoxOf,
  setDepth,
  setDisplay,
  type Figure,
  type Fixture,
  type Region,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { fixtureBox, slotBoxes } from "../../src/wall/step2/geometry.ts";
import {
  HANGING_FILL,
  HOOK_LENGTH,
  SKETCH_LONG_SIDE,
  imageUrlsOf,
  planSketch,
  sketchSize,
  type DrawOp,
  type Rect,
} from "../../src/wall/step3/sketch-layout.ts";
import {
  FIGURE_PATHS,
  FIGURE_VIEW,
} from "../../src/wall/step3/sketch-bodies.ts";
import {
  FIGURE,
  FIGURE_EDGE,
  METAL,
  WHITE,
} from "../../src/wall/step3/sketch-ops.ts";
import { PARCEL_CROP } from "../../src/wall/step3/sketch-ware.ts";
import { COLLECTION } from "./test-collection.ts";

const REGION: Region = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };
const PHOTO = { width: 2000, height: 1000 };

const product = (id: string) => {
  const found = COLLECTION.find((item) => item.id === id);
  if (found === undefined) {
    throw new Error(`the collection has no ${id}`);
  }
  return found;
};

const rail = (x = 0.1, width = 0.28, origin: Fixture["origin"] = "added") =>
  createFixture({ id: "rail", type: "rail", origin, x, width });

const plan = (fixtures: readonly Fixture[]): ReturnType<typeof planSketch> =>
  planSketch({
    region: REGION,
    photo: PHOTO,
    fixtures,
    products: COLLECTION,
  });

type Image = Extract<DrawOp, { kind: "image" }>;
const images = (ops: readonly DrawOp[]): Image[] =>
  ops.filter((op) => op.kind === "image");

/** A slot's rectangle in the sketch's pixels, from the geometry of step 2. */
function slotRect(fixture: Fixture, index: number): Rect {
  const { size } = plan([]);
  const box = fixtureBox(fixture);
  const slot = slotBoxes(fixture)[index];
  if (slot === undefined) {
    throw new Error("no such slot");
  }
  return {
    x: (box.left + slot.left * box.width) * size.width,
    y: (box.top + slot.top * box.height) * size.height,
    width: slot.width * box.width * size.width,
    height: slot.height * box.height * size.height,
  };
}

/**
 * Hangs one piece per section. These tests are about the geometry of a single piece, which the
 * layout draws for any quantity; a section holds at least two in the app, so the quantity is set
 * to 1 here. The staggered groups are in `step3-sketch-hanging-group.test.ts`.
 */
const hung = (
  base: Fixture,
  slots: readonly number[],
  id = "boss-suede-jacket",
): Fixture => {
  const placed = slots.reduce(
    (fixture, slot) => placeProduct(fixture, slot, id),
    base,
  );
  return {
    ...placed,
    slots: placed.slots.map((slot) =>
      slot === null ? null : { ...slot, quantity: 1 },
    ),
  };
};

describe("sketchSize", () => {
  it("makes the longer side 1024 px and keeps the region's pixel ratio", () => {
    // 0.5 * 2000 = 1000 px wide, 0.6 * 1000 = 600 px high.
    expect(sketchSize(REGION, PHOTO)).toEqual({
      width: SKETCH_LONG_SIDE,
      height: 614,
    });
  });

  it("takes the photo's ratio into account, not the region's fractions", () => {
    const tall = { x: 0, y: 0, width: 0.3, height: 0.9 };
    // 600 px by 900 px: the height is the longer side.
    expect(sketchSize(tall, PHOTO)).toEqual({ width: 683, height: 1024 });
  });

  it("keeps a sliver at least one pixel wide", () => {
    const sliver = { x: 0, y: 0, width: 0.0001, height: 1 };
    expect(sketchSize(sliver, PHOTO).width).toBe(1);
  });
});

describe("planSketch", () => {
  it("lays the sketch over the region's pixels of the photo", () => {
    expect(plan([]).crop).toEqual({ x: 400, y: 100, width: 1000, height: 600 });
    expect(plan([]).ops).toEqual([]);
  });

  it("draws no body for a fixture that is in the photo, with or without its box", () => {
    const bare = rail(0.1, 0.28, "detected");
    expect(plan([bare]).ops).toEqual([]);
    expect(plan([{ ...bare, y: 0.2, height: 0.5 }]).ops).toEqual([]);
    const shelf = createFixture({
      id: "s",
      type: "shelf",
      origin: "detected",
      x: 0.1,
      width: 0.2,
    });
    expect(plan([shelf]).ops).toEqual([]);
  });

  it("still draws the pieces on a fixture that is in the photo", () => {
    const placed = hung(rail(0.1, 0.28, "detected"), [0]);
    expect(images(plan([placed]).ops)).toHaveLength(1);
  });

  it("draws a table, a rail, a cabinet and a mannequin the user added with a shadow", () => {
    for (const type of ["table", "rail", "mannequin", "cabinet"] as const) {
      const added = createFixture({
        id: "f",
        type,
        origin: "added",
        x: 0.1,
        width: 0.2,
      });
      const ops = plan([added]).ops;
      expect(ops[0]?.kind).toBe("shadow");
      expect(ops.length).toBeGreaterThan(1);
    }
  });

  it("draws an added rail as a bar, two posts and their feet, in dark metal", () => {
    const ops = plan([rail()]).ops.filter((op) => op.kind === "box");
    expect(ops).toHaveLength(5);
    expect(ops.every((op) => op.fill === METAL)).toBe(true);
  });

  it("draws an added table as a white slab on two side panels", () => {
    const table = createFixture({
      id: "t",
      type: "table",
      origin: "added",
      x: 0.1,
      width: 0.3,
    });
    const boxes = plan([table]).ops.filter((op) => op.kind === "box");
    expect(boxes).toHaveLength(3);
    expect(boxes.every((op) => op.fill === WHITE)).toBe(true);
    const [slab, left, right] = boxes;
    expect(slab?.rect.width).toBeGreaterThan(left?.rect.width ?? 0);
    expect(left?.rect.y).toBeGreaterThan(slab?.rect.y ?? 0);
    expect(right?.rect.x).toBeGreaterThan(left?.rect.x ?? 0);
  });

  it("draws an added shelf as three boards and puts no fill over the wall", () => {
    const shelf = createFixture({
      id: "s",
      type: "shelf",
      origin: "added",
      x: 0.1,
      width: 0.2,
    });
    const boxes = plan([shelf]).ops.filter((op) => op.kind === "box");
    expect(boxes).toHaveLength(3);
    const area = fixtureBox(shelf);
    const { size } = plan([]);
    for (const board of boxes) {
      expect(board.rect.height).toBeLessThan(0.1 * area.height * size.height);
    }
    const covered = boxes.reduce(
      (sum, op) => sum + op.rect.width * op.rect.height,
      0,
    );
    expect(covered).toBeLessThan(
      0.1 * area.width * size.width * area.height * size.height,
    );
  });

  it("draws an added mannequin as a figure on a base, then its two garments without boxes", () => {
    const mannequin = createFixture({
      id: "m",
      type: "mannequin",
      origin: "added",
      x: 0.5,
      width: 0.1,
    });
    const dressed = setDisplay(
      setDisplay(
        placeProduct(
          placeProduct(mannequin, 0, "boss-knit-polo"),
          1,
          "boss-trousers",
        ),
        0,
        "worn",
      ),
      1,
      "worn",
    );
    const kinds = plan([dressed]).ops.map((op) => op.kind);
    expect(kinds).toEqual(["shadow", "path", "box", "image", "image"]);
    const ops = plan([dressed]).ops;
    expect(ops[1]).toMatchObject({ kind: "path", fill: FIGURE });
    expect(ops[2]).toMatchObject({ kind: "box", fill: METAL });
    for (const worn of images(ops)) {
      expect(worn.cutout).toBe(true);
      expect(worn.opaque).toBe(false);
      expect(worn.fit.fit).toBe("contain");
      expect(worn.crop).toBeNull();
    }
    expect(images(ops).map((op) => op.url)).toEqual([
      product("boss-knit-polo").imageUrl,
      product("boss-trousers").imageUrl,
    ]);
  });

  it("draws the mannequin's figure by the brand, both with a contour, the default brand's without one named", () => {
    const mannequin = createFixture({
      id: "m",
      type: "mannequin",
      origin: "added",
      x: 0.5,
      width: 0.1,
    });
    const figureOf = (figure?: Figure) =>
      planSketch({
        region: REGION,
        photo: PHOTO,
        fixtures: [mannequin],
        products: COLLECTION,
        ...(figure === undefined ? {} : { figure }),
      }).ops.find((op) => op.kind === "path");
    const man = figureOf("man");
    const woman = figureOf("woman");
    const edge = { color: FIGURE_EDGE, width: 1.5 };
    expect(man).toMatchObject({ d: FIGURE_PATHS.man, edge });
    expect(woman).toMatchObject({ d: FIGURE_PATHS.woman, edge });
    expect(FIGURE_PATHS.man).not.toBe(FIGURE_PATHS.woman);
    // The default brand, BOSS, dresses a man.
    expect(figureOf()).toEqual(man);
  });

  it("draws a worn garment that has no photo of its product as nothing", () => {
    const mannequin = createFixture({
      id: "m",
      type: "mannequin",
      origin: "detected",
      x: 0.5,
      width: 0.1,
    });
    const unknown: Fixture = {
      ...mannequin,
      slots: [{ productId: "gone", display: "worn", quantity: 1 }, null],
    };
    expect(plan([unknown]).ops).toEqual([]);
  });

  it("draws a fixture in front of the wall after it, whatever their order", () => {
    const front = setDepth(
      hung(rail(0.1, 0.28), [0], "boss-suede-jacket"),
      "front",
    );
    const wall = {
      ...hung(rail(0.5, 0.28), [0], "boss-suit-jacket"),
      id: "wall-rail",
    };
    const urls = images(plan([front, wall]).ops).map((op) => op.url);
    expect(urls[0]).toBe(product("boss-suit-jacket").imageUrl);
    expect(urls[1]).toBe(product("boss-suede-jacket").imageUrl);
  });

  it("draws a fixture with a box where the box says, a registered one in front unscaled", () => {
    const registered = {
      ...setDepth(rail(0.1, 0.28, "detected"), "front"),
      y: 0.2,
      height: 0.4,
    };
    const placed = hung(registered, [0]);
    const slot = slotRect(placed, 0);
    const [hook, garment] = plan([placed]).ops;
    const { size } = plan([]);
    expect(slot.y).toBeCloseTo((0.2 + 0.02 * 0.4) * size.height, 6);
    expect(hook).toMatchObject({ kind: "path" });
    expect(garment).toMatchObject({ kind: "image" });
    expect(hook?.rect.y).toBeCloseTo(slot.y, 6);
  });
});

describe("a fixture in front at the region's edge", () => {
  const CANVAS = plan([]).size;
  const within = (rect: Rect): void => {
    expect(rect.x).toBeGreaterThanOrEqual(-1e-9);
    expect(rect.y).toBeGreaterThanOrEqual(-1e-9);
    expect(rect.x + rect.width).toBeLessThanOrEqual(CANVAS.width + 1e-9);
    expect(rect.y + rect.height).toBeLessThanOrEqual(CANVAS.height + 1e-9);
  };

  it.each([0, 0.45, 0.72])(
    "puts the box, the slots and the goods of a rail at x = %s inside the canvas",
    (x) => {
      const placed = hung(setDepth(rail(x, 0.28), "front"), [0, 1, 2, 3]);
      const goods = plan([placed]).ops.filter(
        (op) => op.kind === "image" || op.kind === "path",
      );
      expect(goods.length).toBeGreaterThan(0);
      for (const op of goods) {
        within(op.rect);
      }
      for (let index = 0; index < placed.slots.length; index += 1) {
        within(slotRect(placed, index));
      }
      const box = fixtureBox(placed);
      within({
        x: box.left * CANVAS.width,
        y: box.top * CANVAS.height,
        width: box.width * CANVAS.width,
        height: box.height * CANVAS.height,
      });
    },
  );

  it.each(["table", "shelf"] as const)(
    "puts every body rectangle of a %s in front at each edge inside the canvas",
    (type) => {
      for (const x of [0, 0.7]) {
        const fixture = setDepth(
          createFixture({ id: type, type, origin: "added", x, width: 0.3 }),
          "front",
        );
        const bodies = plan([fixture]).ops.filter((op) => op.kind === "box");
        expect(bodies.length).toBeGreaterThan(0);
        for (const op of bodies) {
          within(op.rect);
        }
      }
    },
  );

  it.each([0, 0.72])(
    "keeps every body rectangle of a rail in front at x = %s inside the canvas",
    (x) => {
      const bodies = plan([setDepth(rail(x, 0.28), "front")]).ops.filter(
        (op) => op.kind === "box",
      );
      expect(bodies).toHaveLength(5);
      for (const op of bodies) {
        within(op.rect);
      }
    },
  );

  it("moves a rail's foot at the edge inward, whole, and keeps the post", () => {
    const boxes = (x: number) =>
      plan([setDepth(rail(x, 0.28), "front")]).ops.filter(
        (op) => op.kind === "box",
      );
    // the boxes of a rail: bar, post, foot, post, foot
    for (const [x, index] of [
      [0, 2],
      [0.72, 4],
    ] as const) {
      const placed = boxes(x);
      const tube = placed[0]?.rect.height ?? 0;
      const foot = placed[index];
      expect(foot?.rect.width).toBeCloseTo(4 * tube, 9);
      within(foot?.rect ?? { x: NaN, y: 0, width: 0, height: 0 });
    }
    expect(boxes(0)[2]?.rect.x).toBe(0);
    const post = boxes(0)[1];
    expect(post?.rect.x).toBe(0);
    const right = boxes(0.72)[4];
    expect((right?.rect.x ?? 0) + (right?.rect.width ?? 0)).toBeCloseTo(
      CANVAS.width,
      6,
    );
  });

  it("leaves a rail in the middle with whole feet", () => {
    const [bar, , footLeft, , footRight] = plan([
      setDepth(rail(0.3, 0.28), "front"),
    ]).ops.filter((op) => op.kind === "box");
    const tube = bar?.rect.height ?? 0;
    expect(footLeft?.rect.width).toBeCloseTo(4 * tube, 9);
    expect(footRight?.rect.width).toBeCloseTo(4 * tube, 9);
  });

  it("puts the rail ending at the region's right edge inside the canvas", () => {
    const placed = hung(setDepth(rail(0.72, 0.28), "front"), [0]);
    const box = fixtureBox(placed);
    expect(box.left + box.width).toBeCloseTo(1, 12);
    expect(box.top + box.height).toBeCloseTo(1, 12);
  });
});

describe("hanging goods", () => {
  const placed = hung(rail(0.1, 0.28), [0, 1, 2, 3]);
  const { ops } = plan([placed]);
  const hooks = ops.filter((op) => op.kind === "path");

  it("starts a piece one hook below the slot's top and ends it where the slot's fill ends", () => {
    const garments = images(ops);
    expect(garments).toHaveLength(4);
    garments.forEach((garment, index) => {
      const slot = slotRect(placed, index);
      const hook = slot.height * HOOK_LENGTH;
      expect(garment.rect.y).toBeCloseTo(slot.y + hook, 6);
      expect(garment.rect.y + garment.rect.height).toBeCloseTo(
        slot.y + slot.height * HANGING_FILL,
        6,
      );
      expect(garment.rect.x).toBeGreaterThanOrEqual(slot.x - 1e-9);
      expect(garment.rect.x + garment.rect.width).toBeLessThanOrEqual(
        slot.x + slot.width + 1e-9,
      );
      expect(garment.rect.x + garment.rect.width / 2).toBeCloseTo(
        slot.x + slot.width / 2,
        6,
      );
    });
  });

  it("draws a hook from the slot's top that reaches the piece, before it", () => {
    expect(hooks).toHaveLength(4);
    images(ops).forEach((garment, index) => {
      const hook = hooks[index];
      expect(hook?.rect.y).toBeCloseTo(slotRect(placed, index).y, 6);
      expect((hook?.rect.y ?? 0) + (hook?.rect.height ?? 0)).toBeCloseTo(
        garment.rect.y,
        6,
      );
      expect(ops.indexOf(hook as DrawOp)).toBeLessThan(ops.indexOf(garment));
    });
  });

  it("cuts the garment out of its photo's backdrop and lets it hang from the top", () => {
    for (const garment of images(ops)) {
      expect(garment.cutout).toBe(true);
      expect(garment.opaque).toBe(false);
      expect(garment.fit).toEqual({ fit: "contain", x: 0.5, y: 0 });
      expect(garment.crop).toBeNull();
    }
  });

  it("keeps a garment inside its slot, so it never lies over the next slot's", () => {
    images(ops).forEach((garment, index) => {
      const slot = slotRect(placed, index);
      expect(garment.rect.x + garment.rect.width).toBeLessThanOrEqual(
        slot.x + slot.width + 1e-9,
      );
    });
  });

  it("draws a garment seen from the side as a strip of its photo, with a hook and no box", () => {
    const side = setDisplay(hung(rail(), [0]), 0, "hanging_side");
    const { ops: sideOps } = plan([side]);
    const slot = slotRect(side, 0);
    const [garment] = images(sideOps);
    expect(garment?.fit.fit).toBe("strip");
    expect(garment?.rect.width).toBeLessThan(slot.width / 2);
    expect(garment?.rect.y).toBeCloseTo(slot.y + slot.height * HOOK_LENGTH, 6);
    expect(sideOps.filter((op) => op.kind === "path")).toHaveLength(1);
  });

  it("draws nothing, hook included, for a product the collection lacks", () => {
    const gone = hung(rail(0.1, 0.28, "detected"), [0], "nothing-like-it");
    expect(plan([gone]).ops).toEqual([]);
  });
});

describe("folded and flat goods", () => {
  const table = (): Fixture =>
    createFixture({
      id: "t",
      type: "table",
      origin: "detected",
      x: 0.1,
      width: 0.3,
    });

  it("draws a folded stack of n as n parcels, each with its fabric, and no upright garment", () => {
    for (const quantity of [2, 3, 6]) {
      const stacked: Fixture = {
        ...table(),
        slots: [
          { productId: "boss-knit-polo", display: "folded_stack", quantity },
          ...table().slots.slice(1),
        ],
      };
      const { ops } = plan([stacked]);
      const parcels = ops.filter(
        (op) =>
          op.kind === "box" && op.fill === product("boss-knit-polo").swatch,
      );
      expect(parcels).toHaveLength(quantity);
      const fabrics = images(ops);
      expect(fabrics).toHaveLength(quantity);
      for (const fabric of fabrics) {
        expect(fabric.crop).toEqual(PARCEL_CROP);
        expect(fabric.fit.fit).toBe("stretch");
        expect(fabric.cutout).toBe(true);
        // The swatch lies under the fabric: knocking out a pale stripe would show it.
        expect(fabric.opaque).toBe(true);
        expect(fabric.radius).toBeGreaterThan(0);
      }
    }
  });

  it("puts the parcels on the slot's bottom, rounded, in the swatch, with a darker line", () => {
    const folded = setDisplay(
      placeProduct(table(), 0, "boss-shirt"),
      0,
      "folded_single",
    );
    const { ops } = plan([folded]);
    expect(ops.map((op) => op.kind)).toEqual(["box", "image", "box"]);
    const [parcel, , line] = ops;
    const slot = slotRect(folded, 0);
    expect(parcel).toMatchObject({
      kind: "box",
      fill: product("boss-shirt").swatch,
    });
    expect((parcel?.rect.y ?? 0) + (parcel?.rect.height ?? 0)).toBeCloseTo(
      slot.y + slot.height,
      6,
    );
    expect(parcel?.kind === "box" && parcel.radius).toBeGreaterThan(0);
    expect((line?.rect.y ?? 0) + (line?.rect.height ?? 0)).toBeCloseTo(
      slot.y + slot.height,
      6,
    );
  });

  it("names each photo once in the images a plan needs", () => {
    const folded = setDisplay(
      placeProduct(table(), 0, "boss-shirt"),
      0,
      "folded_single",
    );
    expect(imageUrlsOf(plan([folded]).ops)).toEqual([
      product("boss-shirt").imageUrl,
    ]);
  });

  it("draws a flat piece as one parcel", () => {
    const shelf = createFixture({
      id: "s",
      type: "shelf",
      origin: "detected",
      x: 0.1,
      width: 0.2,
    });
    const flat = setDisplay(placeProduct(shelf, 0, "boss-shirt"), 0, "flat");
    expect(plan([flat]).ops.filter((op) => op.kind === "box")).toHaveLength(2);
  });

  it("draws nothing for a folded product the collection lacks", () => {
    const folded = setDisplay(
      placeProduct(table(), 0, "boss-knit-polo"),
      0,
      "folded_single",
    );
    const lost: Fixture = {
      ...folded,
      slots: [
        { productId: "gone", display: "folded_single", quantity: 1 },
        ...folded.slots.slice(1),
      ],
    };
    expect(plan([lost]).ops).toEqual([]);
  });
});

describe("the stack on the table and the clothes on the figure", () => {
  const knit = (fixture: Fixture): Fixture =>
    setDisplay(placeProduct(fixture, 0, "boss-knit-polo"), 0, "folded_stack");
  const lowestParcelBottom = (ops: readonly DrawOp[]): number =>
    Math.max(
      ...ops.flatMap((op) =>
        op.kind === "box" && op.fill === product("boss-knit-polo").swatch
          ? [op.rect.y + op.rect.height]
          : [],
      ),
    );

  it("stands the lowest parcel of an added table on the slab's top, not above it", () => {
    const added = knit(
      createFixture({
        id: "t",
        type: "table",
        origin: "added",
        x: 0.1,
        width: 0.3,
      }),
    );
    const { ops } = plan([added]);
    const slab = ops.find((op) => op.kind === "box" && op.fill === WHITE);
    expect(lowestParcelBottom(ops)).toBeCloseTo(slab?.rect.y ?? Number.NaN, 6);
  });

  it("stands the lowest parcel on the top of a registered table's box", () => {
    // The photo's table top is at 0.6 of the region; the box grows up from there.
    const { y, height } = sketchBoxOf("table", 0.6, 0.2);
    const registered = knit(
      createFixture({
        id: "t",
        type: "table",
        origin: "detected",
        x: 0.1,
        width: 0.3,
        y,
        height,
      }),
    );
    const { ops, size } = plan([registered]);
    const bottomOfStack = lowestParcelBottom(ops);
    expect(bottomOfStack).toBeCloseTo(0.6 * size.height, 6);
  });

  it("fills a parcel from a wide middle of the cut-out, so a pattern fits in", () => {
    expect(PARCEL_CROP.width).toBeGreaterThanOrEqual(0.5);
    expect(PARCEL_CROP.width).toBeLessThanOrEqual(0.6);
    expect(PARCEL_CROP.left + PARCEL_CROP.width / 2).toBeCloseTo(0.5, 12);
    expect(PARCEL_CROP.top + PARCEL_CROP.height / 2).toBeCloseTo(0.5, 12);
    expect(PARCEL_CROP.height).toBeGreaterThan(0.25);
  });

  describe("on a mannequin", () => {
    const dressed = (): Fixture => {
      const base = createFixture({
        id: "m",
        type: "mannequin",
        origin: "added",
        x: 0.5,
        width: 0.1,
      });
      return setDisplay(
        setDisplay(
          placeProduct(placeProduct(base, 0, "boss-shirt"), 1, "boss-trousers"),
          0,
          "worn",
        ),
        1,
        "worn",
      );
    };
    const { ops } = plan([dressed()]);
    const figure = ops.find((op) => op.kind === "path");
    const [top, lower] = images(ops);
    const unit = (figure?.rect.height ?? 0) / FIGURE_VIEW.height;
    const viewY = (y: number): number => (figure?.rect.y ?? 0) + y * unit;

    it("lays the top from the shoulders to the hip, as wide as the shoulders with the arms", () => {
      expect(top?.rect.y).toBeCloseTo(viewY(40), -1);
      expect((top?.rect.y ?? 0) + (top?.rect.height ?? 0)).toBeCloseTo(
        viewY(141),
        -1,
      );
      expect(top?.rect.width).toBeCloseTo(
        ((97 - 3) / FIGURE_VIEW.width) * (figure?.rect.width ?? 0),
        0,
      );
    });

    it("starts the bottom at the waist, under the top's lower edge, and takes it to the ankles", () => {
      const topEnd = (top?.rect.y ?? 0) + (top?.rect.height ?? 0);
      expect(lower?.rect.y).toBeLessThan(topEnd);
      expect(lower?.rect.y).toBeGreaterThan(
        topEnd - 0.03 * (figure?.rect.height ?? 0),
      );
      expect((lower?.rect.y ?? 0) + (lower?.rect.height ?? 0)).toBeCloseTo(
        viewY(285),
        -1,
      );
    });
  });
});
