import type {
  ArrangedFixture,
  ArrangedPiece,
  Arrangement,
  Product,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { ARRANGE_SYSTEM } from "../src/wall/arrange-prompt.ts";
import { CHECK_SYSTEM, checkUserText } from "../src/wall/check-prompt.ts";
import type { PromptBrand } from "../src/wall/render-arrangement.ts";
import { buildWallRenderPrompt } from "../src/wall/render-prompt.ts";
import { LIGHT } from "./support/wall-render.ts";

const product = (
  name: string,
  category: Product["category"],
  colorName: string,
): Product => ({
  id: name.toLowerCase().replaceAll(" ", "-"),
  name,
  category,
  colorName,
  fabric: "Leder",
  fabricLook: "smooth leather",
  imageUrl: "/x.webp",
  swatch: "#aabbcc",
});

const PRODUCTS: readonly Product[] = [
  product("Coat", "coat", "Camel"),
  product("Tote", "bag", "Black"),
  product("Loafers", "shoes", "Brown"),
  product("Belt", "belt", "Cognac"),
];
const BRAND: PromptBrand = { products: PRODUCTS };

const standing = (name: string): ArrangedPiece => ({
  product: name,
  display: "standing",
  quantity: 1,
});

const TABLE: ArrangedFixture = {
  type: "table",
  origin: "added",
  pieces: [
    standing("Tote"),
    standing("Loafers"),
    standing("Belt"),
    { product: "Coat", display: "folded_single", quantity: 1 },
  ],
};
const WALL: Arrangement = [TABLE];
const REFS = ["Tote", "Loafers", "Belt", "Coat"];

const prompt = (brand?: PromptBrand, arrangement: Arrangement = WALL): string =>
  buildWallRenderPrompt(
    REFS,
    LIGHT,
    undefined,
    arrangement,
    [],
    false,
    new Map(),
    brand,
  );

describe("the render prompt for a piece that stands", () => {
  it("names a bag upright and front facing, in its colour", () => {
    expect(prompt(BRAND)).toContain(
      '1 x "Tote" (as in image 3), a Black bag standing upright, front facing',
    );
  });

  it("names a pair of shoes side by side with the toes towards the viewer", () => {
    expect(prompt(BRAND)).toContain(
      '1 x "Loafers" (as in image 4), a pair of Brown shoes side by side, toes towards the viewer',
    );
  });

  it("names a belt rolled up with its buckle on top", () => {
    expect(prompt(BRAND)).toContain(
      '1 x "Belt" (as in image 5), a Cognac belt rolled up, its buckle on top',
    );
  });

  it("keeps the garment's own words, and says each accessory in a segment of its own", () => {
    const line = prompt(BRAND)
      .split("\n")
      .find((text) => text.startsWith("1. "));
    expect(line).toContain(
      '; 1 x "Coat" (as in image 6), one piece folded neatly',
    );
    expect(
      line?.match(/standing upright|side by side|rolled up/g),
    ).toHaveLength(3);
  });

  it("falls back to plain words for a brand that does not know the piece", () => {
    const text = prompt();
    expect(text).toContain(
      '1 x "Tote" (as in image 3), standing upright on its own',
    );
    expect(text).not.toContain("front facing");
  });

  it("leaves the ban on a mannequin's extras as it was", () => {
    const withMannequin: Arrangement = [
      ...WALL,
      {
        type: "mannequin",
        origin: "added",
        pieces: [
          { product: "Coat", display: "worn", quantity: 1, position: "top" },
        ],
      },
    ];
    expect(prompt(BRAND, withMannequin)).toContain(
      "A mannequin wears only the pieces its own line lists: no shoes, bags, jewellery or other accessories",
    );
  });
});

describe("the stocking prompt", () => {
  it("puts bags, shoes and belts on tables and shelves only, as `standing`, one each", () => {
    expect(ARRANGE_SYSTEM).toContain(
      "Bags, shoes and belts (categories `bag`, `shoes`, `belt`) are accessories: they go only on a `table` or `shelf`, always with display `standing` and `quantity` 1, one per slot, and never on a rail or a mannequin; a garment never takes `standing`. Accessories count as goods, so a table or shelf that carries one is not empty.",
    );
  });

  it("no longer says slot 0 takes every piece but bottoms and hats", () => {
    expect(ARRANGE_SYSTEM).toContain(
      "Slot 0 takes every piece but trousers, skirts, hats and accessories",
    );
  });
});

describe("the check prompt", () => {
  it("says a standing piece stands on its table or shelf, a bag upright and shoes as a pair", () => {
    expect(CHECK_SYSTEM).toContain(
      "A piece with display `standing` is a bag, a pair of shoes or a belt that stands on its table or shelf as an object: a bag upright, shoes as a pair, a belt rolled up.",
    );
  });

  it("keeps the extra piece kind for goods the plan does not show", () => {
    expect(CHECK_SYSTEM).toContain(
      "`extra_piece`: the render shows a garment, a folded stack, a bag, shoes or another product that the plan does not show.",
    );
  });

  it("gives the model the display, category and colour of the piece in the plan", () => {
    const text = checkUserText(WALL, PRODUCTS);
    expect(text).toContain(
      '{"product":"Tote","display":"standing","quantity":1,"category":"bag","colour":"Black"}',
    );
  });
});
