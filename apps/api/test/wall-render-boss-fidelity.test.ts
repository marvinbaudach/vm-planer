import {
  COLLECTIONS,
  collectionById,
  type Arrangement,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { MAX_MARKETING_PROMPT_CHARS } from "../src/higgsfield/models.ts";
import { DISPLAY_WORDS } from "../src/probe/prompts.ts";
import { checkHangingRule, checkStandards } from "../src/wall/check-prompt.ts";
import {
  FOLDED_TROUSERS_NOTE,
  REST_LINE,
  displayWords,
  hangersSentence,
} from "../src/wall/render-arrangement.ts";
import {
  buildWallRenderPrompt,
  colourNames,
} from "../src/wall/render-prompt.ts";
import { wallFor } from "./support/brand-wall.ts";
import {
  BOSS,
  BOSS_BAD_RUN,
  BOSS_BAD_RUN_COLOURS,
  BOSS_BAD_RUN_LIGHT,
  BOSS_BAD_RUN_REFS,
} from "./support/boss-bad-run.ts";

const standards = BOSS.standards;
const HANGERS_SENTENCE = hangersSentence(BOSS_BAD_RUN, {
  standards,
  products: BOSS.products,
}).join("");

const HANGING = ["hanging_front", "hanging_side"] as const;
const HANGERS = String(standards?.hangers);
const ONE_HANGER = HANGERS.replace(/s$/, "");

const count = (text: string, part: string): number =>
  text.split(part).length - 1;

const promptOf = (
  id: (typeof COLLECTIONS)[number]["id"],
  arrangement: Arrangement,
  refs: readonly string[],
): string =>
  buildWallRenderPrompt(
    refs,
    BOSS_BAD_RUN_LIGHT,
    undefined,
    arrangement,
    [],
    false,
    colourNames(collectionById(id).products),
    collectionById(id),
  );

describe("the BOSS render that ignored the trouser standard", () => {
  const prompt = buildWallRenderPrompt(
    BOSS_BAD_RUN_REFS,
    BOSS_BAD_RUN_LIGHT,
    undefined,
    BOSS_BAD_RUN,
    [],
    false,
    BOSS_BAD_RUN_COLOURS,
    BOSS,
  );

  it("stays within the model's cap and lists all six fixtures", () => {
    expect(prompt.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
    for (const number of [1, 2, 3, 4, 5, 6]) {
      expect(prompt).toContain(`\n${String(number)}. `);
    }
    expect(prompt).not.toContain(REST_LINE);
  });

  it("is the tight tier: the complete count line, no fixture dropped", () => {
    expect(prompt).toContain("In total the arrangement has 31 pieces:");
    expect(prompt).not.toContain("each product appears only where");
    expect(prompt).not.toContain(REST_LINE);
  });

  it("says once how rail trousers hang, and that their photo is not how", () => {
    expect(count(prompt, String(standards?.trousersHanging))).toBe(1);
    expect(count(prompt, FOLDED_TROUSERS_NOTE)).toBe(1);
  });

  it("names the hangers in the words of every hanging piece, and in the trousers' standard", () => {
    for (const display of HANGING) {
      expect(count(prompt, displayWords(display, standards))).toBe(2);
    }
    expect(prompt).not.toContain(DISPLAY_WORDS.hanging_front);
    expect(prompt).not.toContain(DISPLAY_WORDS.hanging_side);
    expect(prompt).toContain(`its ${ONE_HANGER}`);
  });

  it("does not spend the separate hangers sentence where the words already name them", () => {
    expect(prompt).not.toContain(HANGERS_SENTENCE);
  });
});

describe("the words of a hanging piece", () => {
  it("say of a group of two or more that only the first faces front, with the brand's hangers", () => {
    expect(displayWords("hanging_front", standards, "one")).toBe(
      `on ${HANGERS}, 1st front, rest side-on`,
    );
    expect(displayWords("hanging_front", standards, "each")).toBe(
      `on ${HANGERS}, 1st of each front, rest side-on`,
    );
    expect(displayWords("hanging_side", standards, "one")).toBe(
      displayWords("hanging_side", standards),
    );
  });

  it("name the brand's hangers and keep the way it faces", () => {
    expect(displayWords("hanging_front", standards)).toBe(
      `on ${HANGERS}, facing the viewer`,
    );
    expect(displayWords("hanging_side", standards)).toBe(
      `on ${HANGERS}, turned sideways to the viewer`,
    );
  });

  it("are the plain ones for a brand without hangers, and for a piece that does not hang", () => {
    for (const id of ["maxmara", "ralphlauren", "akris"] as const) {
      expect(displayWords("hanging_front", collectionById(id).standards)).toBe(
        DISPLAY_WORDS.hanging_front,
      );
    }
    expect(displayWords("hanging_front")).toBe(DISPLAY_WORDS.hanging_front);
    expect(displayWords("folded_stack", standards)).toBe(
      DISPLAY_WORDS.folded_stack,
    );
  });
});

describe("the full form of the section", () => {
  const rail = BOSS_BAD_RUN.slice(1, 2);
  const prompt = promptOf("boss", rail, BOSS_BAD_RUN_REFS);

  it("ends the trousers' segment with the standard and the note, and names the hangers", () => {
    expect(prompt).toContain(
      `, each ${String(standards?.trousersHanging)} (${FOLDED_TROUSERS_NOTE})`,
    );
    for (const display of HANGING) {
      expect(prompt).toContain(displayWords(display, standards));
    }
    expect(prompt).not.toContain(HANGERS_SENTENCE);
  });

  it("names no hangers where no shown rail carries a piece", () => {
    const table = BOSS_BAD_RUN.slice(2, 3);
    expect(promptOf("boss", table, BOSS_BAD_RUN_REFS)).not.toContain(
      String(standards?.hangers),
    );
  });
});

describe.each(COLLECTIONS.map(({ id }) => id))(
  "the arrangement of the bad run for %s",
  (id) => {
    const { arrangement, refs } = wallFor(id);
    const prompt = promptOf(id, arrangement, refs);
    const hanging = String(collectionById(id).standards?.trousersHanging);

    it("lists all six fixtures within the cap", () => {
      expect(prompt.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
      for (const number of [1, 2, 3, 4, 5, 6]) {
        expect(prompt).toContain(`\n${String(number)}. `);
      }
    });

    it("hangs its own trousers on a rail, in the words of its standard", () => {
      expect(prompt).toContain(`each ${hanging}`);
    });

    it(
      id === "boss"
        ? "adds the note on the photo and names the hangers"
        : "keeps its old wording: no note on the photo, no hangers",
      () => {
        expect(
          prompt.includes(`each ${hanging} (${FOLDED_TROUSERS_NOTE})`),
        ).toBe(id === "boss");
        expect(prompt.includes(FOLDED_TROUSERS_NOTE)).toBe(id === "boss");
        expect(prompt.includes(String(BOSS.standards?.hangers))).toBe(
          id === "boss",
        );
      },
    );
  },
);

describe("the check's standards for BOSS", () => {
  it("name the hangers and overrule the exemption for hangers and folds", () => {
    const text = checkStandards(standards) ?? "";
    expect(text).toContain(
      `every piece on a rail hangs on ${String(standards?.hangers)}`,
    );
    expect(text).toContain(checkHangingRule(standards) ?? "missing");
    expect(text).toContain("naming the trousers or the hangers or the piece");
    expect(text).toContain("`minor`");
  });

  it("leaves out hangers that are hidden or not legible", () => {
    expect(checkHangingRule(standards)).toContain(
      "Hangers that are hidden behind their garments or not legible are no finding",
    );
  });

  it("report a piece that plainly is not on its rail, as minor", () => {
    const rule = checkHangingRule(standards) ?? "";
    expect(rule).toContain(
      "a piece meant for a rail is clearly not on it, pinned to the wall or floating",
    );
    expect(rule).toContain("`wrong_piece`");
    expect(rule).toContain("severity `minor`");
  });

  it("names only the fields present", () => {
    const trousers = checkHangingRule({ trousersFolded: true });
    expect(trousers).toContain("naming the trousers.");
    expect(trousers).not.toContain("hangers on a rail are clearly visible");
    const hangers = checkHangingRule({ hangers: "slim black hangers" });
    expect(hangers).toContain("naming the hangers or the piece.");
    expect(hangers).not.toContain("full length");
    expect(checkHangingRule({ trousersHanging: "folded" })).toBeUndefined();
  });

  it.each(["maxmara", "ralphlauren", "akris"] as const)(
    "leave %s's paragraph without the override",
    (id) => {
      expect(checkHangingRule(collectionById(id).standards)).toBeUndefined();
      expect(checkStandards(collectionById(id).standards)).not.toContain(
        "overrides the rule against reporting hangers",
      );
    },
  );
});
