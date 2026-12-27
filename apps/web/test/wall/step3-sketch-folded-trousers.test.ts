import {
  COLLECTIONS,
  createFixture,
  placeProduct,
  setDisplay,
  type Fixture,
  type Region,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { fitRects, planSketch } from "../../src/wall/step3/sketch-layout.ts";
import type { DrawOp, Rect, Size } from "../../src/wall/step3/sketch-ops.ts";
import { wareOps } from "../../src/wall/step3/sketch-ware.ts";

const REGION: Region = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };
const PHOTO = { width: 2000, height: 1000 };
const PRODUCTS = COLLECTIONS.flatMap(({ products }) => products);

type Image = Extract<DrawOp, { kind: "image" }>;
type Display = "hanging_front" | "hanging_side";

/** The cut-out sizes of the photos as the painter sees them, trimmed to the garment. */
const CUTOUT: Record<string, Size> = {
  "boss-suede-jacket": { width: 1176, height: 1553 },
  "boss-suit-trousers": { width: 624, height: 1672 },
  "boss-trousers": { width: 636, height: 1657 },
  "boss-jeans": { width: 585, height: 1604 },
  "maxmara-trousers": { width: 640, height: 1650 },
  "akris-trousers": { width: 640, height: 1650 },
};

/** A rail section as on the demo wall: four columns, so each slot is much higher than wide. */
const NARROW: Rect = { x: 10, y: 20, width: 68, height: 172 };
/** A slot so wide that the garment's height, not the frame's width, binds. */
const ROOMY: Rect = { x: 10, y: 20, width: 400, height: 200 };

const railWith = (
  productId: string,
  display: Display,
  quantity: number,
): Fixture => ({
  id: "rail",
  type: "rail",
  origin: "added",
  x: 0,
  width: 0.3,
  depth: "wall",
  columns: 4,
  rows: 1,
  slots: [{ productId, display, quantity }, null, null, null],
});

const opsOf = (
  productId: string,
  display: Display,
  slot: Rect,
  quantity = 1,
): DrawOp[] =>
  wareOps(railWith(productId, display, quantity), slot, 0, {
    em: 10,
    products: new Map(PRODUCTS.map((product) => [product.id, product])),
  });

const imagesOf = (ops: readonly DrawOp[]): Image[] =>
  ops.filter((op): op is Image => op.kind === "image");

/** Where the painter puts the garment of `op`: the destination of its `drawImage`. */
function drawn(productId: string, op: Image): Rect {
  const size = CUTOUT[productId];
  if (size === undefined) {
    throw new Error(`no cut-out size for ${productId}`);
  }
  return fitRects(size, op.rect, op.fit, op.crop).to;
}

/** The pieces of a section of three, each as drawn. */
const piecesOf = (productId: string, display: Display, slot: Rect): Rect[] =>
  imagesOf(opsOf(productId, display, slot, 3)).map((op) =>
    drawn(productId, op),
  );

describe("trousers on a rail in the sketch", () => {
  it.each(["hanging_front", "hanging_side"] as const)(
    "are drawn about half as high as a jacket where the brand folds them over the bar (%s)",
    (display) => {
      for (const slot of [NARROW, ROOMY]) {
        const jackets = piecesOf("boss-suede-jacket", display, slot);
        for (const id of [
          "boss-suit-trousers",
          "boss-trousers",
          "boss-jeans",
        ]) {
          const trousers = piecesOf(id, display, slot);
          expect(trousers).toHaveLength(jackets.length);
          trousers.forEach((shown, index) => {
            const jacket = jackets[index];
            expect(shown.height).toBeLessThanOrEqual(
              (jacket?.height ?? 0) * 0.6,
            );
            expect(shown.height).toBeGreaterThan((jacket?.height ?? 0) * 0.4);
            // Hung from the hook, not centred in the frame: the same top as the jacket's.
            expect(shown.y).toBeCloseTo(jacket?.y ?? NaN, 6);
          });
        }
      }
    },
  );

  it("are cropped to the upper half of the photo and not stretched", () => {
    for (const display of ["hanging_front", "hanging_side"] as const) {
      for (const piece of imagesOf(
        opsOf("boss-suit-trousers", display, NARROW, 3),
      )) {
        expect(piece.crop).toEqual({ left: 0, top: 0, width: 1, height: 0.5 });
        const { from, to } = fitRects(
          CUTOUT["boss-suit-trousers"] ?? { width: 1, height: 1 },
          piece.rect,
          piece.fit,
          piece.crop,
        );
        expect(to.width / to.height).toBeCloseTo(from.width / from.height, 6);
      }
    }
  });

  it("go over a bar at the hanger, one per piece, on the cloth's top edge", () => {
    for (const display of ["hanging_front", "hanging_side"] as const) {
      const ops = opsOf("boss-suit-trousers", display, NARROW, 3);
      const bars = ops.filter((op) => op.kind === "box");
      const pieces = imagesOf(ops);
      expect(bars).toHaveLength(3);
      pieces.forEach((piece, index) => {
        expect(bars[index]?.rect.y).toBeCloseTo(piece.rect.y, 6);
        expect(bars[index]?.rect.height).toBeGreaterThan(0);
        if (display === "hanging_side") {
          expect(bars[index]?.rect.x).toBeCloseTo(piece.rect.x, 6);
          expect(bars[index]?.rect.width).toBeCloseTo(piece.rect.width, 6);
        }
      });
    }
  });

  it.each([NARROW, ROOMY])(
    "give a frontal piece a bar as wide as its cloth, centred on it, inside the slot",
    (slot) => {
      for (const id of ["boss-suit-trousers", "boss-trousers", "boss-jeans"]) {
        for (const quantity of [1, 3]) {
          const ops = opsOf(id, "hanging_front", slot, quantity);
          const bars = ops.filter((op) => op.kind === "box");
          // The frontal piece is the last of the group (`hangGroup`); its bar is the last too.
          const front = imagesOf(ops).at(-1);
          const lastBar = bars.at(-1);
          if (lastBar === undefined || front === undefined) {
            throw new Error("no frontal piece or bar");
          }
          const cloth = drawn(id, front);
          expect(lastBar.rect.width).toBeLessThanOrEqual(cloth.width * 1.15);
          expect(lastBar.rect.width).toBeGreaterThan(cloth.width * 0.85);
          expect(lastBar.rect.x + lastBar.rect.width / 2).toBeCloseTo(
            cloth.x + cloth.width / 2,
            6,
          );
          for (const { rect } of bars) {
            expect(rect.x).toBeGreaterThanOrEqual(slot.x - 1e-9);
            expect(rect.x + rect.width).toBeLessThanOrEqual(
              slot.x + slot.width + 1e-9,
            );
          }
        }
      }
    },
  );

  it("still start one hook below the slot's top, as every hanging garment does", () => {
    const [trousers] = piecesOf("boss-suit-trousers", "hanging_side", NARROW);
    const [jacket] = piecesOf("boss-suede-jacket", "hanging_side", NARROW);
    expect(trousers?.y).toBeCloseTo(jacket?.y ?? NaN, 6);
  });

  it.each(["maxmara-trousers", "akris-trousers"])(
    "stay as they were for a brand that hangs them at full length (%s)",
    (id) => {
      for (const display of ["hanging_front", "hanging_side"] as const) {
        const ops = opsOf(id, display, NARROW, 3);
        expect(ops.some((op) => op.kind === "box")).toBe(false);
        for (const piece of imagesOf(ops)) {
          expect(piece.crop).toBeNull();
          // The frame is the whole garment length, as for a jacket.
          expect(piece.rect.height).toBeCloseTo(
            NARROW.height * (0.9 - 0.08),
            6,
          );
        }
      }
    },
  );

  it("leave a jacket of the folding brand as it was", () => {
    const ops = opsOf("boss-suede-jacket", "hanging_side", NARROW, 3);
    expect(imagesOf(ops).every((piece) => piece.crop === null)).toBe(true);
    expect(ops.some((op) => op.kind === "box")).toBe(false);
  });

  it("reaches the exported plan of a rail on a wall", () => {
    const rail = setDisplay(
      placeProduct(
        createFixture({
          id: "rail",
          type: "rail",
          origin: "detected",
          x: 0.1,
          width: 0.28,
        }),
        0,
        "boss-suit-trousers",
      ),
      0,
      "hanging_side",
    );
    const { ops } = planSketch({
      region: REGION,
      photo: PHOTO,
      fixtures: [rail],
      products: PRODUCTS,
    });
    const [piece] = imagesOf(ops);
    expect(piece?.crop).toEqual({ left: 0, top: 0, width: 1, height: 0.5 });
  });
});
