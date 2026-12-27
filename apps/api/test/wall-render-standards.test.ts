import {
  COLLECTIONS,
  collectionById,
  type ArrangedFixture,
  type ArrangedPiece,
  type Arrangement,
  type Product,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { MAX_MARKETING_PROMPT_CHARS } from "../src/higgsfield/models.ts";
import {
  MANNEQUIN_WORDS,
  REST_LINE,
  type PromptBrand,
} from "../src/wall/render-arrangement.ts";
import { buildWallRenderPrompt } from "../src/wall/render-prompt.ts";
import {
  LIGHT,
  MODEL_PATH,
  REGION,
  renderForm,
  setup,
} from "./support/wall-render.ts";
import { runJob } from "./support/wall-job.ts";

const product = (name: string, category: Product["category"]): Product => ({
  id: name.toLowerCase().replaceAll(" ", "-"),
  name,
  category,
  colorName: "Sand",
  fabric: "Wolle",
  fabricLook: "matte wool",
  imageUrl: "/x.webp",
  swatch: "#aabbcc",
});

const MANNEQUIN =
  "a matte sand-beige shop mannequin of a man, with a smooth faceless egg-shaped head";
const SHOES = "plain white leather low-top trainers";
const TROUSERS =
  "folded once over the bar of its hanger, the legs falling at a slant";

const PRODUCTS: readonly Product[] = [
  product("Suit jacket", "blazer"),
  product("Suit trousers", "trousers"),
  product("Chinos", "trousers"),
  product("Shirt", "shirt"),
];
const BRAND: PromptBrand = {
  standards: {
    mannequin: MANNEQUIN,
    mannequinShoes: SHOES,
    trousersHanging: TROUSERS,
  },
  products: PRODUCTS,
};

const piece = (
  name: string,
  display: ArrangedPiece["display"],
  quantity = 1,
  position?: ArrangedPiece["position"],
): ArrangedPiece => ({
  product: name,
  display,
  quantity,
  ...(position === undefined ? {} : { position }),
});

const dressed = (
  origin: ArrangedFixture["origin"] = "added",
): ArrangedFixture => ({
  type: "mannequin",
  origin,
  pieces: [
    piece("Suit jacket", "worn", 1, "top"),
    piece("Suit trousers", "worn", 1, "bottom"),
  ],
});
const RAIL: ArrangedFixture = {
  type: "rail",
  origin: "detected",
  pieces: [
    piece("Suit jacket", "hanging_front"),
    piece("Suit trousers", "hanging_side", 2),
    piece("Shirt", "hanging_side"),
  ],
};
const SHELF: ArrangedFixture = {
  type: "shelf",
  origin: "detected",
  pieces: [
    piece("Chinos", "folded_stack", 3),
    piece("Suit trousers", "folded_single"),
  ],
};
const WALL: Arrangement = [RAIL, SHELF, dressed()];
const REFS = ["Suit jacket", "Suit trousers", "Shirt", "Chinos"];

const linesOf = (
  arrangement: Arrangement,
  brand?: PromptBrand,
  note?: string,
): string[] =>
  buildWallRenderPrompt(
    REFS,
    LIGHT,
    note,
    arrangement,
    [],
    false,
    new Map(),
    brand,
  ).split("\n");

const NEW_MANNEQUIN_LINE = `new mannequin (${MANNEQUIN}), not in image 1, standing where image 2 shows it`;
const OWN_LINE =
  "Image 2 draws each new mannequin as a plain grey figure; render it as its own line describes it.";
const NO_EXTRAS_LISTED =
  "A mannequin wears only the pieces its own line lists and the shoes named there: no bags, jewellery or other accessories, no layer under or over a piece (no shirt, roll neck or turtleneck under a jacket), and no product listed on another fixture.";
const NO_EXTRAS_SKETCH = `A mannequin wears only the pieces image 2 shows on it and, on its feet, ${SHOES}: no bags, jewellery or other accessories, no layer under or over a piece (no shirt, roll neck or turtleneck under a jacket), and no product image 2 shows on another fixture.`;

describe("without standards the prompt is the plain one, character for character", () => {
  const plain = buildWallRenderPrompt(REFS, LIGHT, "Cosy.", WALL);

  it.each([
    ["no brand", undefined],
    ["a brand without the field", { products: PRODUCTS }],
    ["a brand with empty standards", { standards: {}, products: PRODUCTS }],
  ] as const)("for %s", (_name, brand) => {
    expect(
      buildWallRenderPrompt(
        REFS,
        LIGHT,
        "Cosy.",
        WALL,
        [],
        false,
        new Map(),
        brand,
      ),
    ).toBe(plain);
  });

  it("keeps the plain figure's words and the bare feet", () => {
    expect(plain).toContain(`new mannequin (${MANNEQUIN_WORDS})`);
    expect(plain).toContain("no shoes (plain bare feet)");
    expect(plain).not.toContain(OWN_LINE);
  });

  it("also for the setup prompt", () => {
    const setupPrompt = (brand?: PromptBrand): string =>
      buildWallRenderPrompt(
        [],
        LIGHT,
        undefined,
        WALL,
        [],
        true,
        new Map(),
        brand,
      );
    expect(setupPrompt({ products: PRODUCTS })).toBe(setupPrompt());
  });
});

describe("the new mannequin", () => {
  const lines = linesOf(WALL, BRAND);
  const line = lines.find((entry) => entry.includes("new mannequin (")) ?? "";

  it("is the brand's own, not the plain figure", () => {
    expect(line).toContain(NEW_MANNEQUIN_LINE);
    expect(lines.join("\n")).not.toContain(
      `new mannequin (${MANNEQUIN_WORDS})`,
    );
  });

  it("is said once to be drawn plain in image 2, right after the collage line", () => {
    const at = lines.findIndex((entry) => entry.startsWith("Image 2 shows"));
    expect(lines[at + 1]).toBe(OWN_LINE);
    expect(lines.filter((entry) => entry === OWN_LINE)).toHaveLength(1);
    // The drawing's own words stay.
    expect(lines[at]).toContain("a mannequin as a plain grey figure");
  });

  it("is not restyled when the mannequin is the photo's: no sentence, no words", () => {
    const text = linesOf([RAIL, dressed("detected")], BRAND).join("\n");
    expect(text).not.toContain(OWN_LINE);
    expect(text).not.toContain(MANNEQUIN);
    expect(text).toContain("mannequin ALREADY VISIBLE in image 1");
  });

  it("stays bare in its line when it carries nothing", () => {
    const bare: ArrangedFixture = {
      type: "mannequin",
      origin: "added",
      pieces: [],
    };
    const bareLine = linesOf([RAIL, bare], BRAND).find((entry) =>
      entry.includes("new mannequin ("),
    );
    expect(bareLine).toBe(
      `2. ${NEW_MANNEQUIN_LINE}: it stays bare, without garments.`,
    );
  });

  it("says nothing of its own line without a list", () => {
    const text = buildWallRenderPrompt(
      REFS,
      LIGHT,
      undefined,
      [],
      [],
      false,
      new Map(),
      BRAND,
    );
    expect(text).not.toContain(OWN_LINE);
    expect(text).not.toContain(MANNEQUIN);
  });
});

describe("a dressed mannequin", () => {
  const lines = linesOf(WALL, BRAND);
  const line = lines.find((entry) => entry.includes("new mannequin (")) ?? "";

  it("ends on its shoes, then that it wears nothing else", () => {
    expect(
      line.endsWith(
        `; on its feet ${SHOES}; it wears nothing else: nothing under a jacket or coat.`,
      ),
    ).toBe(true);
    expect(line).not.toContain("no shoes (plain bare feet)");
  });

  it("has the tail's ban allow the named shoes, and no 'plain figure' left", () => {
    const tail = lines.at(-1) ?? "";
    expect(tail).toContain(NO_EXTRAS_LISTED);
    expect(tail).not.toContain("The rest (feet, neck, chest)");
    expect(tail).not.toContain("no shoes,");
  });

  it("has the shorter ban when the list was cut and image 2 alone speaks", () => {
    const many: Arrangement = Array.from({ length: 24 }, (_, index) => ({
      type: "rail" as const,
      origin: "detected" as const,
      pieces: Array.from({ length: 24 }, (_unused, at) =>
        piece(
          `Suit jacket number ${String(index)} and ${String(at)} with a long name`,
          "hanging_side",
        ),
      ),
    }));
    const cut = linesOf([...many.slice(0, 20), dressed()], BRAND);
    expect(cut).toContain(REST_LINE);
    expect(cut.at(-1)).toContain(NO_EXTRAS_SKETCH);
  });

  it("with a planner's note takes the exemption in front of the shoes ban too", () => {
    const tail = linesOf(WALL, BRAND, "Cosy.").at(-1) ?? "";
    expect(tail).toContain(
      `Except for what the planner's note asks for, ${NO_EXTRAS_LISTED.charAt(0).toLowerCase()}${NO_EXTRAS_LISTED.slice(1)}`,
    );
  });

  it("keeps the shoes in the compact line, where the full line no longer fits", () => {
    const long = (at: number, pad: number): ArrangedFixture => ({
      type: "mannequin",
      origin: "added",
      pieces: [
        piece(`Suit jacket ${"w".repeat(pad)} ${String(at)}`, "worn", 1, "top"),
        piece(
          `Suit trousers ${"w".repeat(pad)} ${String(at)}`,
          "worn",
          1,
          "bottom",
        ),
      ],
    });
    // Walls of dressed mannequins, one more each time: where the full lines overflow the cap
    // and the compact ones fit, no line says "it wears nothing else" and all are listed.
    const wall = (count: number, pad: number): Arrangement =>
      Array.from({ length: count }, (_, at) => long(at, pad));
    const found = Array.from({ length: 12 }, (_, count) => count + 2)
      .flatMap((count) =>
        Array.from({ length: 40 }, (_, step) => wall(count, step * 3)),
      )
      .map((arrangement) => linesOf(arrangement, BRAND))
      .find(
        (all) =>
          !all.includes(REST_LINE) &&
          !all.some((entry) => entry.includes("it wears nothing else")),
      );
    expect(found).toBeDefined();
    const mannequins = (found ?? []).filter((entry) =>
      entry.includes("new mannequin ("),
    );
    expect(mannequins.length).toBeGreaterThan(1);
    for (const entry of mannequins) {
      expect(entry.endsWith(`; on its feet ${SHOES}.`)).toBe(true);
    }
  });

  it("stays within the character cap", () => {
    expect(lines.join("\n").length).toBeLessThanOrEqual(
      MAX_MARKETING_PROMPT_CHARS,
    );
  });
});

describe("only the standards a brand has change the words", () => {
  it("a brand with only a mannequin keeps the bare feet and today's ban", () => {
    const only: PromptBrand = {
      standards: { mannequin: MANNEQUIN },
      products: PRODUCTS,
    };
    const text = linesOf(WALL, only).join("\n");
    expect(text).toContain(NEW_MANNEQUIN_LINE);
    expect(text).toContain("no shoes (plain bare feet)");
    expect(text).toContain(
      "The rest (feet, neck, chest) stays the bare plain figure.",
    );
  });

  it("a brand with only shoes keeps the plain figure and names the shoes", () => {
    const only: PromptBrand = {
      standards: { mannequinShoes: SHOES },
      products: PRODUCTS,
    };
    const text = linesOf(WALL, only).join("\n");
    expect(text).toContain(`new mannequin (${MANNEQUIN_WORDS})`);
    expect(text).not.toContain(OWN_LINE);
    expect(text).toContain(`on its feet ${SHOES}`);
  });
});

describe("trousers on a rail", () => {
  const rail =
    linesOf(WALL, BRAND).find((entry) => entry.startsWith("1. ")) ?? "";

  it("are listed apart from the other hanging pieces and end 'each <hanging>'", () => {
    expect(rail).toContain(
      `1 x "Suit jacket" (as in image 3), hanging on hangers, facing the viewer; 2 x "Suit trousers" (as in image 4), hanging on hangers, turned sideways to the viewer, each ${TROUSERS}; 1 x "Shirt" (as in image 5), hanging on hangers, turned sideways to the viewer`,
    );
  });

  it("say it once and only for the trousers", () => {
    expect(rail.split(`each ${TROUSERS}`)).toHaveLength(2);
  });

  it("are not described so when folded on a shelf", () => {
    const shelf =
      linesOf(WALL, BRAND).find((entry) => entry.startsWith("2. ")) ?? "";
    expect(shelf).not.toContain("each ");
  });

  it("are not described so without the standard", () => {
    const plain = linesOf(WALL, {
      standards: { mannequin: MANNEQUIN },
      products: PRODUCTS,
    });
    expect(plain.join("\n")).not.toContain("each folded once");
  });

  it("are found by name in the brand's products only", () => {
    const text = linesOf(WALL, { ...BRAND, products: [] }).join("\n");
    expect(text).not.toContain(`each ${TROUSERS}`);
  });
});

describe("the setup prompt", () => {
  const setupLines = (brand?: PromptBrand): string[] =>
    buildWallRenderPrompt(
      [],
      LIGHT,
      undefined,
      [{ ...dressed(), pieces: [] }, RAIL],
      [],
      true,
      new Map(),
      brand,
    ).split("\n");

  it("gives the new mannequin the brand's words and keeps it bare", () => {
    const lines = setupLines(BRAND);
    expect(lines).toContain(
      `1. ${NEW_MANNEQUIN_LINE}: it stays bare, without garments.`,
    );
  });

  it("describes the drawing in the plain figure's words still", () => {
    expect(setupLines(BRAND).join("\n")).toContain(
      `(${MANNEQUIN_WORDS}, as a plain grey figure)`,
    );
  });
});

describe("POST /api/wall/render with a collection", () => {
  const spec = (extra: Record<string, unknown>) => ({
    region: REGION,
    light: LIGHT,
    refs: [],
    arrangement: WALL,
    ...extra,
  });
  const promptOf = async (extra: Record<string, unknown>): Promise<string> => {
    const { harness, image } = await setup();
    const response = await runJob(
      harness,
      "render",
      await renderForm({ spec: spec(extra) }),
    );
    expect(response.status).toBe(200);
    const [submitted] = image.to(MODEL_PATH);
    return String((submitted?.body as Record<string, unknown>)["prompt"]);
  };

  it("sends today's prompt without a collection", async () => {
    expect(await promptOf({})).toBe(
      buildWallRenderPrompt([], LIGHT, undefined, WALL),
    );
  });

  it("answers 400 for an unknown collection, before anything is submitted", async () => {
    const { harness, image } = await setup();
    const response = await harness.post(
      "render",
      await renderForm({ spec: spec({ collection: "nobody" }) }),
    );
    expect(response.status).toBe(400);
    expect(
      ((await response.json()) as { error: { code: string } }).error.code,
    ).toBe("invalid_input");
    expect(image.to(MODEL_PATH)).toHaveLength(0);
  });
});

describe("the four real brands", () => {
  const real = COLLECTIONS.slice(0, 4);

  /** A rail with the brand's trousers and first other piece, a mannequin dressed in two of its pieces. */
  const wallOf = (id: (typeof real)[number]["id"]): Arrangement => {
    const { products } = collectionById(id);
    const trousers = products.find(({ category }) => category === "trousers");
    const others = products.filter(({ category }) => category !== "trousers");
    return [
      {
        type: "rail",
        origin: "detected",
        pieces: [
          piece(others[0]?.name ?? "", "hanging_front"),
          piece(trousers?.name ?? "", "hanging_side", 2),
        ],
      },
      {
        type: "mannequin",
        origin: "added",
        pieces: [
          piece(others[1]?.name ?? "", "worn", 1, "top"),
          piece(trousers?.name ?? "", "worn", 1, "bottom"),
        ],
      },
    ];
  };

  it.each(real.map(({ id }) => id))(
    "%s: the standards stand where the contract says, within the cap",
    (id) => {
      const brand = collectionById(id);
      const wall = wallOf(id);
      const names = wall.flatMap((fixture) =>
        fixture.pieces.map((entry) => entry.product),
      );
      const prompt = buildWallRenderPrompt(
        [...new Set(names)],
        LIGHT,
        undefined,
        wall,
        [],
        false,
        new Map(),
        brand,
      );
      const standards = brand.standards;
      expect(prompt.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
      expect(prompt).toContain(
        `new mannequin (${String(standards?.mannequin)})`,
      );
      expect(prompt).toContain(
        `on its feet ${String(standards?.mannequinShoes)};`,
      );
      expect(prompt).toContain(`, each ${String(standards?.trousersHanging)}`);
      expect(prompt).not.toContain(MANNEQUIN_WORDS);
      // Said once for the rail's trousers, not for the pair the mannequin wears.
      expect(
        prompt.split(`, each ${String(standards?.trousersHanging)}`),
      ).toHaveLength(2);
    },
  );
});

describe("POST /api/wall/render with a brand that has standards", () => {
  it("writes the brand's mannequin and shoes into the prompt the service gets", async () => {
    const { harness, image } = await setup();
    const brand = collectionById("boss");
    const wall: Arrangement = [
      {
        type: "mannequin",
        origin: "added",
        pieces: [piece("Anzugsakko Huge", "worn", 1, "top")],
      },
    ];
    const response = await runJob(
      harness,
      "render",
      await renderForm({
        spec: {
          region: REGION,
          light: LIGHT,
          refs: [],
          arrangement: wall,
          collection: "boss",
        },
      }),
    );
    expect(response.status).toBe(200);
    const [submitted] = image.to(MODEL_PATH);
    const prompt = String(
      (submitted?.body as Record<string, unknown>)["prompt"],
    );
    expect(prompt).toContain(
      `new mannequin (${String(brand.standards?.mannequin)}), not in image 1`,
    );
    expect(prompt).toContain(
      `on its feet ${String(brand.standards?.mannequinShoes)}; it wears nothing else`,
    );
  });
});
