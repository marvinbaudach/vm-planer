import { collectionById, type Arrangement } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { MAX_MARKETING_PROMPT_CHARS } from "../src/higgsfield/models.ts";
import {
  COMPRESSED_FORMS,
  FOLDED_TROUSERS_NOTE,
  FOLDED_TROUSERS_TAG,
  arrangementSection,
} from "../src/wall/render-arrangement.ts";
import {
  buildWallRenderPrompt,
  colourNames,
} from "../src/wall/render-prompt.ts";
import {
  BOSS_FULL_RAILS_REFS,
  BOSS_FULL_RAILS_RUN,
} from "./support/boss-full-rails-run.ts";
import { BOSS_BAD_RUN_LIGHT } from "./support/boss-bad-run.ts";

const boss = collectionById("boss");
const brand = { standards: boss.standards, products: boss.products };
const TAGGED = `"Anzughose Huge" (${FOLDED_TROUSERS_TAG})`;
const railLines = (text: string): string[] =>
  text.split("\n").filter((line) => /^\d+\. clothing rail/.test(line));

describe("the BOSS render of the full-rails run: trousers hang folded", () => {
  const prompt = buildWallRenderPrompt(
    BOSS_FULL_RAILS_REFS,
    BOSS_BAD_RUN_LIGHT,
    undefined,
    BOSS_FULL_RAILS_RUN,
    [],
    false,
    colourNames(boss.products),
    boss,
  );

  it("stays within the cap, in the tight-short form with room left", () => {
    expect(prompt).toContain("In total the arrangement has 44 pieces;");
    expect(prompt.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
  });

  it("marks the trousers on the line of each rail, where they share a segment with the jackets", () => {
    const rails = railLines(prompt);
    expect(rails).toHaveLength(2);
    for (const line of rails) {
      expect(line).toContain(
        `${TAGGED} and 6 x "Veloursjacke Malbano", on slim black hangers, turned sideways to the viewer`,
      );
    }
  });

  it("still says the whole standard once, with the half length and the note", () => {
    expect(prompt).toContain(
      "Trousers hanging on a rail are each folded once over the bar of its slim black hanger (no clips), hanging at half length, legs together, slanting",
    );
    expect(prompt).toContain(`(${FOLDED_TROUSERS_NOTE})`);
  });
});

/** The sections of the run at every room the lean forms can be given, the first of each form. */
const sections = new Map<string, readonly string[]>();
for (let lean = 3500; lean > 0; lean -= 1) {
  const { form, lines } = arrangementSection(
    BOSS_FULL_RAILS_RUN,
    BOSS_FULL_RAILS_REFS,
    { legacy: 0, lean },
    brand,
  );
  if (!sections.has(form)) sections.set(form, lines);
}

describe("every compressed form of the BOSS full-rails run", () => {
  it.each(Object.keys(COMPRESSED_FORMS))(
    "says in the %s form that the trousers are folded, and the standard once",
    (form) => {
      const lines = sections.get(form);
      expect(lines).toBeDefined();
      const text = (lines ?? []).join("\n");
      expect(text).toContain(TAGGED);
      expect(text).toContain("hanging at half length");
      expect(text).toContain(`(${FOLDED_TROUSERS_NOTE})`);
    },
  );
});

/** The lines of the lean forms of an arrangement at every room, the first of each form that shows `needle`. */
const formsOf = (
  arrangement: Arrangement,
  refs: readonly string[],
  withBrand: typeof brand,
  needle = "",
): ReadonlyMap<string, string> => {
  const forms = new Map<string, string>();
  for (let lean = 3500; lean > 0; lean -= 1) {
    const { form, lines } = arrangementSection(
      arrangement,
      refs,
      { legacy: 0, lean },
      withBrand,
    );
    const text = lines.join("\n");
    if (!forms.has(form) && text.includes(needle)) forms.set(form, text);
  }
  return forms;
};

describe("a brand that hangs its trousers by clips never gets the folded mark", () => {
  const akris = collectionById("akris");
  const jacket = "Blouson Harina";
  const trousers = "Bundfaltenhose Fabri";
  const forms = formsOf(
    [
      {
        type: "rail",
        origin: "detected",
        pieces: [
          { product: jacket, display: "hanging_front", quantity: 2 },
          { product: trousers, display: "hanging_side", quantity: 2 },
        ],
      },
    ],
    [jacket, trousers],
    { standards: akris.standards, products: akris.products },
    "clothing rail",
  );

  it("still shows the rail in the three whole forms", () => {
    expect([...forms.keys()]).toEqual(
      expect.arrayContaining(["tight", "tight-short", "bare"]),
    );
  });

  it.each([...forms.keys()])(
    "leaves the trousers unmarked and named in the legend in the %s form",
    (form) => {
      const text = forms.get(form);
      expect(text).toBeDefined();
      expect(text).toContain("clothing rail");
      expect(text).not.toContain("(folded)");
      expect(text).toContain(`Trousers hanging on a rail ("${trousers}")`);
    },
  );
});

describe("BOSS trousers that do not hang are never marked folded", () => {
  const forms = formsOf(
    [
      {
        type: "mannequin",
        origin: "added",
        pieces: [
          {
            product: "Anzugsakko Huge",
            display: "worn",
            quantity: 1,
            position: "top",
          },
          {
            product: "Anzughose Huge",
            display: "worn",
            quantity: 1,
            position: "bottom",
          },
        ],
      },
      {
        type: "table",
        origin: "detected",
        pieces: [
          { product: "Anzughose Huge", display: "folded_stack", quantity: 3 },
        ],
      },
    ],
    BOSS_FULL_RAILS_REFS,
    brand,
  );

  it.each(Object.keys(COMPRESSED_FORMS))(
    "marks neither the stack nor the worn pair in the %s form",
    (form) => {
      const text = forms.get(form);
      expect(text).toBeDefined();
      expect(text).toContain("Anzughose Huge");
      expect(text).not.toContain(`(${FOLDED_TROUSERS_TAG})`);
    },
  );
});
