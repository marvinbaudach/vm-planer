import {
  collectionById,
  type Arrangement,
  type BrandStandards,
  type ArrangedPiece,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { MAX_MARKETING_PROMPT_CHARS } from "../src/higgsfield/models.ts";
import {
  FOLDED_TROUSERS_TAG,
  REST_LINE,
  arrangementSection,
} from "../src/wall/render-arrangement.ts";
import {
  buildWallRenderPrompt,
  colourNames,
} from "../src/wall/render-prompt.ts";
import { LIGHT } from "./support/wall-render.ts";

const [JACKET, TROUSERS, JEANS, VELVET, SHIRT, PULLOVER, POLO, KHAKI] = [
  "Anzugsakko Huge",
  "Anzughose Huge",
  "Jeans Delaware",
  "Veloursjacke Malbano",
  "Hemd Hank",
  "Polo-Pullover Lancione",
  "Polo Pallas",
  "Hose Kaiton",
];
const refs = [JACKET, TROUSERS, JEANS, VELVET, SHIRT, PULLOVER, POLO, KHAKI];
const piece = (
  product: string,
  display: ArrangedPiece["display"],
  quantity = 1,
  position?: ArrangedPiece["position"],
): ArrangedPiece => ({
  product,
  display,
  quantity,
  ...(position ? { position } : {}),
});
const front = (product: string) => piece(product, "hanging_front");
const side = (product: string) => piece(product, "hanging_side");
const stack = (product: string, quantity = 3) =>
  piece(product, "folded_stack", quantity);
const mannequin = (a: string, b: string): Arrangement[number] => ({
  type: "mannequin",
  origin: "added",
  pieces: [piece(a, "worn", 1, "top"), piece(b, "worn", 1, "bottom")],
});
const detected = (
  type: "rail" | "table" | "shelf",
  ...pieces: ArrangedPiece[]
): Arrangement[number] => ({ type, origin: "detected", pieces });
const c1: Arrangement = [
  mannequin(JACKET, TROUSERS),
  detected("rail", front(JACKET), side(TROUSERS), side(VELVET), front(SHIRT)),
  detected("table", stack(SHIRT), stack(POLO), stack(PULLOVER)),
  detected("shelf", stack(JEANS), stack(KHAKI), stack(PULLOVER), stack(JEANS)),
  detected("rail", front(JACKET), side(TROUSERS)),
  mannequin(VELVET, JEANS),
];
const fixtureAt = (index: number): Arrangement[number] => {
  const fixture = c1[index];
  if (fixture === undefined)
    throw new Error(`Fixture ${String(index)} is missing`);
  return fixture;
};
const c2: Arrangement = [
  fixtureAt(0),
  fixtureAt(1),
  fixtureAt(2),
  detected(
    "shelf",
    stack(JEANS),
    stack(KHAKI),
    stack(PULLOVER),
    stack(SHIRT),
    stack(POLO),
    stack(JEANS),
  ),
  detected("rail", front(JACKET), side(TROUSERS), front(SHIRT), side(VELVET)),
  fixtureAt(5),
];
// BOSS's hangers lengthen the display words of the rails (and bare adds a sentence it gives up
// first), so a room a few characters short of a form would move it: these pins of the forms use
// the standards without them (wall-render-boss-fidelity.test.ts and wall-render-boss-tiers.test.ts
// cover the hangers).
const standards: { -readonly [K in keyof BrandStandards]: BrandStandards[K] } =
  { ...collectionById("boss").standards };
delete standards.hangers;
const brand = {
  standards,
  products: collectionById("boss").products,
};
const colours = colourNames(
  collectionById("boss").products.map(({ name, colorName }) => ({
    name,
    colorName,
  })),
);
const prompt = (
  arrangement: Arrangement,
  note?: string,
  corrections: readonly string[] = [],
  withBrand = true,
  productRefs: readonly string[] = refs,
) =>
  buildWallRenderPrompt(
    productRefs,
    { ...LIGHT, kelvin: 3500 },
    note,
    arrangement,
    corrections,
    false,
    colours,
    withBrand ? brand : undefined,
  );
const fixtureLines = (value: string) =>
  value.split("\n").filter((line) => /^\d+\. /.test(line));
const total = (arrangement: Arrangement) =>
  arrangement
    .flatMap(({ pieces }) => pieces)
    .reduce((sum, item) => sum + item.quantity, 0);

describe("tight render prompt forms", () => {
  it("fits the BOSS run in tight with every fixture and lean product lines", () => {
    const result = prompt(c1);
    expect(result.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
    expect(fixtureLines(result)).toHaveLength(6);
    expect(result).not.toContain(REST_LINE);
    expect(fixtureLines(result)[4]).toContain('"Anzugsakko Huge"');
    expect(fixtureLines(result)[4]).toContain('"Anzughose Huge"');
    expect(fixtureLines(result)[4]).not.toContain('"Veloursjacke Malbano"');
    expect(fixtureLines(result)[4]).not.toContain('"Hemd Hank"');
    expect(result).toContain("Trousers hanging on a rail are each");
    expect(fixtureLines(result)[4]).toContain(
      `"Anzughose Huge" (${FOLDED_TROUSERS_TAG})`,
    );
    expect(result).toContain(
      'A fixture "of image 1" is ALREADY VISIBLE there:',
    );
    expect(result).toContain("Each product is the one its photo line shows.");
    expect(result).not.toContain("(as in image");
    expect(result).toContain("new mannequin (as the one in line 1)");
    expect(total(c1)).toBe(31);
    expect(result).toContain(
      `In total the arrangement has ${String(total(c1))} pieces:`,
    );
    expect(result).toContain(
      '- Image 3: "Anzugsakko Huge", colour Hellblau gestreift.',
    );
    expect(result).not.toContain("product photo of");
  });

  it.each([
    ["300-character note", "x".repeat(300), []],
    [
      "three 160-character corrections",
      undefined,
      ["a".repeat(160), "b".repeat(160), "c".repeat(160)],
    ],
  ])("keeps every fixture with a %s", (_label, note, corrections) => {
    expect(fixtureLines(prompt(c1, note, corrections))).toHaveLength(6);
  });

  it("pins tight-short wording", () => {
    const tight = arrangementSection(
      c1,
      refs,
      { legacy: 0, lean: 100000 },
      brand,
    ).lines;
    const tightCost = tight.reduce((sum, line) => sum + line.length + 1, 0);
    const section = arrangementSection(
      c1,
      refs,
      { legacy: 0, lean: tightCost - 1 },
      brand,
    );
    expect(section.form).toBe("tight-short");
    expect(section.lines.join("\n")).toContain(
      `In total the arrangement has ${String(total(c1))} pieces; each product appears only where the list above puts it, in exactly the number given there.`,
    );
  });

  it("pins bare wording without count or display words", () => {
    const tight = arrangementSection(
      c1,
      refs,
      { legacy: 0, lean: 100000 },
      brand,
    ).lines;
    const tightCost = tight.reduce((sum, line) => sum + line.length + 1, 0);
    const short = arrangementSection(
      c1,
      refs,
      { legacy: 0, lean: tightCost - 1 },
      brand,
    ).lines;
    const shortCost = short.reduce((sum, line) => sum + line.length + 1, 0);
    const section = arrangementSection(
      c1,
      refs,
      { legacy: 0, lean: shortCost - 1 },
      brand,
    );
    expect(section.form).toBe("bare");
    const text = section.lines.join("\n");
    expect(text).not.toContain("In total the arrangement has");
    expect(text).not.toContain("folded pieces stacked");
    expect(text).toContain('stack of 3 "Hemd Hank"');
    expect(text).toContain('"Anzugsakko Huge" as the top');
  });

  it("preserves free-text names and plural stack wording in tight lines", () => {
    const unusual = "Foo (as in image 3)";
    const arrangement: Arrangement = [
      detected("shelf", stack(unusual), stack(unusual)),
      detected("rail", front("one stack of socks")),
    ];
    const section = arrangementSection(arrangement, [unusual], {
      legacy: 0,
      lean: 10000,
    });
    expect(section.form).toBe("tight");
    expect(section.lines.join("\n")).toContain(
      '2 stacks of 3 "Foo (as in image 3)"',
    );
    expect(section.lines.join("\n")).toContain('"one stack of socks"');
    expect(section.lines.join("\n")).not.toContain("undefined");
  });

  it("keeps the tight legend on one line", () => {
    const lines = arrangementSection(
      c1,
      refs,
      { legacy: 0, lean: 10000 },
      brand,
    ).lines;
    const legend = lines.find((line) =>
      line.startsWith('A fixture "of image 1"'),
    );
    expect(legend).toBeDefined();
    expect(legend).not.toContain("\n");
  });

  it("fits all 21 occupied places", () => {
    const result = prompt(c2);
    expect(result.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
    expect(fixtureLines(result)).toHaveLength(6);
  });

  it("says display words once for a segment with two hung products", () => {
    const arrangement: Arrangement = [
      detected("rail", front(JACKET), front(POLO)),
    ];
    const section = arrangementSection(
      arrangement,
      refs,
      { legacy: 0, lean: 10000 },
      brand,
    );
    expect(section.form).toBe("tight");
    expect(section.lines).toContain(
      '1. clothing rail of image 1: 2 pieces on it: 1 x "Anzugsakko Huge" and 1 x "Polo Pallas", hanging on hangers, facing the viewer.',
    );
  });

  it("says that only the first of a hung group of three faces front", () => {
    const arrangement: Arrangement = [
      detected("rail", piece(JACKET, "hanging_front", 3)),
    ];
    const section = arrangementSection(
      arrangement,
      refs,
      { legacy: 0, lean: 10000 },
      brand,
    );
    expect(section.lines.join("\n")).toContain(
      `3 x "${JACKET}", hanging on hangers, 1st front, rest side-on.`,
    );
  });

  it("keeps the complete arrangement within budget with a planner note", () => {
    const boundary = prompt(c1, "x".repeat(300));
    expect(boundary.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
    expect(fixtureLines(boundary)).toHaveLength(6);
    expect(boundary).not.toContain(REST_LINE);
  });

  it("leaves the old wording alone when the full list fits", () => {
    const result = prompt([detected("rail", front(JACKET))]);
    expect(result).toContain("ALREADY VISIBLE in image 1 at this place");
    expect(result).toContain("(as in image");
    expect(result).toContain("product photo of");
  });

  it("accepts a legacy section whose cost exactly fills its room", () => {
    const arrangement: Arrangement = [detected("rail", front(JACKET))];
    const full = arrangementSection(arrangement, refs, 10000, brand);
    const exactCost = full.lines.reduce(
      (sum, line) => sum + line.length + 1,
      0,
    );
    expect(arrangementSection(arrangement, refs, exactCost, brand).form).toBe(
      "full",
    );
    expect(
      arrangementSection(arrangement, refs, exactCost - 1, brand).form,
    ).not.toBe("full");
  });

  it("uses the whole-arrangement total when bare must drop fixtures", () => {
    const longName = "a product name that takes room ".repeat(60);
    const tooLong: Arrangement = Array.from({ length: 6 }, (_, index) => ({
      type: "rail",
      origin: "detected",
      pieces: [piece(`${longName}${String(index)}`, "hanging_front", 3)],
    }));
    const result = prompt(tooLong, undefined, [], false, []);
    expect(result).toContain(REST_LINE);
    expect(result).toContain("In total the arrangement has 18 pieces");
    expect(result).toContain("Follow image 2 for the remaining fixtures");
    expect(result).toContain(
      "Keep every piece and every new fixture where image 2 shows it and at that size.",
    );
  });

  it("drops detected stocked fixtures from the right at prompt level", () => {
    const longName = "detected fixture product name ".repeat(60);
    const arrangement: Arrangement = Array.from({ length: 6 }, (_, index) =>
      detected("rail", front(`${longName}${String(index)}`)),
    );
    const result = prompt(arrangement, undefined, [], false, []);
    const lines = fixtureLines(result);
    expect(result).toContain(REST_LINE);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.length).toBeLessThan(arrangement.length);
    lines.forEach((line, index) => {
      expect(line).toContain(`${String(index + 1)}. clothing rail of image 1`);
    });
    expect(lines.at(-1)).toContain(
      `${String(lines.length)}. clothing rail of image 1`,
    );
    expect(result.indexOf(REST_LINE)).toBeGreaterThan(
      result.indexOf(lines.at(-1) ?? ""),
    );
  });

  it("numbers remaining mannequins after an earlier detected fixture is dropped", () => {
    const longName = "a product name that takes room ".repeat(60);
    const dropped: Arrangement = [
      detected("shelf", front(`${longName}left`)),
      mannequin(JACKET, TROUSERS),
      mannequin(VELVET, JEANS),
    ];
    const section = arrangementSection(dropped, [], { legacy: 0, lean: 1900 });
    expect(section.form).toBe("partial");
    expect(section.lines.join("\n")).toContain(
      "1. new mannequin (a full-body shop mannequin",
    );
    expect(section.lines.join("\n")).toContain(
      "2. new mannequin (as the one in line 1)",
    );
  });

  it("keeps the empty added fixture wording in tight forms", () => {
    const emptyAdded: Arrangement = [
      { type: "table", origin: "added", pieces: [] },
      { type: "mannequin", origin: "added", pieces: [] },
    ];
    const section = arrangementSection(emptyAdded, [], {
      legacy: 0,
      lean: 10000,
    });
    expect(section.lines.join("\n")).toContain(
      "new display table, not in image 1, standing where image 2 shows it: it stays empty.",
    );
    expect(section.lines.join("\n")).toContain(
      "new mannequin (a full-body shop mannequin with head, arms and legs, on a base plate), not in image 1, standing where image 2 shows it: it stays bare, without garments.",
    );
  });

  it("includes only applicable legend sentences", () => {
    const added: Arrangement = [
      { type: "rail", origin: "added", pieces: [front(JACKET)] },
    ];
    const withNoBrandOrRefs = arrangementSection(added, [JACKET], {
      legacy: 0,
      lean: 1000,
    });
    expect(withNoBrandOrRefs.lines.join("\n")).not.toContain("ALREADY VISIBLE");
    expect(withNoBrandOrRefs.lines.join("\n")).toContain(
      "Each product is the one its photo line shows.",
    );
    const noRefs = arrangementSection(added, [], { legacy: 0, lean: 1000 });
    expect(noRefs.lines).not.toContain(
      "Each product is the one its photo line shows.",
    );
    expect(
      arrangementSection(
        [{ ...fixtureAtFrom(added), origin: "detected" }],
        [],
        {
          legacy: 0,
          lean: 1000,
        },
      ).lines.join("\n"),
    ).toContain("ALREADY VISIBLE");
  });
});

function fixtureAtFrom(arrangement: Arrangement): Arrangement[number] {
  const fixture = arrangement[0];
  if (fixture === undefined) throw new Error("The arrangement has no fixture");
  return fixture;
}
