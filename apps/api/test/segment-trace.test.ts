import { describe, expect, it } from "vitest";
import { traceHoles, traceParts } from "../src/segment/trace.ts";
import { maskOf } from "./support/masks.ts";

function trace(rows: readonly string[]) {
  const { mask, width, height } = maskOf(rows);
  return traceParts(mask, width, height);
}

function holes(rows: readonly string[]) {
  const { mask, width, height } = maskOf(rows);
  return traceHoles(mask, width, height);
}

describe("traceParts", () => {
  it("gives a square four corners, clockwise from the top left", () => {
    const parts = trace(["......", ".###..", ".###..", ".###..", "......"]);
    expect(parts).toEqual([
      {
        pixels: 9,
        ring: [
          [1, 1],
          [4, 1],
          [4, 4],
          [1, 4],
        ],
      },
    ]);
  });

  it("traces one pixel as a unit square", () => {
    expect(trace(["#"])).toEqual([
      {
        pixels: 1,
        ring: [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      },
    ]);
  });

  it("gives an L-shape six corners", () => {
    const [part] = trace(["##..", "##..", "####", "####"]);
    expect(part?.pixels).toBe(12);
    expect(part?.ring).toEqual([
      [0, 0],
      [2, 0],
      [2, 2],
      [4, 2],
      [4, 4],
      [0, 4],
    ]);
  });

  it("traces the outer border only: a hole is left to traceHoles", () => {
    const parts = trace(["#####", "#...#", "#...#", "#####"]);
    expect(parts).toHaveLength(1);
    expect(parts[0]?.ring).toEqual([
      [0, 0],
      [5, 0],
      [5, 4],
      [0, 4],
    ]);
    expect(parts[0]?.pixels).toBe(14);
  });

  it("returns separate parts, the larger first", () => {
    const parts = trace(["##....#", "##....#", "......."]);
    expect(parts.map((part) => part.pixels)).toEqual([4, 2]);
    expect(parts[0]?.ring[0]).toEqual([0, 0]);
    expect(parts[1]?.ring).toEqual([
      [6, 0],
      [7, 0],
      [7, 2],
      [6, 2],
    ]);
  });

  it("keeps a part inside a hole as a part of its own", () => {
    const parts = trace(["#####", "#...#", "#.#.#", "#...#", "#####"]);
    expect(parts.map((part) => part.pixels)).toEqual([16, 1]);
  });

  it("reports a one-pixel speck as a part with one pixel", () => {
    const parts = trace(["###..", "###..", "....#"]);
    expect(parts.map((part) => part.pixels)).toEqual([6, 1]);
  });

  it("joins pixels that touch only at a corner into one part", () => {
    const parts = trace(["#..", ".#.", "..#"]);
    expect(parts).toHaveLength(1);
    expect(parts[0]?.pixels).toBe(3);
    expect(parts[0]?.ring).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
      [2, 2],
      [3, 2],
      [3, 3],
      [2, 3],
      [2, 2],
      [1, 2],
      [1, 1],
      [0, 1],
    ]);
  });

  it("follows a part that touches the edges of the image", () => {
    const parts = trace(["##", "##"]);
    expect(parts[0]?.ring).toEqual([
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
    ]);
  });

  it("returns nothing for an empty mask", () => {
    expect(trace(["...", "..."])).toEqual([]);
  });

  it("rejects a mask whose length does not fit", () => {
    expect(() => traceParts(new Uint8Array(5), 2, 2)).toThrow(RangeError);
  });
});

describe("traceHoles", () => {
  it("traces the border of a hole, clockwise from its top left", () => {
    expect(holes(["#####", "#...#", "#...#", "#####"])).toEqual([
      {
        pixels: 6,
        ring: [
          [1, 1],
          [4, 1],
          [4, 3],
          [1, 3],
        ],
      },
    ]);
  });

  it("finds no hole in a solid part or in a notch open to the edge", () => {
    expect(holes(["###", "###"])).toEqual([]);
    expect(holes(["#.#", "#.#", "###"])).toEqual([]);
    expect(holes(["...", "...", ".#."])).toEqual([]);
  });

  it("counts a one-pixel pinhole as a hole with one pixel", () => {
    expect(holes(["###", "#.#", "###"]).map((hole) => hole.pixels)).toEqual([
      1,
    ]);
  });

  it("returns separate holes, the larger first", () => {
    const found = holes(["#######", "#.#...#", "#.#...#", "#######"]);
    expect(found.map((hole) => hole.pixels)).toEqual([6, 2]);
    expect(found[1]?.ring).toEqual([
      [1, 1],
      [2, 1],
      [2, 3],
      [1, 3],
    ]);
  });

  it("leaves a part inside a hole out of the hole's ring", () => {
    const [hole] = holes(["#####", "#...#", "#.#.#", "#...#", "#####"]);
    expect(hole?.pixels).toBe(8);
    expect(hole?.ring).toEqual([
      [1, 1],
      [4, 1],
      [4, 4],
      [1, 4],
    ]);
  });

  it("keeps the inside of a loop closed by a diagonal join a hole", () => {
    const found = holes([".#.", "#.#", ".#."]);
    expect(found).toEqual([
      {
        pixels: 1,
        ring: [
          [1, 1],
          [2, 1],
          [2, 2],
          [1, 2],
        ],
      },
    ]);
  });

  it("returns nothing for an empty mask and rejects a bad length", () => {
    expect(holes(["...", "..."])).toEqual([]);
    expect(() => traceHoles(new Uint8Array(5), 2, 2)).toThrow(RangeError);
  });
});
