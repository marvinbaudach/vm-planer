import type { ArrangedFixture, Arrangement } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { MAX_NOTE_CHARS } from "../src/wall/config.ts";
import { buildWallRenderPrompt } from "../src/wall/render-prompt.ts";

const LIGHT = { kelvin: 3500, intensity: 80 };

const HEAD = [
  "Image 1 shows an area of a shop wall.",
  "Image 2 shows the same area with new furniture drawn in plainly (a mannequin as a plain grey figure); the drawing fixes place and size, not the finish.",
  "Render only this new furniture photorealistically into image 1, at exactly the place and size image 2 shows: real materials, correct perspective, contact with the floor, light and shadows. Keep the architecture, the camera perspective and everything already visible in image 1 exactly as it is.",
  "Light: warm white light, high brightness (3500 K, 80 %).",
];
const CLOSING =
  "The furniture stays empty: no garments, no folded goods, no products and no decoration on it or anywhere else; a mannequin is bare; empty rails, rods, shelves and tables in image 1 stay empty. Add no furniture that image 2 does not show. Do not show drawn lines or grey placeholder figures. Do not remove anything visible in image 1. Do not add people. Do not add any text.";

describe("the setup prompt", () => {
  it("is the tested text without a note", () => {
    expect(buildWallRenderPrompt([], LIGHT, undefined, [], [], true)).toBe(
      [...HEAD, CLOSING].join("\n"),
    );
  });

  it("adds the note line and the exemption with a note", () => {
    expect(
      buildWallRenderPrompt([], LIGHT, "A  rotated\nrail.", [], [], true),
    ).toBe(
      [
        ...HEAD,
        "Note from the planner: A rotated rail.",
        `Except for what the planner's note asks for, t${CLOSING.slice(1)}`,
      ].join("\n"),
    );
  });

  it("counts a blank note as none", () => {
    expect(buildWallRenderPrompt([], LIGHT, " \n ", [], [], true)).toBe(
      buildWallRenderPrompt([], LIGHT, undefined, [], [], true),
    );
  });

  it("ignores the refs and the products of the arrangement", () => {
    const rail: ArrangedFixture = {
      type: "rail",
      origin: "added",
      pieces: [
        { product: "Camel coat", display: "hanging_front", quantity: 1 },
      ],
    };
    const arrangement: Arrangement = [rail];
    const prompt = buildWallRenderPrompt(
      ["Camel coat"],
      LIGHT,
      undefined,
      arrangement,
      [],
      true,
    );
    expect(prompt).toBe(
      buildWallRenderPrompt(
        [],
        LIGHT,
        undefined,
        [{ ...rail, pieces: [] }],
        [],
        true,
      ),
    );
    expect(prompt).not.toContain("Camel coat");
    expect(prompt).not.toContain("Image 3");
  });

  it("speaks of garments only to forbid them", () => {
    const prompt = buildWallRenderPrompt([], LIGHT, undefined, [], [], true);
    const [beforeBan] = prompt.split("The furniture stays empty");
    expect(beforeBan).not.toMatch(/garment|product|folded|hanging|worn/i);
  });

  it("stays within the cap with the longest note", () => {
    expect(
      buildWallRenderPrompt(
        [],
        { kelvin: 10000, intensity: 100 },
        "y".repeat(MAX_NOTE_CHARS),
        [],
        [],
        true,
      ).length,
    ).toBeLessThan(5000);
  });
});
