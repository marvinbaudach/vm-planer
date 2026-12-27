import { describe, expect, it } from "vitest";
import {
  ArrangedFixtureSchema,
  ArrangementSchema,
  MAX_PIECES_PER_FIXTURE,
} from "../src/arrangement.ts";

const piece = { product: "Mantel", display: "hanging_front", quantity: 1 };

describe("ArrangedFixtureSchema", () => {
  it("allows a fixture without pieces: furniture that stays empty", () => {
    const parsed = ArrangedFixtureSchema.safeParse({
      type: "rail",
      origin: "detected",
      pieces: [],
    });
    expect(parsed.success).toBe(true);
  });

  it("still takes a request in today's form, with pieces", () => {
    expect(
      ArrangementSchema.safeParse([
        { type: "rail", origin: "added", finish: "brass", pieces: [piece] },
      ]).success,
    ).toBe(true);
  });

  it("still needs the pieces key and caps the pieces per fixture", () => {
    expect(
      ArrangedFixtureSchema.safeParse({ type: "rail", origin: "added" })
        .success,
    ).toBe(false);
    expect(
      ArrangedFixtureSchema.safeParse({
        type: "rail",
        origin: "added",
        pieces: Array(MAX_PIECES_PER_FIXTURE + 1).fill(piece),
      }).success,
    ).toBe(false);
  });
});
