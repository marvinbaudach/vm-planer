import { COLLECTIONS, type Fixture, type Placement } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { wareOps } from "../../src/wall/step3/sketch-ware.ts";
import type { DrawOp, Rect } from "../../src/wall/step3/sketch-ops.ts";

const PRODUCTS = new Map(
  COLLECTIONS.flatMap(({ products }) => products).map((p) => [p.id, p]),
);
const SLOT: Rect = { x: 100, y: 50, width: 80, height: 200 };

const railWith = (placement: Placement): Fixture => ({
  id: "rail",
  type: "rail",
  origin: "added",
  x: 0,
  width: 0.3,
  depth: "wall",
  columns: 4,
  rows: 1,
  slots: [placement, null, null, null],
});

const opsOf = (
  productId: string,
  display: "hanging_front" | "hanging_side",
  quantity: number,
): DrawOp[] =>
  wareOps(railWith({ productId, display, quantity }), SLOT, 0, {
    em: 10,
    products: PRODUCTS,
  });

type Image = Extract<DrawOp, { kind: "image" }>;
type Hook = Extract<DrawOp, { kind: "path" }>;
const images = (ops: readonly DrawOp[]): Image[] =>
  ops.filter((op): op is Image => op.kind === "image");
const hooks = (ops: readonly DrawOp[]): Hook[] =>
  ops.filter((op): op is Hook => op.kind === "path");
const middle = (rect: Rect): number => rect.x + rect.width / 2;

describe("a hanging section of several pieces in the exported sketch", () => {
  it.each(["hanging_front", "hanging_side"] as const)(
    "draws n hooks and n pictures for %s",
    (display) => {
      for (const n of [1, 3, 6]) {
        const ops = opsOf("boss-suede-jacket", display, n);
        expect(hooks(ops)).toHaveLength(n);
        expect(images(ops)).toHaveLength(n);
      }
    },
  );

  it("hangs every hook above its piece, on the piece's line", () => {
    const ops = opsOf("boss-suede-jacket", "hanging_front", 3);
    const pieces = images(ops);
    hooks(ops).forEach((hook, index) => {
      expect(middle(hook.rect)).toBeCloseTo(
        middle(pieces[index]?.rect ?? SLOT),
        6,
      );
    });
  });

  it("draws back to front, the leftmost piece last", () => {
    for (const display of ["hanging_front", "hanging_side"] as const) {
      const lines = images(opsOf("boss-suede-jacket", display, 4)).map(
        ({ rect }) => middle(rect),
      );
      lines.forEach((line, index) => {
        if (index > 0) {
          expect(line).toBeLessThan(lines[index - 1] ?? -Infinity);
        }
      });
    }
  });

  it("draws one frontal piece and n - 1 strips under hanging_front, n strips under hanging_side", () => {
    for (const n of [2, 3, 6]) {
      const front = images(opsOf("boss-suede-jacket", "hanging_front", n));
      expect(front.filter(({ fit }) => fit.fit === "strip")).toHaveLength(
        n - 1,
      );
      expect(front.at(-1)?.fit.fit).toBe("contain");
      const side = images(opsOf("boss-suede-jacket", "hanging_side", n));
      expect(side.every(({ fit }) => fit.fit === "strip")).toBe(true);
    }
  });

  it("keeps the group and its hooks inside the slot for every quantity", () => {
    for (const display of ["hanging_front", "hanging_side"] as const) {
      for (const n of [2, 3, 4, 5, 6]) {
        const ops = opsOf("boss-suede-jacket", display, n);
        for (const { rect } of [...images(ops), ...hooks(ops)]) {
          expect(rect.x).toBeGreaterThanOrEqual(SLOT.x - 1e-9);
          expect(rect.x + rect.width).toBeLessThanOrEqual(
            SLOT.x + SLOT.width + 1e-9,
          );
        }
      }
    }
  });

  it("hangs every piece from the same line, and a strip is drawn at the frontal piece's scale", () => {
    const pieces = images(opsOf("boss-suede-jacket", "hanging_front", 4));
    const frame = pieces.at(-1)?.rect ?? SLOT;
    for (const piece of pieces) {
      expect(piece.rect.y).toBeCloseTo(frame.y, 9);
      expect(piece.rect.height).toBeCloseTo(frame.height, 9);
      if (piece.fit.fit === "strip") {
        expect(piece.fit.frame).toEqual(frame);
      }
    }
  });

  it("gives each hook the line of its piece and keeps neighbouring hooks apart", () => {
    for (const n of [2, 6]) {
      const ops = opsOf("boss-suede-jacket", "hanging_front", n);
      const hs = hooks(ops);
      const pieces = images(ops);
      hs.forEach((hook, index) => {
        expect(middle(hook.rect)).toBeCloseTo(
          middle(pieces[index]?.rect ?? SLOT),
          6,
        );
        if (index > 0) {
          const before = hs[index - 1];
          expect(
            (before?.rect.x ?? 0) - (hook.rect.x + hook.rect.width),
          ).toBeGreaterThanOrEqual(-1e-9);
        }
      });
    }
  });

  it("crops folded trousers per piece and hangs a fold bar on each", () => {
    const ops = opsOf("boss-suit-trousers", "hanging_front", 3);
    const pieces = images(ops);
    expect(pieces).toHaveLength(3);
    for (const piece of pieces) {
      expect(piece.crop).toEqual({ left: 0, top: 0, width: 1, height: 0.5 });
    }
    expect(ops.filter((op) => op.kind === "box")).toHaveLength(3);
    // Their drawn length against a jacket's is checked in step3-sketch-folded-trousers.test.ts.
    const jackets = images(opsOf("boss-suede-jacket", "hanging_front", 3));
    expect(pieces[0]?.rect.height).toBeLessThan(jackets[0]?.rect.height ?? 0);
  });

  it("gives quantity 1 a single piece in the slot's middle", () => {
    for (const display of ["hanging_front", "hanging_side"] as const) {
      const ops = opsOf("boss-suede-jacket", display, 1);
      expect(ops).toHaveLength(2);
      const [piece] = images(ops);
      expect(middle(piece?.rect ?? SLOT)).toBeCloseTo(middle(SLOT), 9);
      expect(piece?.rect.y).toBeCloseTo(SLOT.y + SLOT.height * 0.08, 9);
    }
  });
});
