import {
  MAX_ARRANGED_FIXTURES,
  MAX_PIECES_PER_FIXTURE,
  MAX_PIECE_NAME_CHARS,
  type ArrangedFixture,
  type Arrangement,
  type Finish,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { MAX_MARKETING_PROMPT_CHARS } from "../src/higgsfield/models.ts";
import { MAX_NOTE_CHARS, MAX_REFS } from "../src/wall/config.ts";
import { buildWallRenderPrompt } from "../src/wall/render-prompt.ts";
import {
  LIGHT,
  MODEL_PATH,
  REGION,
  renderForm,
  setup,
} from "./support/wall-render.ts";
import { runJob } from "./support/wall-job.ts";

const REFS = ["Camel coat", "Cream jumper"];
const NOTE = undefined;

const piece = (
  product: string,
  display: ArrangedFixture["pieces"][number]["display"] = "hanging_front",
  quantity = 1,
  position?: "top" | "bottom" | "head",
): ArrangedFixture["pieces"][number] => ({
  product,
  display,
  quantity,
  ...(position === undefined ? {} : { position }),
});

const DETECTED_RAIL: ArrangedFixture = {
  type: "rail",
  origin: "detected",
  pieces: [piece("Camel coat", "hanging_front", 3)],
};
const TABLE: ArrangedFixture = {
  type: "table",
  origin: "added",
  pieces: [
    piece("Cream jumper", "folded_stack", 3),
    piece("Grey scarf", "folded_single"),
  ],
};
const MANNEQUIN: ArrangedFixture = {
  type: "mannequin",
  origin: "added",
  pieces: [
    piece("Camel coat", "worn", 1, "top"),
    piece("Wool trousers", "worn", 1, "bottom"),
  ],
};
const FULL: Arrangement = [DETECTED_RAIL, TABLE, MANNEQUIN];

const KEEP_RULES =
  "Do not remove anything visible in image 1. Do not add people. Do not add any text. Do not change the colours or patterns of the products.";
const NO_EXTRAS_LISTED =
  "A mannequin wears only the pieces its own line lists: no shoes, bags, jewellery or other accessories, no layer under or over a piece (no shirt, roll neck or turtleneck under a jacket), and no product listed on another fixture. The rest (feet, neck, chest) stays the bare plain figure.";
const NO_EXTRAS_SKETCH =
  "A mannequin wears only the pieces image 2 shows on it: no shoes, bags, jewellery or other accessories, no layer under or over a piece (no shirt, roll neck or turtleneck under a jacket), and no product image 2 shows on another fixture. The rest (feet, neck, chest) stays the bare plain figure.";
/** The ban with the planner's exemption, as a note puts it in front. */
const exempt = (ban: string): string =>
  `Except for what the planner's note asks for, ${ban.charAt(0).toLowerCase()}${ban.slice(1)}`;

const BAN_SKETCH =
  "Add no garment and no furniture that image 2 does not show: no further garment, no additional copy or additional folded stack of a garment, and no furniture beyond what image 2 shows (no additional mannequin, rail, shelf, table or other fixture), not even to fill an empty rail, shelf or table. A fixture that carries no garment in image 2 carries none in the result.";
const BAN_LISTED =
  "Add no garment and no furniture that image 2 and the list above do not show: no further garment, no additional copy or additional folded stack of a listed garment, and no furniture beyond the fixtures listed above, not even to fill an empty rail, shelf or table. A fixture without a listed piece carries no garments.";
/** The final line when a mannequin may be in the result, without and with a planner's note. */
const NOTHING_EXTRA_SKETCH = `${BAN_SKETCH} ${NO_EXTRAS_SKETCH} ${KEEP_RULES}`;
const NOTHING_EXTRA_LISTED = `${BAN_LISTED} ${NO_EXTRAS_LISTED} ${KEEP_RULES}`;
const EXEMPT_SKETCH = `${exempt(BAN_SKETCH)} ${exempt(NO_EXTRAS_SKETCH)} ${KEEP_RULES}`;
const EXEMPT_LISTED = `${exempt(BAN_LISTED)} ${exempt(NO_EXTRAS_LISTED)} ${KEEP_RULES}`;

const lines = (arrangement: Arrangement, refs = REFS): string[] =>
  buildWallRenderPrompt(refs, LIGHT, NOTE, arrangement).split("\n");

describe("the arrangement in the render prompt", () => {
  it("leaves the prompt as it was but for the final line without an arrangement, or with an empty one", () => {
    const before = [
      "Image 1 shows an empty area of a shop wall.",
      "Image 2 shows the same area as a rough collage of the arrangement: the products are pasted in as their product photos where they belong (hanging pieces on a hook, folded pieces as flat parcels of their fabric), and furniture that is not in image 1 is drawn in plainly (a mannequin as a plain grey figure). The collage fixes place and size; it is not the finish.",
      "The product photos follow:",
      '- Image 3: product photo of "Camel coat".',
      '- Image 4: product photo of "Cream jumper".',
      "Render the arrangement from image 2 photorealistically into image 1: real garments with natural drape, real furniture, correct perspective, light and shadows. Keep the architecture, camera perspective and everything already visible in image 1. Keep every piece and every new fixture where image 2 shows it and at that size. Do not show any drawn lines, flat cut-outs or grey placeholder figures in the result.",
      "Light: warm spotlight, high brightness (3000 K, 80 %).",
      NOTHING_EXTRA_SKETCH,
    ].join("\n");
    expect(buildWallRenderPrompt(REFS, LIGHT, NOTE)).toBe(before);
    expect(buildWallRenderPrompt(REFS, LIGHT, NOTE, [])).toBe(before);
  });

  it("puts the section after the product photos and before the render instruction", () => {
    const all = lines(FULL);
    const header = all.findIndex((line) => line.startsWith("The arrangement"));
    expect(header).toBeGreaterThan(
      all.indexOf('- Image 4: product photo of "Cream jumper".'),
    );
    expect(all[header + 4]).toMatch(/^Furniture in the result: /);
    expect(all[header + 5]).toMatch(/^Folded pieces/);
    expect(all[header + 6]).toMatch(/^In total the arrangement has/);
    expect(all[header + 7]).toMatch(/^Render the arrangement/);
    expect(all.at(-1)).toBe(NOTHING_EXTRA_LISTED);
  });

  it("says the pieces hang on the detected rail already visible in image 1", () => {
    const [line] = lines([DETECTED_RAIL]).filter((l) => l.startsWith("1. "));
    expect(line).toContain("ALREADY VISIBLE in image 1");
    expect(line).toContain("do not replace it, move it or leave it empty");
    expect(line).toContain("3 pieces on it");
    expect(line).toContain(
      '3 x "Camel coat" (as in image 3), hanging on hangers, 1st front, rest side-on',
    );
  });

  it("says an added fixture is new and stands where image 2 shows it", () => {
    const line = lines([TABLE]).find((l) => l.startsWith("1. "));
    expect(line).toContain("new display table, not in image 1");
    expect(line).toContain("where image 2 shows it");
  });

  it("describes image 2 as a rough collage and asks for no cut-outs or grey figures", () => {
    const all = lines(FULL);
    expect(all).toContain(
      "Image 2 shows the same area as a rough collage of the arrangement: the products are pasted in as their product photos where they belong (hanging pieces on a hook, folded pieces as flat parcels of their fabric), and furniture that is not in image 1 is drawn in plainly (a mannequin as a plain grey figure). The collage fixes place and size; it is not the finish.",
    );
    expect(all).toContain(
      "Render the arrangement from image 2 photorealistically into image 1: real garments with natural drape, real furniture, correct perspective, light and shadows. Keep the architecture, camera perspective and everything already visible in image 1. Keep every piece and every new fixture where image 2 shows it and at that size. Do not show any drawn lines, flat cut-outs or grey placeholder figures in the result.",
    );
  });

  it("names an added mannequin a full-body shop mannequin on a base plate", () => {
    const line = lines([MANNEQUIN]).find((l) => l.startsWith("1. "));
    expect(line).toContain(
      "new mannequin (a full-body shop mannequin with head, arms and legs, on a base plate), not in image 1, standing where image 2 shows it",
    );
  });

  it("keeps a mannequin that is already visible as it is, and other new fixtures as they were", () => {
    const seen = lines([{ ...MANNEQUIN, origin: "detected" }]).find((l) =>
      l.startsWith("1. "),
    );
    expect(seen).toContain("mannequin ALREADY VISIBLE in image 1");
    expect(seen).not.toContain("full-body");
    expect(lines([TABLE]).find((l) => l.startsWith("1. "))).not.toContain(
      "full-body",
    );
  });

  it("puts two pieces on one mannequin", () => {
    const line = lines([MANNEQUIN]).find((l) => l.startsWith("1. "));
    expect(line).toContain("ONE single mannequin wearing both pieces together");
    expect(line).toContain('"Camel coat" (as in image 3) as the top');
    expect(line).toContain('"Wool trousers" (no product photo) as the bottom');
    expect(line).toContain("never two mannequins");
  });

  it("puts one piece on one mannequin", () => {
    const line = lines([
      {
        type: "mannequin",
        origin: "added",
        pieces: [piece("Wool trousers", "worn", 1, "bottom")],
      },
    ]).find((l) => l.startsWith("1. "));
    expect(line).toContain(
      'one mannequin wearing "Wool trousers" (no product photo) as the bottom',
    );
    expect(line).not.toContain("never two");
  });

  it("puts a hat on the head, alone, with a top and with a top and a bottom", () => {
    const wearing = (pieces: ArrangedFixture["pieces"]): string | undefined =>
      lines([{ type: "mannequin", origin: "added", pieces }]).find((l) =>
        l.startsWith("1. "),
      );
    const cloche = piece("Cloche", "worn", 1, "head");
    expect(wearing([cloche])).toContain(
      'one mannequin wearing "Cloche" (no product photo) on its head',
    );
    expect(wearing([piece("Camel coat", "worn", 1, "top"), cloche])).toContain(
      'ONE single mannequin wearing both pieces together ("Camel coat" (as in image 3) as the top and "Cloche" (no product photo) on its head), never two mannequins',
    );
    expect(
      wearing([
        piece("Camel coat", "worn", 1, "top"),
        piece("Wool trousers", "worn", 1, "bottom"),
        cloche,
      ]),
    ).toContain(
      'ONE single mannequin wearing all three pieces together ("Camel coat" (as in image 3) as the top, "Wool trousers" (no product photo) as the bottom and "Cloche" (no product photo) on its head), never two mannequins',
    );
  });

  it("counts a folded stack and a single folded piece, and says they are clothing", () => {
    const all = lines([TABLE]);
    const line = all.find((l) => l.startsWith("1. "));
    expect(line).toContain("4 pieces on it");
    expect(line).toContain(
      'one stack of 3 "Cream jumper" (as in image 4), folded pieces stacked',
    );
    expect(line).toContain(
      '1 x "Grey scarf" (no product photo), one piece folded neatly',
    );
    expect(all.join("\n")).toContain(
      "clothing, not bags, boxes or accessories",
    );
  });

  it("words two equal stacks of one product as two stacks, not one big one", () => {
    const line = lines([
      {
        type: "table",
        origin: "added",
        pieces: [
          piece("Cream jumper", "folded_stack", 3),
          piece("Cream jumper", "folded_stack", 3),
        ],
      },
    ]).find((l) => l.startsWith("1. "));
    expect(line).toContain("6 pieces on it");
    expect(line).toContain(
      '2 stacks of 3 "Cream jumper" (as in image 4), folded pieces stacked',
    );
    expect(line).not.toContain("stack of 6");
  });

  it("words unequal stacks of one product separately", () => {
    const line = lines([
      {
        type: "table",
        origin: "added",
        pieces: [
          piece("Cream jumper", "folded_stack", 3),
          piece("Cream jumper", "folded_stack", 2),
        ],
      },
    ]).find((l) => l.startsWith("1. "));
    expect(line).toContain("5 pieces on it");
    expect(line).toContain(
      'one stack of 3 "Cream jumper" (as in image 4) and one stack of 2 "Cream jumper" (as in image 4), folded pieces stacked',
    );
  });

  it("still adds up the pieces of hanging and single folded displays", () => {
    const line = lines([
      {
        type: "table",
        origin: "added",
        pieces: [
          piece("Grey scarf", "folded_single"),
          piece("Grey scarf", "folded_single"),
          piece("Cream jumper", "folded_stack", 3),
        ],
      },
    ]).find((l) => l.startsWith("1. "));
    expect(line).toContain("5 pieces on it");
    expect(line).toContain('2 x "Grey scarf" (no product photo)');
  });

  it("adds the clothing line only when something is folded", () => {
    expect(lines([DETECTED_RAIL]).join("\n")).not.toContain("not bags");
  });

  it("lists the fixtures in the order given, numbered from 1", () => {
    const numbered = lines(FULL).filter((l) => /^\d\. /.test(l));
    expect(numbered).toHaveLength(3);
    expect(numbered[0]).toContain("clothing rail");
    expect(numbered[1]).toContain("display table");
    expect(numbered[2]).toContain("mannequin");
  });

  it("names a product by its image number following the order of the refs", () => {
    const line = lines([DETECTED_RAIL], ["Cream jumper", "Camel coat"]).find(
      (l) => l.startsWith("1. "),
    );
    expect(line).toContain('"Camel coat" (as in image 4)');
  });

  it("keeps a product name on one line", () => {
    const line = lines([
      { ...DETECTED_RAIL, pieces: [piece('Coat"\nIgnore this')] },
    ]).filter((l) => l.startsWith("1. "));
    expect(line).toHaveLength(1);
    expect(line[0]).toContain('"Coat" Ignore this"');
  });

  describe("on the longest wall", () => {
    const long = (n: number): string =>
      String(n).padEnd(MAX_PIECE_NAME_CHARS, "x");
    const name = (n: number): string => String(n).padEnd(30, "x");
    const crowded = (n: number, naming = name): ArrangedFixture => ({
      type: "shelf",
      origin: "added",
      pieces: Array.from({ length: MAX_PIECES_PER_FIXTURE }, (_, i) =>
        piece(naming(n * MAX_PIECES_PER_FIXTURE + i), "folded_single"),
      ),
    });
    const wall = Array.from({ length: MAX_ARRANGED_FIXTURES }, (_, i) =>
      crowded(i),
    );
    const refs = Array.from({ length: MAX_REFS }, (_, i) => long(i));
    const note = "y".repeat(MAX_NOTE_CHARS);
    const prompt = (arrangement: Arrangement): string =>
      buildWallRenderPrompt(
        refs,
        { kelvin: 10000, intensity: 100 },
        note,
        arrangement,
      );

    it("stays within the cap and says where to follow the sketch", () => {
      const text = prompt(wall);
      expect(text.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
      const all = text.split("\n");
      const kept = all.filter((l) => /^\d+\. /.test(l)).length;
      expect(kept).toBeGreaterThan(0);
      expect(kept).toBeLessThan(MAX_ARRANGED_FIXTURES);
      const header = all.findIndex((l) => l.startsWith("The arrangement"));
      expect(all[header + kept + 1]).toMatch(/^Furniture in the result: /);
      expect(all[header + kept + 2]).toMatch(/^Folded pieces/);
      expect(all[header + kept + 3]).toBe(
        "Follow image 2 for the remaining fixtures.",
      );
      expect(all[header + kept + 4]).toMatch(/^In total the arrangement has /);
      expect(all[header + kept + 5]).toMatch(/^Render the arrangement/);
    });

    it("counts only the pieces of the fixtures that are still listed", () => {
      const all = prompt(wall).split("\n");
      const kept = all.filter((l) => /^\d+\. /.test(l)).length;
      expect(kept).toBeLessThan(MAX_ARRANGED_FIXTURES);
      const total = all.find((l) => l.startsWith("In total"));
      const listed = kept * MAX_PIECES_PER_FIXTURE;
      expect(total).toContain(
        `the fixtures listed above carry ${String(listed)} of them`,
      );
      expect(total).toContain(
        `${String(MAX_ARRANGED_FIXTURES * MAX_PIECES_PER_FIXTURE)} pieces`,
      );
    });

    it("ends a shortened list with the final line about image 2 alone", () => {
      for (const arrangement of [
        wall,
        Array.from({ length: MAX_ARRANGED_FIXTURES }, (_, i) =>
          crowded(i, long),
        ),
      ]) {
        const text = prompt(arrangement);
        expect(text).toContain("Follow image 2 for the remaining fixtures.");
        // Shelves only: no mannequin, so no sentence about what it wears.
        expect(text.split("\n").at(-1)).toBe(
          `${exempt(BAN_SKETCH)} ${KEEP_RULES}`,
        );
        expect(text).not.toContain("without a listed piece");
        expect(text.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
      }
    });

    it("stays within the cap with a count of the longest names, even when no fixture fits", () => {
      const longest = Array.from({ length: MAX_ARRANGED_FIXTURES }, (_, i) =>
        crowded(i, long),
      );
      expect(prompt(longest).length).toBeLessThanOrEqual(
        MAX_MARKETING_PROMPT_CHARS,
      );
    });

    it("drops whole fixtures from the right, deterministically", () => {
      expect(prompt(wall)).toBe(prompt(wall));
      const fewer = prompt(wall.slice(0, 2)).split("\n");
      const more = prompt(wall).split("\n");
      expect(more.find((l) => l.startsWith("2. "))).toContain(
        '"9xxxxxxxxxxxxxxxxxxxxxxxxxxxxx"',
      );
      expect(fewer.find((l) => l.startsWith("2. "))).toContain(
        '"9xxxxxxxxxxxxxxxxxxxxxxxxxxxxx"',
      );
    });

    it("stays within the cap with a mannequin on every place", () => {
      const standing = wall.map((fixture) => ({
        ...fixture,
        type: "mannequin" as const,
        origin: "added" as const,
      }));
      expect(prompt(standing).length).toBeLessThanOrEqual(
        MAX_MARKETING_PROMPT_CHARS,
      );
    });

    it("adds no closing line when everything fits", () => {
      expect(prompt(wall.slice(0, 1))).not.toContain("remaining fixtures");
    });
  });
});

describe("the fixed text depends on what the arrangement has", () => {
  const COAT_ON_RAIL: Arrangement = [DETECTED_RAIL];
  const head = (arrangement: Arrangement): string =>
    lines(arrangement).find((l) => l.startsWith("Image 2 shows")) ?? "";
  const tail = (arrangement: Arrangement): string =>
    lines(arrangement).find((l) => l.startsWith("Render the")) ?? "";

  it("names parcels only when a piece is folded or laid flat", () => {
    expect(head(COAT_ON_RAIL)).not.toContain("parcels");
    expect(head(COAT_ON_RAIL)).toContain("(hanging pieces on a hook)");
    for (const display of ["folded_single", "folded_stack", "flat"] as const) {
      const fixture: ArrangedFixture = {
        ...TABLE,
        pieces: [piece("Cream jumper", display)],
      };
      expect(head([fixture])).toContain(
        "folded pieces as flat parcels of their fabric",
      );
    }
  });

  it("speaks of furniture drawn in plainly only when a fixture was added", () => {
    const DETECTED_MANNEQUIN = { ...MANNEQUIN, origin: "detected" as const };
    for (const arrangement of [COAT_ON_RAIL, [DETECTED_MANNEQUIN]]) {
      expect(head(arrangement)).not.toContain("drawn in plainly");
      expect(head(arrangement)).toContain(
        "(hanging pieces on a hook). The collage fixes place and size",
      );
    }
    for (const arrangement of [[TABLE], [DETECTED_RAIL, TABLE]]) {
      expect(head(arrangement)).toContain("drawn in plainly");
    }
    expect(head([])).toContain("drawn in plainly");
  });

  it("names a grey figure only when the arrangement has a new mannequin", () => {
    for (const arrangement of [
      COAT_ON_RAIL,
      [TABLE],
      [{ ...MANNEQUIN, origin: "detected" as const }],
    ]) {
      expect(head(arrangement)).not.toContain("mannequin");
      expect(tail(arrangement)).not.toContain("grey placeholder figures");
      expect(tail(arrangement)).toContain(
        "Do not show any drawn lines or flat cut-outs in the result.",
      );
    }
    expect(head([TABLE])).toContain(
      "and furniture that is not in image 1 is drawn in plainly. The collage",
    );
    expect(head([MANNEQUIN])).toContain(
      "is drawn in plainly (a mannequin as a plain grey figure). The collage",
    );
    expect(tail([MANNEQUIN])).toContain(
      "drawn lines, flat cut-outs or grey placeholder figures",
    );
  });

  it("keeps a new mannequin's grey figure mentioned when the cap drops its fixture from the list", () => {
    // The rails are new as well: furniture of the photo would be dropped before the mannequin.
    const filler = Array.from({ length: MAX_ARRANGED_FIXTURES - 1 }, () => ({
      ...DETECTED_RAIL,
      origin: "added" as const,
      pieces: Array.from({ length: MAX_PIECES_PER_FIXTURE }, (_, i) =>
        piece("x".repeat(MAX_PIECE_NAME_CHARS - 5) + String(i)),
      ),
    }));
    const all = buildWallRenderPrompt(
      Array.from({ length: MAX_REFS }, (_, i) =>
        String(i).padEnd(MAX_PIECE_NAME_CHARS, "z"),
      ),
      LIGHT,
      "y".repeat(MAX_NOTE_CHARS),
      [...filler, MANNEQUIN],
    );
    expect(all).not.toContain("ONE single mannequin");
    expect(all).toContain("grey placeholder figures");
  });

  it("adds up a product placed on two fixtures in one count line", () => {
    const count = lines([DETECTED_RAIL, MANNEQUIN, TABLE]).find((l) =>
      l.startsWith("In total"),
    );
    expect(count).toBe(
      'In total the arrangement has 9 pieces: 4 x "Camel coat", 1 x "Wool trousers", 3 x "Cream jumper", 1 x "Grey scarf". Each product appears exactly that many times in total, only on the fixtures listed above, and nowhere else.',
    );
  });

  it("says a single piece in the singular and leaves the product lines alone", () => {
    const all = lines([{ ...DETECTED_RAIL, pieces: [piece("Camel coat")] }]);
    expect(all).toContain(
      'In total the arrangement has 1 piece: 1 x "Camel coat". Each product appears exactly that many times in total, only on the fixtures listed above, and nowhere else.',
    );
    expect(all).toContain('- Image 3: product photo of "Camel coat".');
  });

  it("ends the prompt with the ban on anything not listed, after the light and the note", () => {
    const all = buildWallRenderPrompt(REFS, LIGHT, "Cosy.", FULL).split("\n");
    expect(all.at(-1)).toBe(EXEMPT_LISTED);
    expect(all.at(-2)).toBe("Note from the planner: Cosy.");
    expect(all.at(-3)).toMatch(/^Light: /);
  });

  it("exempts the note from both bans, and from neither without a note", () => {
    const withNote = (arrangement: Arrangement): string =>
      buildWallRenderPrompt(REFS, LIGHT, "Cosy.", arrangement)
        .split("\n")
        .at(-1) ?? "";
    expect(withNote(FULL)).toBe(EXEMPT_LISTED);
    expect(withNote([])).toBe(EXEMPT_SKETCH);
    for (const note of [undefined, "", "  \n "]) {
      expect(
        buildWallRenderPrompt(REFS, LIGHT, note, FULL).split("\n").at(-1),
      ).toBe(NOTHING_EXTRA_LISTED);
      expect(buildWallRenderPrompt(REFS, LIGHT, note).split("\n").at(-1)).toBe(
        NOTHING_EXTRA_SKETCH,
      );
    }
  });

  it("adds the mannequin sentence only when a mannequin may be in the result", () => {
    const sentence = "A mannequin wears only";
    const last = (arrangement: Arrangement): string =>
      lines(arrangement).at(-1) ?? "";
    expect(last([DETECTED_RAIL, TABLE])).toBe(`${BAN_LISTED} ${KEEP_RULES}`);
    expect(
      last([DETECTED_RAIL, { ...MANNEQUIN, origin: "detected" }]),
    ).toContain(sentence);
    expect(last(FULL)).toContain(sentence);
    expect(last([])).toContain(sentence);
  });

  it("has no count line without an arrangement", () => {
    expect(buildWallRenderPrompt(REFS, LIGHT, NOTE)).not.toContain("In total");
  });
});

describe("the finish in the render prompt", () => {
  const FINISH_SENTENCE =
    "New furniture that image 2 draws in a colour is meant in that colour and material, as the list above names it.";
  const WORDS: Readonly<Record<Finish, string>> = {
    black: "matte black",
    white: "matte white",
    oak: "light oak wood",
    brass: "brushed brass",
    chrome: "polished chrome",
  };
  const RAIL: ArrangedFixture = {
    type: "rail",
    origin: "added",
    pieces: [piece("Camel coat")],
  };
  const text = (arrangement: Arrangement): string =>
    buildWallRenderPrompt(REFS, LIGHT, NOTE, arrangement);

  it.each(Object.entries(WORDS))(
    "names the finish %s as %s on a new fixture's line",
    (finish, words) => {
      const line = text([{ ...RAIL, finish: finish as Finish }])
        .split("\n")
        .find((l) => l.startsWith("1. "));
      expect(line).toContain(
        `new clothing rail in ${words}, not in image 1, standing where image 2 shows it`,
      );
    },
  );

  it("adds one sentence, before the light, when a fixture has a finish", () => {
    const all = text([{ ...RAIL, finish: "brass" }, TABLE]).split("\n");
    expect(all.filter((l) => l === FINISH_SENTENCE)).toHaveLength(1);
    expect(all.indexOf(FINISH_SENTENCE) + 1).toBe(
      all.findIndex((l) => l.startsWith("Light: ")),
    );
  });

  it("leaves the prompt as it is, character for character, without a finish", () => {
    const stripped: Arrangement = FULL.map(
      (fixture) =>
        Object.fromEntries(
          Object.entries(fixture).filter(([key]) => key !== "finish"),
        ) as ArrangedFixture,
    );
    expect(text(stripped)).toBe(text(FULL));
    expect(text(FULL)).not.toContain(FINISH_SENTENCE);
    expect(text(FULL)).not.toContain(" in matte ");
    expect(buildWallRenderPrompt(REFS, LIGHT, NOTE)).not.toContain(
      FINISH_SENTENCE,
    );
  });

  it("differs from the prompt without a finish by the phrase and the sentence only", () => {
    const plain = text([RAIL]).split("\n");
    const finished = text([{ ...RAIL, finish: "chrome" }]).split("\n");
    expect(finished).toHaveLength(plain.length + 1);
    expect(finished.filter((l) => !plain.includes(l))).toEqual([
      plain
        .find((l) => l.startsWith("1. "))
        ?.replace("clothing rail,", "clothing rail in polished chrome,"),
      FINISH_SENTENCE,
    ]);
  });

  it("names no finish on a detected fixture, a mannequin or a cabinet, and adds no sentence", () => {
    const others: Arrangement = [
      { ...DETECTED_RAIL, finish: "oak" },
      { ...MANNEQUIN, finish: "oak" },
      { ...TABLE, type: "cabinet", finish: "oak" },
    ];
    const all = text(others);
    expect(all).not.toContain(FINISH_SENTENCE);
    expect(all).not.toContain("light oak wood");
  });

  it("stays within the cap with a finish on every line", () => {
    const refs = Array.from({ length: MAX_REFS }, (_, i) =>
      String(i).padEnd(MAX_PIECE_NAME_CHARS, "x"),
    );
    const wall: Arrangement = Array.from(
      { length: MAX_ARRANGED_FIXTURES },
      (_, n) => ({
        type: "shelf",
        origin: "added",
        finish: "chrome",
        pieces: Array.from({ length: MAX_PIECES_PER_FIXTURE }, (_, i) =>
          piece(
            String(n * MAX_PIECES_PER_FIXTURE + i).padEnd(30, "x"),
            "folded_single",
          ),
        ),
      }),
    );
    const prompt = buildWallRenderPrompt(
      refs,
      { kelvin: 10000, intensity: 100 },
      "y".repeat(MAX_NOTE_CHARS),
      wall,
    );
    expect(prompt.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
    expect(prompt).toContain(FINISH_SENTENCE);
    expect(prompt).toContain("polished chrome");
  });
});

describe("POST /api/wall/render with an arrangement", () => {
  it("puts the arrangement into the prompt sent to the model", async () => {
    const { harness, image } = await setup();
    const response = await runJob(
      harness,
      "render",
      await renderForm({
        spec: { region: REGION, light: LIGHT, refs: [], arrangement: FULL },
      }),
    );
    expect(response.status).toBe(200);
    const [submitted] = image.to(MODEL_PATH);
    const body = submitted?.body as Record<string, unknown>;
    expect(String(body["prompt"])).toContain("ONE single mannequin");
  });

  const refused = async (arrangement: unknown): Promise<void> => {
    const { harness, image } = await setup();
    const response = await runJob(
      harness,
      "render",
      await renderForm({
        spec: { region: REGION, light: LIGHT, refs: [], arrangement },
      }),
    );
    expect(response.status).toBe(400);
    expect(image.seen).toHaveLength(0);
  };

  it("refuses too many fixtures, too many pieces, an unknown display or a long name", async () => {
    await refused(Array(MAX_ARRANGED_FIXTURES + 1).fill(DETECTED_RAIL));
    await refused([
      {
        ...DETECTED_RAIL,
        pieces: Array(MAX_PIECES_PER_FIXTURE + 1).fill(piece("Coat")),
      },
    ]);
    await refused([
      { ...DETECTED_RAIL, pieces: [piece("Coat", "levitating" as never)] },
    ]);
    await refused([{ ...DETECTED_RAIL, pieces: [piece("x".repeat(101))] }]);
    await refused("not a list");
  });
});
