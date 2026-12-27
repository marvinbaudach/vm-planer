import {
  collectionById,
  type ArrangedFixture,
  type ArrangedPiece,
  type Arrangement,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { MAX_MARKETING_PROMPT_CHARS } from "../src/higgsfield/models.ts";
import { REST_LINE } from "../src/wall/render-arrangement.ts";
import {
  buildWallRenderPrompt,
  colourNames,
} from "../src/wall/render-prompt.ts";
import { LIGHT } from "./support/wall-render.ts";

const worn = (
  product: string,
  position: "top" | "bottom" | "head",
): ArrangedPiece => ({ product, display: "worn", quantity: 1, position });

const dressed = (): ArrangedFixture => ({
  type: "mannequin",
  origin: "added",
  pieces: [
    worn("Anzugsakko", "top"),
    worn("Anzughose", "bottom"),
    worn("Filzhut", "head"),
  ],
});

/** The sample's six fixtures stocked as in an earlier render: both mannequins dressed, the roll neck stacked on the shelf. */
const SAMPLE: Arrangement = [
  dressed(),
  {
    type: "rail",
    origin: "detected",
    pieces: [
      { product: "Tweedsakko", display: "hanging_front", quantity: 1 },
      { product: "Oxfordhemd", display: "hanging_side", quantity: 2 },
    ],
  },
  {
    type: "shelf",
    origin: "detected",
    pieces: [
      { product: "Rollkragenpullover", display: "folded_stack", quantity: 3 },
    ],
  },
  {
    type: "table",
    origin: "detected",
    pieces: [{ product: "Chino", display: "folded_single", quantity: 1 }],
  },
  {
    type: "rail",
    origin: "detected",
    pieces: [
      { product: "Chesterfield-Mantel", display: "hanging_front", quantity: 1 },
    ],
  },
  dressed(),
];

const brand = collectionById("boss");
const REFS = [
  "Anzugsakko",
  "Anzughose",
  "Filzhut",
  "Tweedsakko",
  "Oxfordhemd",
  "Rollkragenpullover",
  "Chino",
  "Chesterfield-Mantel",
];
const COLOURS = colourNames(
  brand.products.map(({ name, colorName }) => ({ name, colorName })),
);

const prompt = buildWallRenderPrompt(
  REFS,
  LIGHT,
  undefined,
  SAMPLE,
  [],
  false,
  COLOURS,
);
const lines = prompt.split("\n");
const mannequinLines = lines.filter((line) => line.includes("new mannequin"));

describe("the render prompt of two dressed mannequins next to a stacked roll neck", () => {
  it("lists every fixture inside the character cap", () => {
    expect(prompt.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
    expect(lines).not.toContain(REST_LINE);
    expect(lines.filter((line) => /^\d+\. /.test(line))).toHaveLength(6);
  });

  it("binds each mannequin to its own three pieces and to nothing else", () => {
    expect(mannequinLines).toHaveLength(2);
    for (const line of mannequinLines) {
      expect(line).toContain(
        'ONE single mannequin wearing all three pieces together ("Anzugsakko" (as in image 3) as the top, "Anzughose" (as in image 4) as the bottom and "Filzhut" (as in image 5) on its head), never two mannequins; it wears nothing else: no shoes (plain bare feet), nothing under a jacket or coat.',
      );
    }
  });

  it("keeps a product that is stocked elsewhere off the mannequins", () => {
    const shelf = lines.find((line) => line.includes("shelf unit"));
    expect(shelf).toContain("Rollkragenpullover");
    expect(mannequinLines.join("\n")).not.toContain("Rollkragenpullover");
    const closing = lines.at(-1) ?? "";
    expect(closing).toContain(
      "A mannequin wears only the pieces its own line lists: no shoes, bags, jewellery or other accessories, no layer under or over a piece (no shirt, roll neck or turtleneck under a jacket), and no product listed on another fixture. The rest (feet, neck, chest) stays the bare plain figure.",
    );
    expect(prompt).toContain(
      "Each product appears exactly that many times in total, only on the fixtures listed above, and nowhere else.",
    );
  });

  it("says the same of the mannequins when the list is shortened", () => {
    const long = SAMPLE.map((fixture) => ({
      ...fixture,
      pieces: fixture.pieces.map((entry) => ({
        ...entry,
        product: entry.product.padEnd(100, "x"),
      })),
    }));
    const names = long.flatMap((fixture) =>
      fixture.pieces.map((entry) => entry.product),
    );
    const cut = buildWallRenderPrompt(
      [...new Set(names)],
      LIGHT,
      undefined,
      long,
    );
    expect(cut).toContain(REST_LINE);
    expect(cut.split("\n").at(-1)).toContain(
      "and no product image 2 shows on another fixture. The rest (feet, neck, chest) stays the bare plain figure.",
    );
  });

  it("gives a mannequin without pieces no wearing clause", () => {
    const empty = buildWallRenderPrompt(REFS, LIGHT, undefined, [
      { type: "mannequin", origin: "added", pieces: [] },
    ]);
    expect(empty).toContain("it stays bare, without garments.");
    expect(empty).not.toContain("it wears nothing else");
  });
});
