import {
  ALL_PRODUCTS,
  MANNEQUIN_HEAD_SLOT,
  createFixture,
  placeProduct,
  type Fixture,
  type Placement,
  type Region,
} from "@vm-planner/wall";
import { describe, expect, it, vi } from "vitest";
import { buildArrangement } from "../../src/wall/step3/arrangement.ts";
import { fixtureBox, slotBoxes } from "../../src/wall/step2/geometry.ts";
import { HEAD_FIT } from "../../src/wall/step2/ware-fit.ts";
import {
  planSketch,
  type DrawOp,
  type Rect,
} from "../../src/wall/step3/sketch-layout.ts";
import { HAT_CROP } from "../../src/wall/step3/sketch-ware.ts";
import { COLLECTION } from "./test-collection.ts";
import { TEST_HAT } from "./test-hat.ts";

// The catalogue knows one hat, in Akris's collection: no brand sells one any more.
vi.mock(
  "../../../../packages/wall/src/collections/index.ts",
  async (importOriginal) => {
    const { withTestHat } = await import("./test-hat.ts");
    return withTestHat(await importOriginal());
  },
);

const REGION: Region = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };
const PHOTO = { width: 2000, height: 1000 };

const worn = (productId: string): Placement => ({
  productId,
  display: "worn",
  quantity: 1,
});

/** A mannequin built by hand: two or three slots, whatever `createFixture` makes. */
const mannequin = (slots: Fixture["slots"]): Fixture => ({
  id: "m",
  type: "mannequin",
  origin: "added",
  x: 0.5,
  width: 0.1,
  depth: "wall",
  columns: 1,
  rows: slots.length,
  slots,
});

const plan = (fixture: Fixture): ReturnType<typeof planSketch> =>
  planSketch({
    region: REGION,
    photo: PHOTO,
    fixtures: [fixture],
    products: COLLECTION,
  });

type Image = Extract<DrawOp, { kind: "image" }>;
const images = (ops: readonly DrawOp[]): Image[] =>
  ops.filter((op) => op.kind === "image");

function slotRect(fixture: Fixture, index: number): Rect {
  const { size } = plan(fixture);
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

describe("the export of a mannequin's head", () => {
  const dressed = mannequin([
    worn("boss-knit-polo"),
    worn("boss-trousers"),
    worn("boss-suede-jacket"),
  ]);

  it("draws a piece on slot 2 as one image op in the head's box, in HEAD_FIT and HAT_CROP", () => {
    const [, , head, ...none] = images(plan(dressed).ops);
    expect(none).toHaveLength(0);
    const box = slotRect(dressed, MANNEQUIN_HEAD_SLOT);
    expect(head?.rect.x).toBeCloseTo(box.x, 6);
    expect(head?.rect.y).toBeCloseTo(box.y, 6);
    expect(head?.rect.width).toBeCloseTo(box.width, 6);
    expect(head?.rect.height).toBeCloseTo(box.height, 6);
    expect(head?.fit).toEqual(HEAD_FIT);
    expect(head?.crop).toEqual(HAT_CROP);
    expect(head?.url).toBe(
      COLLECTION.find(({ id }) => id === "boss-suede-jacket")?.imageUrl,
    );
    expect(head).toMatchObject({ cutout: true, opaque: false, radius: 0 });
  });

  it("draws the head after the top and the bottom, which keep their fit and crop", () => {
    const [top, lower, head] = images(plan(dressed).ops);
    expect(top?.url).toBe(
      COLLECTION.find(({ id }) => id === "boss-knit-polo")?.imageUrl,
    );
    expect(lower?.url).toBe(
      COLLECTION.find(({ id }) => id === "boss-trousers")?.imageUrl,
    );
    expect(head?.url).toBe(
      COLLECTION.find(({ id }) => id === "boss-suede-jacket")?.imageUrl,
    );
    for (const op of [top, lower]) {
      expect(op?.fit).toEqual({ fit: "contain", x: 0.5, y: 0.5 });
      expect(op?.crop).toBeNull();
    }
  });

  it("draws an empty head as nothing, and a two-slot mannequin as today", () => {
    const empty = images(
      plan(mannequin([worn("boss-knit-polo"), worn("boss-trousers"), null]))
        .ops,
    );
    const two = images(
      plan(mannequin([worn("boss-knit-polo"), worn("boss-trousers")])).ops,
    );
    expect(empty).toHaveLength(2);
    expect(two).toEqual(empty);
  });

  it("holds a crop inside the photo", () => {
    expect(HAT_CROP.left).toBeGreaterThanOrEqual(0);
    expect(HAT_CROP.top).toBeGreaterThanOrEqual(0);
    expect(HAT_CROP.left + HAT_CROP.width).toBeLessThanOrEqual(1);
    expect(HAT_CROP.top + HAT_CROP.height).toBeLessThanOrEqual(1);
  });
});

describe("a mannequin wearing a hat", () => {
  // Real rules and a real mannequin: the hat goes where `slotTakes` sends it.
  const wearer = placeProduct(
    createFixture({
      id: "m",
      type: "mannequin",
      origin: "added",
      x: 0.5,
      width: 0.1,
    }),
    2,
    TEST_HAT.id,
  );

  it("is drawn as the hat's image op in the head's box", () => {
    const { ops, size } = planSketch({
      region: REGION,
      photo: PHOTO,
      fixtures: [wearer],
      products: ALL_PRODUCTS,
    });
    const [head, ...none] = images(ops);
    expect(none).toHaveLength(0);
    const box = fixtureBox(wearer);
    const slot = slotBoxes(wearer)[MANNEQUIN_HEAD_SLOT];
    expect(head?.url).toBe(
      ALL_PRODUCTS.find(({ id }) => id === TEST_HAT.id)?.imageUrl,
    );
    expect(head?.fit).toEqual(HEAD_FIT);
    expect(head?.crop).toEqual(HAT_CROP);
    expect(head?.rect.width).toBeCloseTo(
      (slot?.width ?? NaN) * box.width * size.width,
      6,
    );
    expect(head?.rect.height).toBeCloseTo(
      (slot?.height ?? NaN) * box.height * size.height,
      6,
    );
    expect(head?.rect.x).toBeCloseTo(
      (box.left + (slot?.left ?? NaN) * box.width) * size.width,
      6,
    );
    expect(head?.rect.y).toBeCloseTo(
      (box.top + (slot?.top ?? NaN) * box.height) * size.height,
      6,
    );
  });

  it("goes into the render request's arrangement as the piece at the head", () => {
    expect(buildArrangement([wearer], ALL_PRODUCTS)).toEqual([
      {
        type: "mannequin",
        origin: "added",
        pieces: [
          {
            product: "Testhut",
            display: "worn",
            quantity: 1,
            position: "head",
          },
        ],
      },
    ]);
  });
});
