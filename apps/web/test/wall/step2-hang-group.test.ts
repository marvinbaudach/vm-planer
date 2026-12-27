import { describe, expect, it } from "vitest";
import { hangGroup } from "../../src/wall/step2/hang-group.ts";

const QUANTITIES = [2, 3, 4, 5, 6] as const;
const DISPLAYS = ["hanging_front", "hanging_side"] as const;

describe("hangGroup", () => {
  it("makes the first piece frontal and the other n - 1 side-on, under hanging_front", () => {
    for (const n of QUANTITIES) {
      const { pieces } = hangGroup("hanging_front", n);
      expect(pieces).toHaveLength(n);
      expect(pieces.filter(({ facing }) => facing === "front")).toHaveLength(1);
      expect(pieces.filter(({ facing }) => facing === "side")).toHaveLength(
        n - 1,
      );
    }
  });

  it("puts the frontal piece leftmost, with the side pieces to its right", () => {
    for (const n of QUANTITIES) {
      const { pieces } = hangGroup("hanging_front", n);
      const front = pieces.find(({ facing }) => facing === "front");
      for (const piece of pieces) {
        if (piece.facing === "side") {
          expect(piece.left + piece.width).toBeGreaterThan(
            (front?.left ?? 0) + (front?.width ?? 0),
          );
        }
      }
      for (const { left } of pieces) {
        expect(left).toBeGreaterThanOrEqual(front?.left ?? 0);
      }
    }
  });

  it("paints the frontal piece last, over the side pieces next to it", () => {
    for (const n of QUANTITIES) {
      const { pieces } = hangGroup("hanging_front", n);
      expect(pieces.at(-1)?.facing).toBe("front");
      pieces.forEach((piece, index) => {
        if (index > 0) {
          expect(piece.left).toBeLessThan(pieces[index - 1]?.left ?? Infinity);
        }
      });
    }
  });

  it("makes every piece side-on and evenly spaced under hanging_side", () => {
    for (const n of QUANTITIES) {
      const { pieces } = hangGroup("hanging_side", n);
      expect(pieces).toHaveLength(n);
      expect(pieces.every(({ facing }) => facing === "side")).toBe(true);
      const gaps = pieces.slice(1).map((piece, index) => {
        return (pieces[index]?.left ?? 0) - piece.left;
      });
      for (const gap of gaps) {
        expect(gap).toBeCloseTo(gaps[0] ?? 0, 12);
        expect(gap).toBeGreaterThan(0);
      }
    }
  });

  it("keeps the whole group inside its slot for n = 2 to 6", () => {
    for (const display of DISPLAYS) {
      for (const n of QUANTITIES) {
        const { frame, pieces } = hangGroup(display, n);
        for (const { left, width } of pieces) {
          expect(left).toBeGreaterThanOrEqual(-1e-12);
          expect(left + width).toBeLessThanOrEqual(1 + 1e-12);
        }
        expect(frame.left).toBeGreaterThanOrEqual(-1e-12);
        expect(frame.left + frame.width).toBeLessThanOrEqual(1 + 1e-12);
      }
    }
  });

  it("shrinks the frontal piece, never grows it, as the quantity grows", () => {
    const widths = QUANTITIES.map(
      (n) => hangGroup("hanging_front", n).frame.width,
    );
    widths.forEach((width, index) => {
      if (index > 0) {
        expect(width).toBeLessThanOrEqual(widths[index - 1] ?? Infinity);
      }
    });
  });

  it("gives a side piece a readable width, narrower than the frontal piece", () => {
    for (const n of QUANTITIES) {
      const { frame, pieces } = hangGroup("hanging_front", n);
      for (const piece of pieces.filter(({ facing }) => facing === "side")) {
        expect(piece.width).toBeGreaterThan(0.1);
        expect(piece.width).toBeLessThan(frame.width);
      }
    }
  });

  it("centres a single piece", () => {
    for (const display of DISPLAYS) {
      const [piece, ...rest] = hangGroup(display, 1).pieces;
      expect(rest).toHaveLength(0);
      expect((piece?.left ?? 0) + (piece?.width ?? 0) / 2).toBeCloseTo(0.5, 12);
    }
  });

  it("gives a group seen from the side the frame of the same quantity facing front", () => {
    for (const n of QUANTITIES) {
      expect(hangGroup("hanging_side", n).frame.width).toBeCloseTo(
        hangGroup("hanging_front", n).frame.width,
        12,
      );
    }
  });
});
