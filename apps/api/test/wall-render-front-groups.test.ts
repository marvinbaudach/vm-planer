import type { ArrangedFixture, Arrangement } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { arrangementSection } from "../src/wall/render-arrangement.ts";

const ROOM = 100000;
const REFS = ["Camel coat", "Wool jacket"];

const rail = (...pieces: readonly [string, number][]): Arrangement => [
  {
    type: "rail",
    origin: "detected",
    pieces: pieces.map(([product, quantity]) => ({
      product,
      display: "hanging_front",
      quantity,
    })),
  } satisfies ArrangedFixture,
];

/** The rail's line in the full form and in the tight form. */
function railLines(arrangement: Arrangement): readonly string[] {
  const full = arrangementSection(arrangement, REFS, ROOM).lines;
  const tight = arrangementSection(arrangement, REFS, {
    legacy: 0,
    lean: ROOM,
  }).lines;
  return [full, tight].map((lines) => {
    const line = lines.find((l) => l.startsWith("1. "));
    if (line === undefined) throw new Error("no line for the rail");
    return line;
  });
}

describe("the words of hanging_front sections in the arrangement lines", () => {
  it("keeps two sections of one product apart: each has its own first piece", () => {
    for (const line of railLines(rail(["Camel coat", 3], ["Camel coat", 3]))) {
      expect(line).not.toContain("6 x");
      expect(line).toContain('3 x "Camel coat"');
      expect(line).toContain("1st of each front, rest side-on");
    }
  });

  it("says the first piece of each of two products' sections", () => {
    for (const line of railLines(rail(["Camel coat", 3], ["Wool jacket", 2]))) {
      expect(line).toContain("1st of each front, rest side-on");
      expect(line).not.toContain(", 1st front");
    }
  });

  it("says 1st front for the one section of a segment", () => {
    for (const line of railLines(rail(["Camel coat", 3]))) {
      expect(line).toContain("hanging on hangers, 1st front, rest side-on");
    }
  });

  it("gives a piece that hangs alone no group words", () => {
    for (const line of railLines(rail(["Camel coat", 1]))) {
      expect(line).toContain("facing the viewer");
      expect(line).not.toContain("1st");
    }
  });
});
