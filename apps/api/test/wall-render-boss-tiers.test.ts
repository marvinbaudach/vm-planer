import type { ArrangedPiece, Arrangement } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { MAX_MARKETING_PROMPT_CHARS } from "../src/higgsfield/models.ts";
import {
  FOLDED_TROUSERS_NOTE,
  REST_LINE,
  arrangementSection,
  displayWords,
  hangersSentence,
  type ArrangementForm,
} from "../src/wall/render-arrangement.ts";
import { buildWallRenderPrompt } from "../src/wall/render-prompt.ts";
import {
  BOSS,
  BOSS_BAD_RUN,
  BOSS_BAD_RUN_COLOURS,
  BOSS_BAD_RUN_LIGHT,
  BOSS_BAD_RUN_REFS,
} from "./support/boss-bad-run.ts";

const brand = { standards: BOSS.standards, products: BOSS.products };
const HANGERS_SENTENCE = hangersSentence(BOSS_BAD_RUN, brand).join("");
const ITS_HANGER = `its ${String(BOSS.standards?.hangers).replace(/s$/, "")}`;
const HANGING_WORDS = displayWords("hanging_front", BOSS.standards);
const [JACKET, TROUSERS, VELVET, SHIRT, JEANS, POLO, KHAKI] = [
  "Anzugsakko Huge",
  "Anzughose Huge",
  "Veloursjacke Malbano",
  "Hemd Hank",
  "Jeans Delaware",
  "Polo Pallas",
  "Hose Kaiton",
];

const fixtureCount = (text: string): number =>
  text.split("\n").filter((line) => /^\d+\. /.test(line)).length;

/** The section of the bad run at every room the lean forms can be given, the roomiest first. */
const sweep = Array.from({ length: 3500 }, (_, step) => 3500 - step).map(
  (lean) => {
    const { form, lines } = arrangementSection(
      BOSS_BAD_RUN,
      BOSS_BAD_RUN_REFS,
      { legacy: 0, lean },
      brand,
    );
    const text = lines.join("\n");
    return {
      form,
      text,
      hangers: text.includes(HANGERS_SENTENCE),
      words: text.includes(HANGING_WORDS),
      note: text.includes(FOLDED_TROUSERS_NOTE),
      listsTrousers: text.includes("Trousers hanging on a rail"),
      fixtures: fixtureCount(text),
    };
  },
);
const inForm = (form: ArrangementForm) =>
  sweep.filter((state) => state.form === form);

describe("the forms of the section for BOSS, from the roomiest to the barest", () => {
  it("has a hangers sentence to give up", () => {
    expect(HANGERS_SENTENCE).not.toBe("");
  });

  it("step down from tight through tight-short and bare to partial", () => {
    const order = sweep
      .map(({ form }) => form)
      .filter((form, index, all) => form !== all[index - 1]);
    expect(order).toEqual(["tight", "tight-short", "bare", "partial"]);
  });

  it.each(["tight", "tight-short"] as const)(
    "names the hangers inside %s in the words of the hanging pieces, with no sentence of their own",
    (form) => {
      expect(inForm(form).every(({ words }) => words)).toBe(true);
      expect(inForm(form).some(({ hangers }) => hangers)).toBe(false);
    },
  );

  it("gives the hangers' sentence up inside bare, where no display words say them, before it gives the form up", () => {
    expect(inForm("bare").some(({ hangers }) => hangers)).toBe(true);
    expect(inForm("bare").some(({ hangers }) => !hangers)).toBe(true);
    expect(inForm("bare").at(-1)?.hangers).toBe(false);
    expect(inForm("bare").some(({ words }) => words)).toBe(false);
  });

  it("leaves the hangers' sentence out of partial, so that fixtures win", () => {
    expect(inForm("partial").every(({ hangers }) => !hangers)).toBe(true);
  });

  it("names the hangers in the trousers' standard in every form wherever rail trousers are listed", () => {
    const listing = sweep.filter(({ listsTrousers }) => listsTrousers);
    expect(listing.length).toBeGreaterThan(0);
    expect(listing.every(({ text }) => text.includes(ITS_HANGER))).toBe(true);
  });

  it("keeps the hangers' sentence in bare and partial where no rail trousers are listed, and never in tight", () => {
    const noTrousers: Arrangement = BOSS_BAD_RUN.map((fixture) => ({
      ...fixture,
      pieces:
        fixture.type === "rail"
          ? fixture.pieces.filter(({ product }) => product !== TROUSERS)
          : fixture.pieces,
    }));
    const states = Array.from({ length: 3500 }, (_, step) => 3500 - step).map(
      (lean) => {
        const { form, lines } = arrangementSection(
          noTrousers,
          BOSS_BAD_RUN_REFS,
          { legacy: 0, lean },
          brand,
        );
        return { form, text: lines.join("\n") };
      },
    );
    for (const form of ["bare", "partial"] as const) {
      const own = states.filter(
        (state) => state.form === form && /^\d+\. [^\n]*rail/m.test(state.text),
      );
      expect(own.length).toBeGreaterThan(0);
      expect(own.every(({ text }) => text.includes(HANGERS_SENTENCE))).toBe(
        true,
      );
    }
    for (const form of ["tight", "tight-short"] as const) {
      const own = states.filter((state) => state.form === form);
      expect(own.length).toBeGreaterThan(0);
      expect(own.some(({ text }) => text.includes(HANGERS_SENTENCE))).toBe(
        false,
      );
    }
  });

  it("keeps the note on the photo wherever rail trousers are listed", () => {
    const listing = sweep.filter(({ listsTrousers }) => listsTrousers);
    expect(listing.length).toBeGreaterThan(0);
    expect(listing.every(({ note }) => note)).toBe(true);
    for (const form of ["tight", "tight-short", "bare"] as const) {
      expect(inForm(form).every(({ note }) => note)).toBe(true);
    }
    expect(inForm("partial").some(({ note }) => note)).toBe(true);
  });

  it("lists every fixture in the three whole forms, and drops some in partial", () => {
    for (const form of ["tight", "tight-short", "bare"] as const) {
      expect(inForm(form).every(({ fixtures }) => fixtures === 6)).toBe(true);
    }
    expect(inForm("partial").every(({ fixtures }) => fixtures < 6)).toBe(true);
  });

  it("ends each form on its own count line", () => {
    expect(inForm("tight")[0]?.text).toContain(
      "In total the arrangement has 31 pieces:",
    );
    expect(inForm("tight-short")[0]?.text).toContain(
      "pieces; each product appears only where the list above puts it",
    );
    const bare = inForm("bare")[0]?.text ?? "";
    expect(bare).not.toContain("In total the arrangement has");
    expect(bare).not.toContain(REST_LINE);
    expect(inForm("partial")[0]?.text).toContain(REST_LINE);
  });
});

/** The bad run with `places` occupied places: the extra pieces go on the table and shelf (stacks) or on the rails. */
function grown(places: number, where: "stacks" | "rails"): Arrangement {
  const stack = (product: string): ArrangedPiece => ({
    product,
    display: "folded_stack",
    quantity: 3,
  });
  const hung = (product: string, index: number): ArrangedPiece => ({
    product,
    display: index % 2 === 0 ? "hanging_side" : "hanging_front",
    quantity: 1,
  });
  const extras =
    where === "stacks"
      ? [stack(JEANS), stack(KHAKI), stack(POLO), stack(SHIRT), stack(VELVET)]
      : [
          hung(KHAKI, 0),
          hung(JACKET, 1),
          hung(JEANS, 2),
          hung(POLO, 3),
          hung(TROUSERS, 4),
        ];
  const targets = where === "stacks" ? [2, 3] : [1, 4];
  const arrangement = BOSS_BAD_RUN.map((fixture) => ({
    ...fixture,
    pieces: [...fixture.pieces],
  }));
  let added = 0;
  while (arrangement.reduce((sum, f) => sum + f.pieces.length, 0) < places) {
    const target = arrangement[targets[added % 2] ?? 0];
    const extra = extras[added % extras.length];
    if (target === undefined || extra === undefined) {
      throw new Error("No place to grow");
    }
    target.pieces.push(extra);
    added++;
  }
  return arrangement;
}

const NOTE = "n".repeat(300);
const CORRECTIONS = ["a".repeat(90), "b".repeat(60)];
const extras = {
  none: { note: undefined, corrections: [] },
  note: { note: NOTE, corrections: [] },
  "note and corrections": { note: NOTE, corrections: CORRECTIONS },
} as const;

/** Longer form is the bigger number. */
const RANK: Readonly<Record<string, number>> = {
  tight: 4,
  "tight-short": 3,
  bare: 2,
  partial: 1,
};

const formOf = (prompt: string): string => {
  if (prompt.includes(REST_LINE)) return "partial";
  if (prompt.includes("pieces; each product appears only")) {
    return "tight-short";
  }
  return /In total the arrangement has [^;\n]*pieces:/.test(prompt)
    ? "tight"
    : "bare";
};

/**
 * Each case with the form and the fixtures of the same prompt on origin/dev (measured when the
 * branch was cut, so no import of it): the branch is in the same or a longer form and lists as
 * many fixtures, except where dev's prompt sat within the room of the note on the photo
 * (`margin`: the note is kept and the form or the fixtures give way).
 */
const CASES: readonly {
  name: string;
  places: number;
  where: "stacks" | "rails";
  extras: keyof typeof extras;
  dev: { form: string; fixtures: number };
  now: { form: string; fixtures: number };
  margin?: true;
}[] = [
  {
    name: "the bad run",
    places: 17,
    where: "stacks",
    extras: "none",
    dev: { form: "tight", fixtures: 6 },
    now: { form: "tight", fixtures: 6 },
  },
  {
    name: "the bad run",
    places: 17,
    where: "stacks",
    extras: "note",
    dev: { form: "bare", fixtures: 6 },
    now: { form: "bare", fixtures: 6 },
  },
  {
    name: "the bad run",
    places: 17,
    where: "stacks",
    extras: "note and corrections",
    dev: { form: "partial", fixtures: 3 },
    now: { form: "partial", fixtures: 3 },
  },
  {
    name: "18 places",
    places: 18,
    where: "stacks",
    extras: "none",
    dev: { form: "tight", fixtures: 6 },
    now: { form: "tight", fixtures: 6 },
  },
  {
    name: "18 places",
    places: 18,
    where: "rails",
    extras: "note",
    dev: { form: "bare", fixtures: 6 },
    now: { form: "bare", fixtures: 6 },
  },
  {
    name: "21 places",
    places: 21,
    where: "stacks",
    extras: "none",
    dev: { form: "tight", fixtures: 6 },
    now: { form: "tight-short", fixtures: 6 },
    margin: true,
  },
  {
    name: "21 places",
    places: 21,
    where: "rails",
    extras: "none",
    dev: { form: "tight-short", fixtures: 6 },
    now: { form: "tight-short", fixtures: 6 },
  },
  {
    name: "21 places",
    places: 21,
    where: "rails",
    extras: "note",
    dev: { form: "bare", fixtures: 6 },
    now: { form: "bare", fixtures: 6 },
  },
  {
    name: "21 places",
    places: 21,
    where: "rails",
    extras: "note and corrections",
    dev: { form: "partial", fixtures: 3 },
    now: { form: "partial", fixtures: 3 },
  },
  {
    name: "22 places",
    places: 22,
    where: "stacks",
    extras: "none",
    dev: { form: "tight-short", fixtures: 6 },
    now: { form: "tight-short", fixtures: 6 },
  },
  {
    name: "22 places",
    places: 22,
    where: "stacks",
    extras: "note",
    dev: { form: "bare", fixtures: 6 },
    now: { form: "bare", fixtures: 6 },
  },
  {
    name: "22 places",
    places: 22,
    where: "rails",
    extras: "note and corrections",
    dev: { form: "partial", fixtures: 3 },
    now: { form: "partial", fixtures: 3 },
  },
  {
    name: "26 places",
    places: 26,
    where: "stacks",
    extras: "note",
    dev: { form: "bare", fixtures: 6 },
    now: { form: "partial", fixtures: 4 },
    margin: true,
  },
];

describe.each(CASES)(
  "$name ($places places, extras on $where), $extras",
  ({ places, where, extras: key, dev, now, margin }) => {
    const { note, corrections } = extras[key];
    const prompt = buildWallRenderPrompt(
      BOSS_BAD_RUN_REFS,
      BOSS_BAD_RUN_LIGHT,
      note,
      grown(places, where),
      corrections,
      false,
      BOSS_BAD_RUN_COLOURS,
      brand,
    );
    const rail = prompt
      .split("\n")
      .some((line) => /^\d+\. clothing rail.*"Anzughose Huge"/.test(line));

    it("stays within the cap and is in the pinned form with the pinned fixtures", () => {
      expect(prompt.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
      expect({ form: formOf(prompt), fixtures: fixtureCount(prompt) }).toEqual(
        now,
      );
    });

    it("is not worse than origin/dev unless the note's room is all that differs", () => {
      const worse =
        (RANK[now.form] ?? 0) < (RANK[dev.form] ?? 0) ||
        now.fixtures < dev.fixtures;
      expect(worse).toBe(margin === true);
    });

    it("names its hanger in the trousers' standard, in every form", () => {
      expect(prompt).toContain(ITS_HANGER);
    });

    it("says that rail trousers differ from their photo, wherever they are listed", () => {
      expect(rail).toBe(true);
      expect(prompt).toContain(`(${FOLDED_TROUSERS_NOTE})`);
    });
  },
);
