import {
  MAX_ARRANGED_FIXTURES,
  type ArrangedFixture,
  type Arrangement,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { MAX_MARKETING_PROMPT_CHARS } from "../src/higgsfield/models.ts";
import {
  MAX_CORRECTIONS,
  MAX_CORRECTION_CHARS,
  MAX_NOTE_CHARS,
} from "../src/wall/config.ts";
import { buildWallRenderPrompt } from "../src/wall/render-prompt.ts";
import {
  LIGHT,
  MODEL_PATH,
  REGION,
  renderForm,
  setup,
} from "./support/wall-render.ts";
import { runJob } from "./support/wall-job.ts";

const REFS = ["Mantel", "Seidenkleid"];

const coat = {
  product: "Mantel",
  display: "hanging_front",
  quantity: 1,
} as const;
const dress = {
  product: "Seidenkleid",
  display: "hanging_front",
  quantity: 1,
} as const;

const fixture = (
  type: ArrangedFixture["type"],
  origin: ArrangedFixture["origin"],
  pieces: ArrangedFixture["pieces"] = [],
  finish?: ArrangedFixture["finish"],
): ArrangedFixture => ({
  type,
  origin,
  pieces,
  ...(finish === undefined ? {} : { finish }),
});

const prompt = (arrangement: Arrangement, note?: string): string =>
  buildWallRenderPrompt(REFS, LIGHT, note, arrangement);
const lines = (arrangement: Arrangement): string[] =>
  prompt(arrangement).split("\n");
const numbered = (arrangement: Arrangement): string[] =>
  lines(arrangement).filter((line) => /^\d+\. /.test(line));
const setupLines = (arrangement: Arrangement, note?: string): string[] =>
  buildWallRenderPrompt([], LIGHT, note, arrangement, [], true).split("\n");

const PHOTO_LINE =
  "Image 1 shows an area of a shop wall without merchandise; the furniture in it stays as it is.";
const EMPTY_LINE = "Image 1 shows an empty area of a shop wall.";
const COUNT_TAIL =
  "The furniture of image 1 keeps its place, colour and material; each new piece is one more piece of furniture next to it or in front of it, never a replacement for it.";
const MANNEQUIN_WORDS =
  "a full-body shop mannequin with head, arms and legs, on a base plate";
const MANNEQUIN_STAYS =
  "it stays exactly where it stands, also when it hides part of the pieces behind it; those pieces hang behind it, partly hidden";

describe("the furniture of the photo in the stocking prompt", () => {
  it("opens with the line that keeps the furniture when one is in the list, with goods or not", () => {
    expect(lines([fixture("rail", "detected")])[0]).toBe(PHOTO_LINE);
    expect(lines([fixture("rail", "detected", [coat])])[0]).toBe(PHOTO_LINE);
    expect(
      lines([
        fixture("rail", "added", [coat]),
        fixture("table", "detected"),
      ])[0],
    ).toBe(PHOTO_LINE);
  });

  it("keeps the empty-area line when no fixture of the photo is in the list", () => {
    expect(lines([fixture("rail", "added", [coat])])[0]).toBe(EMPTY_LINE);
    expect(lines([])[0]).toBe(EMPTY_LINE);
  });

  it("heads the list as before", () => {
    expect(lines([fixture("rail", "detected")])).toContain(
      "The arrangement in words, fixtures from left to right (image 2 shows where each one stands):",
    );
  });

  it("says a detected fixture without pieces stays as it is and stays empty", () => {
    expect(numbered([fixture("rail", "detected")])).toEqual([
      "1. clothing rail ALREADY VISIBLE in image 1 at this place: it stays as it is and stays empty.",
    ]);
  });

  it("says a detected fixture with pieces is used as it is", () => {
    expect(numbered([fixture("rail", "detected", [coat, dress])])).toEqual([
      '1. clothing rail ALREADY VISIBLE in image 1 at this place (use it as it is: do not replace it, move it or leave it empty): 2 pieces on it: 1 x "Mantel" (as in image 3) and 1 x "Seidenkleid" (as in image 4), hanging on hangers, facing the viewer.',
    ]);
  });

  it("says a new fixture stands where image 2 shows it, with pieces, with a finish, and empty", () => {
    expect(
      numbered([
        fixture("rail", "added", [coat, dress]),
        fixture("table", "added", [], "oak"),
        fixture("shelf", "added"),
      ]),
    ).toEqual([
      '1. new clothing rail, not in image 1, standing where image 2 shows it: 2 pieces on it: 1 x "Mantel" (as in image 3) and 1 x "Seidenkleid" (as in image 4), hanging on hangers, facing the viewer.',
      "2. new display table in light oak wood, not in image 1, standing where image 2 shows it: it stays empty.",
      "3. new shelf unit, not in image 1, standing where image 2 shows it: it stays empty.",
    ]);
  });

  it("counts the furniture per kind in order of first appearance, naming the furniture of image 1 and the new", () => {
    const all = lines([
      fixture("rail", "detected"),
      fixture("rail", "added", [coat]),
      fixture("table", "detected"),
      fixture("shelf", "detected"),
      fixture("table", "added"),
      fixture("rail", "detected"),
    ]);
    expect(all).toContain(
      `Furniture in the result: 3 clothing rails (2 of image 1 and 1 new), 2 display tables (1 of image 1 and 1 new), 1 shelf unit (of image 1). ${COUNT_TAIL}`,
    );
  });

  it("names a kind that is only new, and puts the count right after the list", () => {
    const all = lines([
      fixture("rail", "added", [coat]),
      fixture("rail", "added"),
    ]);
    const at = all.findIndex((line) =>
      line.startsWith("Furniture in the result"),
    );
    expect(all[at]).toContain("2 clothing rails (new). ");
    expect(all[at - 1]).toMatch(/^2\. /);
  });

  it("has no count line when nothing was added", () => {
    expect(prompt([fixture("rail", "detected", [coat])])).not.toContain(
      "Furniture in the result",
    );
    expect(prompt([])).not.toContain("Furniture in the result");
  });

  it("bans furniture beyond the fixtures listed, not beyond what image 2 shows", () => {
    const text = prompt([fixture("rail", "detected", [coat])]);
    expect(text).toContain(
      "and no furniture beyond the fixtures listed above, not even to fill an empty rail, shelf or table. A fixture without a listed piece carries no garments.",
    );
    expect(text).not.toContain(
      "no additional mannequin, rail, shelf, table or other fixture",
    );
  });

  it("keeps the render sentence and the collage sentence", () => {
    const all = lines([fixture("rail", "added", [coat])]);
    expect(all.join("\n")).toContain(
      "Keep every piece and every new fixture where image 2 shows it and at that size.",
    );
    expect(all.join("\n")).toContain(
      "and furniture that is not in image 1 is drawn in plainly. The collage fixes place and size; it is not the finish.",
    );
  });

  it("leaves a list without a mannequin free of the mannequin words", () => {
    const text = prompt([
      fixture("rail", "detected"),
      fixture("rail", "added", [coat]),
    ]);
    expect(text).not.toContain(MANNEQUIN_STAYS);
  });

  it("says a mannequin of image 1 stays where it stands, with pieces or without", () => {
    const withPieces = numbered([
      fixture("mannequin", "detected", [
        { product: "Mantel", display: "worn", quantity: 1, position: "top" },
      ]),
    ]);
    expect(withPieces[0]).toContain(
      `(use it as it is: do not replace it, move it or leave it empty; ${MANNEQUIN_STAYS})`,
    );
    expect(numbered([fixture("mannequin", "detected")])).toEqual([
      `1. mannequin ALREADY VISIBLE in image 1 at this place: it stays as it is and stays empty; ${MANNEQUIN_STAYS}.`,
    ]);
    expect(numbered([fixture("rail", "detected")])[0]).not.toContain(
      "exactly where",
    );
  });

  it("says a new mannequin without pieces stays bare", () => {
    expect(numbered([fixture("mannequin", "added")])).toEqual([
      `1. new mannequin (${MANNEQUIN_WORDS}), not in image 1, standing where image 2 shows it: it stays bare, without garments.`,
    ]);
  });
});

describe("the length cap with furniture of the photo", () => {
  const BIG_NOTE = "y".repeat(MAX_NOTE_CHARS);
  const SLOW = { kelvin: 10000, intensity: 100 };
  const crowded = (n: number, width = 100): ArrangedFixture =>
    fixture(
      "shelf",
      "added",
      Array.from({ length: 9 }, (_, i) => ({
        product: String(n * 9 + i).padEnd(width, "x"),
        display: "folded_single" as const,
        quantity: 1,
      })),
    );
  const text = (arrangement: Arrangement): string =>
    buildWallRenderPrompt(
      Array.from({ length: 6 }, (_, i) => String(i).padEnd(100, "z")),
      SLOW,
      BIG_NOTE,
      arrangement,
    );

  it("fits 20 fixtures of which 17 are the photo's and empty", () => {
    const wall: Arrangement = [
      ...Array.from({ length: 17 }, () => fixture("rail", "detected")),
      fixture("rail", "added", [coat]),
      fixture("table", "added"),
      fixture("shelf", "added"),
    ];
    const out = text(wall);
    expect(out.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
    expect(out).not.toContain("Follow image 2 for the remaining fixtures.");
    expect(out.split("\n").filter((l) => /^\d+\. /.test(l))).toHaveLength(20);
  });

  it("drops the unstocked fixtures of the photo first, and the count still names them", () => {
    const wall: Arrangement = [
      ...Array.from({ length: 21 }, () => fixture("rail", "detected")),
      ...Array.from({ length: 2 }, (_, i) => crowded(i, 120)),
    ];
    const out = buildWallRenderPrompt([], LIGHT, undefined, wall);
    expect(out.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
    const kept = out.split("\n").filter((l) => /^\d+\. /.test(l));
    expect(kept.length).toBeGreaterThanOrEqual(2);
    expect(kept.length).toBeLessThan(wall.length);
    expect(kept.filter((l) => l.includes("new shelf unit"))).toHaveLength(2);
    expect(out).toContain("21 clothing rails (of image 1)");
    expect(out).toContain("Follow image 2 for the remaining fixtures.");
    expect(out).toContain("In total the arrangement has 18 pieces");
    expect(out).toContain("the fixtures listed above carry 18 of them");
    expect(out.split("\n").at(-1)).toContain("beyond what image 2 shows");
  });

  it("stays within the cap with every kind in both origins, the longest names, note and corrections", () => {
    const types = ["rail", "mannequin", "table", "shelf", "cabinet"] as const;
    const corrections = Array.from({ length: MAX_CORRECTIONS }, (_, i) =>
      String(i).padEnd(MAX_CORRECTION_CHARS, "c"),
    );
    const mixed = (stockedEvery: number): Arrangement =>
      Array.from({ length: MAX_ARRANGED_FIXTURES }, (_, i) => ({
        ...(i % stockedEvery === 0 ? crowded(i) : fixture("rail", "added")),
        type: types[i % types.length] ?? "rail",
        origin: i % 2 === 0 ? "detected" : "added",
      }));
    for (const every of [1, 3, 1000]) {
      const refs = Array.from({ length: 6 }, (_, i) =>
        String(i).padEnd(100, "z"),
      );
      for (const setupRender of [false, true]) {
        expect(
          buildWallRenderPrompt(
            refs,
            SLOW,
            BIG_NOTE,
            mixed(every),
            corrections,
            setupRender,
          ).length,
        ).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
      }
    }
  });

  it("stays within the cap with the most fixtures, all of the photo and empty", () => {
    const wall = Array.from({ length: MAX_ARRANGED_FIXTURES }, () =>
      fixture("mannequin", "detected"),
    );
    expect(text(wall).length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
  });
});

describe("the setup prompt with the furniture of the area", () => {
  const AREA = [
    fixture("rail", "detected"),
    fixture("rail", "added"),
    fixture("table", "detected"),
    fixture("table", "added", [], "oak"),
  ];

  it("opens with the line that keeps the furniture, and lists the furniture from left to right", () => {
    const all = setupLines(AREA);
    expect(all[0]).toBe(
      "Image 1 shows an area of a shop wall; the furniture in it stays as it is.",
    );
    expect(all.slice(2, 7)).toEqual([
      "The furniture of the area, from left to right (image 2 shows where each piece stands):",
      "1. clothing rail ALREADY VISIBLE in image 1 at this place: it stays as it is and stays empty.",
      "2. new clothing rail, not in image 1, standing where image 2 shows it: it stays empty.",
      "3. display table ALREADY VISIBLE in image 1 at this place: it stays as it is and stays empty.",
      "4. new display table in light oak wood, not in image 1, standing where image 2 shows it: it stays empty.",
    ]);
  });

  it("counts the furniture and names a finish with its sentence", () => {
    const all = setupLines(AREA);
    expect(all).toContain(
      `Furniture in the result: 2 clothing rails (1 of image 1 and 1 new), 2 display tables (1 of image 1 and 1 new). ${COUNT_TAIL}`,
    );
    expect(all).toContain(
      "New furniture that image 2 draws in a colour is meant in that colour and material, as the list above names it.",
    );
    expect(setupLines([fixture("rail", "added")]).join("\n")).not.toContain(
      "meant in that colour",
    );
  });

  it("lists new furniture only with the plain first line, and leaves the products out", () => {
    const all = setupLines([fixture("rail", "added", [coat])]);
    expect(all[0]).toBe("Image 1 shows an area of a shop wall.");
    expect(all.join("\n")).not.toContain("Mantel");
    expect(all).toContain(
      "1. new clothing rail, not in image 1, standing where image 2 shows it: it stays empty.",
    );
  });

  it("keeps the grey-figure words when there is no new mannequin", () => {
    const text = setupLines([fixture("mannequin", "detected"), ...AREA]).join(
      "\n",
    );
    expect(text).toContain("(a mannequin as a plain grey figure)");
    expect(text).not.toContain(MANNEQUIN_WORDS);
  });

  it("describes a new mannequin as a full-body shop mannequin, in its line and where the render is told what to draw", () => {
    const all = setupLines([
      fixture("rail", "detected"),
      fixture("mannequin", "added"),
    ]);
    expect(all[1]).toBe(
      `Image 2 shows the same area with new furniture drawn in plainly (${MANNEQUIN_WORDS}, as a plain grey figure); the drawing fixes place and size, not the finish.`,
    );
    expect(all).toContain(
      `2. new mannequin (${MANNEQUIN_WORDS}), not in image 1, standing where image 2 shows it: it stays bare, without garments.`,
    );
    expect(all.join("\n")).not.toContain(
      "(a mannequin as a plain grey figure)",
    );
  });

  it("says of a mannequin of the photo only that it stays as it is and stays empty", () => {
    const all = setupLines([
      fixture("mannequin", "detected"),
      fixture("rail", "added"),
    ]);
    expect(all).toContain(
      "1. mannequin ALREADY VISIBLE in image 1 at this place: it stays as it is and stays empty.",
    );
    expect(all.join("\n")).not.toContain(MANNEQUIN_STAYS);
    expect(all.join("\n")).not.toContain("hang behind");
  });

  it("is the tested text without an arrangement, and puts the note with its exemption after the list", () => {
    const all = setupLines(AREA, "A rotated rail.");
    expect(all).toContain("Note from the planner: A rotated rail.");
    expect(all.at(-1)).toMatch(
      /^Except for what the planner's note asks for, t/,
    );
    expect(setupLines([])[0]).toBe("Image 1 shows an area of a shop wall.");
    expect(setupLines([])).not.toContain(
      "The furniture of the area, from left to right (image 2 shows where each piece stands):",
    );
  });

  it("drops the empty fixtures of the photo first when the list does not fit, and stays within the cap", () => {
    const wall: Arrangement = [
      ...Array.from({ length: 23 }, () => fixture("rail", "detected")),
      fixture("table", "added"),
    ];
    const out = buildWallRenderPrompt(
      [],
      { kelvin: 10000, intensity: 100 },
      "y".repeat(MAX_NOTE_CHARS),
      wall,
      [],
      true,
    );
    expect(out.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
    expect(out).toContain("new display table");
  });

  it("still keeps the furniture of the photo in the first line when the length rule dropped all of it", () => {
    const wall: Arrangement = [
      fixture("rail", "detected"),
      ...Array.from({ length: MAX_ARRANGED_FIXTURES - 1 }, () =>
        fixture("mannequin", "added"),
      ),
    ];
    const out = buildWallRenderPrompt(
      [],
      { kelvin: 10000, intensity: 100 },
      "y".repeat(MAX_NOTE_CHARS),
      wall,
      [],
      true,
    );
    expect(out).not.toContain("ALREADY VISIBLE");
    expect(out.split("\n")[0]).toBe(
      "Image 1 shows an area of a shop wall; the furniture in it stays as it is.",
    );
  });
});

describe("POST /api/wall/render with fixtures that carry no pieces", () => {
  it("accepts an arrangement of fixtures without pieces and words them", async () => {
    const { harness, image } = await setup();
    const response = await runJob(
      harness,
      "render",
      await renderForm({
        spec: {
          region: REGION,
          light: LIGHT,
          refs: [],
          arrangement: [
            fixture("rail", "detected"),
            fixture("table", "added", [coat]),
          ],
        },
      }),
    );
    expect(response.status).toBe(200);
    const [submitted] = image.to(MODEL_PATH);
    const body = submitted?.body as Record<string, unknown>;
    expect(String(body["prompt"])).toContain(
      "1. clothing rail ALREADY VISIBLE in image 1 at this place: it stays as it is and stays empty.",
    );
  });
});
