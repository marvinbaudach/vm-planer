import {
  ACCESSORY_BOX,
  createFixture,
  type Fixture,
  type Region,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { fixtureBox, slotBoxes } from "../../src/wall/step2/geometry.ts";
import { ACCESSORY_SLOT_CM, WARE_FIT } from "../../src/wall/step2/ware-fit.ts";
import {
  planSketch,
  type DrawOp,
  type Rect,
} from "../../src/wall/step3/sketch-layout.ts";
import { standingRect } from "../../src/wall/step3/sketch-ware.ts";
import { COLLECTION } from "./test-collection.ts";
import { TEST_BAG, TEST_BELT, TEST_SHOES } from "./test-accessories.ts";

const REGION: Region = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };
const PHOTO = { width: 2000, height: 1000 };
const PRODUCTS = [...COLLECTION, TEST_BAG, TEST_SHOES, TEST_BELT];

const standing = (productId: string) =>
  ({ productId, display: "standing", quantity: 1 }) as const;

const withSlots = (
  type: "table" | "shelf",
  slots: Fixture["slots"],
): Fixture => ({
  ...createFixture({ id: "f", type, origin: "added", x: 0.3, width: 0.3 }),
  slots,
});

const plan = (fixture: Fixture) =>
  planSketch({
    region: REGION,
    photo: PHOTO,
    fixtures: [fixture],
    products: PRODUCTS,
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

describe("the sketch of a standing accessory", () => {
  const table = withSlots("table", [standing(TEST_BAG.id), null, null]);

  it("draws a standing bag as one cut-out image, no swatch box and no hook", () => {
    const ware = plan(table).ops.filter(
      (op) =>
        op.kind === "path" ||
        (op.kind === "image" && op.url === TEST_BAG.imageUrl),
    );
    expect(ware).toHaveLength(1);
    expect(ware[0]).toMatchObject({
      kind: "image",
      url: TEST_BAG.imageUrl,
      fit: WARE_FIT.standing,
      crop: null,
      radius: 0,
      cutout: true,
      opaque: false,
    });
  });

  it("gives the bag its real proportions, 34 of 40 cm across the slot, on the slot's floor line", () => {
    const slot = slotRect(table, 0);
    const [bag] = images(plan(table).ops);
    const width = (slot.width * ACCESSORY_BOX.bag.width) / ACCESSORY_SLOT_CM;
    expect(bag?.rect.width).toBeCloseTo(width, 6);
    expect(bag?.rect.height).toBeCloseTo(
      (width * ACCESSORY_BOX.bag.height) / ACCESSORY_BOX.bag.width,
      6,
    );
    expect((bag?.rect.x ?? 0) + (bag?.rect.width ?? 0) / 2).toBeCloseTo(
      slot.x + slot.width / 2,
      6,
    );
    expect((bag?.rect.y ?? 0) + (bag?.rect.height ?? 0)).toBeCloseTo(
      slot.y + slot.height,
      6,
    );
  });

  it("draws an accessory in a shelf's slot too, and a belt smaller than a bag", () => {
    const shelf = withSlots("shelf", [
      standing(TEST_BELT.id),
      standing(TEST_SHOES.id),
      null,
      null,
      null,
      null,
    ]);
    const [belt, shoes] = images(plan(shelf).ops);
    expect(belt?.url).toBe(TEST_BELT.imageUrl);
    expect(shoes?.url).toBe(TEST_SHOES.imageUrl);
    const slot = slotRect(shelf, 0);
    expect((belt?.rect.y ?? 0) + (belt?.rect.height ?? 0)).toBeCloseTo(
      slot.y + slot.height,
      6,
    );
    expect(belt?.rect.width ?? 0).toBeLessThan(shoes?.rect.width ?? 0);
  });

  it("draws nothing for a standing piece whose product is no accessory", () => {
    const garment = withSlots("table", [
      standing("boss-suede-jacket"),
      null,
      null,
    ]);
    expect(
      plan(garment).ops.filter(
        (op) =>
          op.kind === "image" &&
          op.url ===
            COLLECTION.find(({ id }) => id === "boss-suede-jacket")?.imageUrl,
      ),
    ).toEqual([]);
  });
});

describe("standingRect", () => {
  it("shrinks an accessory to the slot's height where it would be taller", () => {
    const rect = standingRect({ x: 0, y: 0, width: 400, height: 100 }, "bag");
    expect(rect.height).toBeCloseTo(100, 6);
    expect(rect.width).toBeCloseTo((100 * 34) / 26, 6);
    expect(rect.y).toBeCloseTo(0, 6);
    expect(rect.x).toBeCloseTo((400 - rect.width) / 2, 6);
  });
});
