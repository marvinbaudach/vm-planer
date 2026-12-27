import {
  COLLECTIONS,
  collectionById,
  type ArrangedFixture,
  type Arrangement,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { MAX_MARKETING_PROMPT_CHARS } from "../src/higgsfield/models.ts";
import { REST_LINE } from "../src/wall/render-arrangement.ts";
import {
  buildWallRenderPrompt,
  colourNames,
} from "../src/wall/render-prompt.ts";
import { wallFor } from "./support/brand-wall.ts";
import { BOSS_BAD_RUN_LIGHT } from "./support/boss-bad-run.ts";

/** Every section of a rail hangs three pieces: the first faces front, as `spreadRails` leaves them. */
const full = (
  rail: ArrangedFixture,
  sources: readonly number[],
): ArrangedFixture => ({
  ...rail,
  pieces: sources.map((source, section) => {
    const piece = rail.pieces[source];
    if (piece === undefined) {
      throw new Error("a rail piece is missing");
    }
    return {
      ...piece,
      display: section === 0 ? "hanging_front" : "hanging_side",
      quantity: 3,
    };
  }),
});

/**
 * The sample layout of a brand (four fixtures of the photo and two new mannequins) with both rails
 * stocked in all four sections at quantity 3; the table and the shelf as in the brand cases.
 */
function fullRails(id: (typeof COLLECTIONS)[number]["id"]): {
  arrangement: Arrangement;
  refs: readonly string[];
} {
  const { arrangement, refs } = wallFor(id);
  const rails = arrangement.filter(({ type }) => type === "rail");
  const [first, second] = rails;
  if (first === undefined || second === undefined) {
    throw new Error("the sample has two rails");
  }
  return {
    arrangement: arrangement.map((fixture) =>
      fixture === first
        ? full(fixture, [0, 1, 2, 3])
        : fixture === second
          ? full(fixture, [0, 0, 1, 1])
          : fixture,
    ),
    refs,
  };
}

describe.each(COLLECTIONS.map(({ id }) => id))(
  "the render prompt of %s with both rails full",
  (id) => {
    const { arrangement, refs } = fullRails(id);
    const prompt = buildWallRenderPrompt(
      refs,
      BOSS_BAD_RUN_LIGHT,
      undefined,
      arrangement,
      [],
      false,
      colourNames(collectionById(id).products),
      collectionById(id),
    );

    it("stays within the model's cap", () => {
      expect(prompt.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
    });

    it("has a line for every fixture and no rest line", () => {
      for (let number = 1; number <= arrangement.length; number += 1) {
        expect(prompt).toContain(`\n${String(number)}. `);
      }
      expect(prompt).not.toContain(REST_LINE);
    });

    it("words a section of three as 3 x", () => {
      expect(prompt).toMatch(/3 x "/);
    });

    it("keeps the complete count line: no other wording is given up for the new words", () => {
      expect(prompt).toContain("Each product appears exactly that many times");
    });

    it("says that only the first piece of a group faces front", () => {
      expect(prompt).toContain("1st front, rest side-on");
      expect(prompt).not.toMatch(
        /3 x "[^"]*"[^;.]*, (hanging on hangers|on [^,;.]*hangers), facing the viewer/,
      );
    });
  },
);
