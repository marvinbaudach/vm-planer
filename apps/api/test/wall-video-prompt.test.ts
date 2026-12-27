import { describe, expect, it } from "vitest";
import { videoPrompt } from "../src/wall/video-prompt.ts";

/** The text accepted on 5 Dec 2026, clip 7: table only. */
const ACCEPTED =
  "One continuous cinematic take inside this luxury boutique, starting exactly on the image. " +
  "A smooth gimbal camera glides slowly forward at chest height towards the table, then drifts in a gentle arc to the right past the table, with clear parallax between the table in the foreground and the stocked wall behind. " +
  "The camera ends on a closer three-quarter view of the wall. " +
  "Premium fashion commercial look, steady and elegant motion. " +
  "Only the camera moves; the scene itself is completely still. " +
  "Keep every garment, the rails, shelves, table, walls, floor and lights exactly as in the image. " +
  "Lettering on the wall stays exactly as it is. " +
  "No people, no new objects, no new text, no cuts.";

describe("videoPrompt", () => {
  it("is the accepted text, character for character, with a table and no mannequin", () => {
    expect(videoPrompt({ mannequin: false, table: true })).toBe(ACCEPTED);
  });

  it("with a mannequin and a table names both and keeps both", () => {
    expect(videoPrompt({ mannequin: true, table: true })).toBe(
      ACCEPTED.replace(
        "the table in the foreground and the stocked wall behind",
        "the table in the foreground and the mannequin and the stocked wall behind",
      ).replace("garment, the rails", "garment, the mannequin, the rails"),
    );
  });

  it("moves towards and past the mannequin alone and does not keep a table", () => {
    expect(videoPrompt({ mannequin: true, table: false })).toBe(
      ACCEPTED.replace(
        "towards the table, then drifts in a gentle arc to the right past the table, with clear parallax between the table in the foreground and the stocked wall behind.",
        "towards the mannequin, then drifts in a gentle arc to the right past the mannequin, with clear parallax between the mannequin in the foreground and the stocked wall behind.",
      )
        .replace("garment, the rails", "garment, the mannequin, the rails")
        .replace("shelves, table, walls", "shelves, walls"),
    );
  });

  it("without either moves along the wall and names neither", () => {
    const prompt = videoPrompt({ mannequin: false, table: false });
    expect(prompt).toBe(
      ACCEPTED.replace(
        "towards the table, then drifts in a gentle arc to the right past the table, with clear parallax between the table in the foreground and the stocked wall behind.",
        "towards the stocked wall, then drifts in a gentle arc to the right along the wall, revealing the depth of the rails and shelves.",
      ).replace("shelves, table, walls", "shelves, walls"),
    );
    expect(prompt).not.toMatch(/mannequin|table/);
  });

  it("keeps lettering on the wall, adds no new text and no longer says no logos", () => {
    for (const mannequin of [true, false]) {
      for (const table of [true, false]) {
        const prompt = videoPrompt({ mannequin, table });
        expect(prompt).toContain(
          "Lettering on the wall stays exactly as it is.",
        );
        expect(prompt).toContain("no new text, no cuts.");
        expect(prompt).not.toMatch(/logos/i);
      }
    }
  });
});
