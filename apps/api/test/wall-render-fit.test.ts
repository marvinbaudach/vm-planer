import type {
  ArrangedFixture,
  ArrangedPiece,
  Arrangement,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { MAX_MARKETING_PROMPT_CHARS } from "../src/higgsfield/models.ts";
import { REST_LINE, fitFixtures } from "../src/wall/render-arrangement.ts";
import {
  buildWallRenderPrompt,
  colourNames,
} from "../src/wall/render-prompt.ts";
import { LIGHT } from "./support/wall-render.ts";

const worn = (
  product: string,
  position: "top" | "bottom" | "head",
): ArrangedPiece => ({ product, display: "worn", quantity: 1, position });

const hung = (
  product: string,
  display: "hanging_front" | "hanging_side",
): ArrangedPiece => ({ product, display, quantity: 1 });

/** The real case that lost its right mannequin: six fixtures, the full prompt 5000 characters and a few over. */
const SIX: Arrangement = [
  {
    type: "mannequin",
    origin: "added",
    pieces: [
      worn("Schleifenbluse", "top"),
      worn("Faltenrock", "bottom"),
      worn("Glockenhut", "head"),
    ],
  },
  {
    type: "rail",
    origin: "detected",
    pieces: [
      hung("Pelzkragenmantel", "hanging_front"),
      hung("Kostümjacke", "hanging_side"),
      hung("Hängerkleid", "hanging_side"),
    ],
  },
  {
    type: "table",
    origin: "detected",
    pieces: [
      {
        product: "Lange Strickjacke",
        display: "folded_stack",
        quantity: 3,
      },
    ],
  },
  {
    type: "shelf",
    origin: "detected",
    pieces: [
      { product: "Schleifenbluse", display: "folded_single", quantity: 1 },
    ],
  },
  {
    type: "rail",
    origin: "detected",
    pieces: [
      hung("Tweedrock", "hanging_front"),
      hung("Faltenrock", "hanging_side"),
    ],
  },
  {
    type: "mannequin",
    origin: "added",
    pieces: [worn("Kostümjacke", "top"), worn("Tweedrock", "bottom")],
  },
];

const REFS = [
  "Kostümjacke",
  "Schleifenbluse",
  "Tweedrock",
  "Faltenrock",
  "Pelzkragenmantel",
  "Hängerkleid",
  "Lange Strickjacke",
  "Glockenhut",
];
const COLOURS = colourNames(
  [
    "Tabak",
    "Elfenbein",
    "Tabak",
    "Marineblau",
    "Schwarz",
    "Altrosa",
    "Senfgelb",
    "Bordeaux",
  ].map((colorName, index) => ({ name: REFS[index] ?? "", colorName })),
);
const LIGHT_3500 = { ...LIGHT, kelvin: 3500 };

const build = (arrangement: Arrangement = SIX): string =>
  buildWallRenderPrompt(
    REFS,
    LIGHT_3500,
    undefined,
    arrangement,
    [],
    false,
    COLOURS,
  );

const numbered = (text: string): string[] =>
  text.split("\n").filter((line) => /^\d+\. /.test(line));

describe("the render prompt of six fixtures that is a few characters too long", () => {
  const prompt = build();

  it("fits the cap and keeps every fixture", () => {
    expect(prompt.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
    expect(prompt).not.toContain(REST_LINE);
    expect(numbered(prompt)).toHaveLength(6);
  });

  it("keeps the right mannequin with its own pieces", () => {
    const last = numbered(prompt).at(-1) ?? "";
    expect(last).toContain("new mannequin");
    expect(last).toContain('"Kostümjacke" (as in image 3) as the top');
    expect(last).toContain('"Tweedrock" (as in image 5) as the bottom');
  });

  it("says the furniture and the totals for the whole arrangement", () => {
    expect(prompt).toContain(
      "Furniture in the result: 2 mannequins (new), 2 clothing rails (of image 1)",
    );
    expect(prompt).toContain("In total the arrangement has");
    expect(prompt).not.toContain("In total the fixtures listed above");
  });

  it("still binds the mannequins to their pieces in the closing sentence", () => {
    expect(prompt).toContain(
      "A mannequin wears only the pieces its own line lists",
    );
  });
});

describe("what goes first when the list does not fit", () => {
  const rail = (product: string): ArrangedFixture => ({
    type: "rail",
    origin: "detected",
    pieces: [hung(product, "hanging_front")],
  });
  const emptyRail: ArrangedFixture = {
    type: "rail",
    origin: "detected",
    pieces: [],
  };
  const mannequin: ArrangedFixture = {
    type: "mannequin",
    origin: "added",
    pieces: [worn("Kostümjacke", "top"), worn("Tweedrock", "bottom")],
  };
  /** A budget where dropping one fixture is sufficient, so the documented priority is visible. */
  const firstCut = (arrangement: Arrangement): Arrangement =>
    fitFixtures(
      arrangement,
      (shown) => shown.map(() => "x".repeat(10)),
      (arrangement.length - 1) * 11,
    );

  it("drops the stocked fixture of the photo that is furthest right, not the added mannequin", () => {
    const kept = firstCut([
      rail("Pelzkragenmantel"),
      rail("Tweedrock"),
      mannequin,
    ]);
    expect(kept.map(({ pieces }) => pieces[0]?.product)).toEqual([
      "Pelzkragenmantel",
      "Kostümjacke",
    ]);
  });

  it("drops an unstocked fixture of the photo before any stocked one", () => {
    const kept = firstCut([rail("Pelzkragenmantel"), emptyRail, mannequin]);
    expect(kept).toHaveLength(2);
    expect(kept[0]?.pieces[0]?.product).toBe("Pelzkragenmantel");
    expect(kept[1]?.type).toBe("mannequin");
  });

  it("drops the last fixture only when none of the photo is left", () => {
    const added = (product: string): ArrangedFixture => ({
      type: "table",
      origin: "added",
      pieces: [hung(product, "hanging_front")],
    });
    const kept = firstCut([added("Pelzkragenmantel"), mannequin]);
    expect(kept.map(({ pieces }) => pieces[0]?.product)).toEqual([
      "Pelzkragenmantel",
    ]);
  });
});
