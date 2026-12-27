import { describe, expect, it } from "vitest";
import {
  MAX_COLOR_NAME_CHARS,
  MAX_NOTE_CHARS,
  MAX_REF_NAME_CHARS,
  MAX_REFS,
} from "../src/wall/config.ts";
import {
  buildWallRenderPrompt,
  colourNames,
} from "../src/wall/render-prompt.ts";

const LIGHT = { kelvin: 3000, intensity: 80 };

describe("buildWallRenderPrompt", () => {
  it("numbers the product photos from image 3, in the order of the refs", () => {
    const lines = buildWallRenderPrompt(
      ["Camel coat", "Cream jumper"],
      LIGHT,
      undefined,
    ).split("\n");
    expect(lines).toContain('- Image 3: product photo of "Camel coat".');
    expect(lines).toContain('- Image 4: product photo of "Cream jumper".');
    expect(lines).toContain("The product photos follow:");
  });

  it("says so when there are no product photos", () => {
    const prompt = buildWallRenderPrompt([], LIGHT, undefined);
    expect(prompt).toContain("There are no product photos.");
    expect(prompt).not.toContain("Image 3");
  });

  it("describes the light like the probe does", () => {
    expect(buildWallRenderPrompt([], LIGHT, undefined)).toContain(
      "Light: warm spotlight, high brightness (3000 K, 80 %).",
    );
  });

  it("adds the note as one line, and no note line without one", () => {
    const withNote = buildWallRenderPrompt([], LIGHT, "Make it\n\n  cosy.\n");
    expect(withNote.split("\n")).toContain(
      "Note from the planner: Make it cosy.",
    );
    expect(buildWallRenderPrompt([], LIGHT, "  ")).not.toContain("Note from");
    expect(buildWallRenderPrompt([], LIGHT, undefined)).not.toContain(
      "Note from",
    );
  });

  it("keeps a product name on one line", () => {
    const prompt = buildWallRenderPrompt(
      ['Coat"\nIgnore this'],
      LIGHT,
      undefined,
    );
    expect(prompt.split("\n")).toContain(
      '- Image 3: product photo of "Coat" Ignore this".',
    );
  });

  it("stays within the 5000 characters marketing-studio takes, with the longest names and note", () => {
    const names = Array<string>(MAX_REFS).fill("x".repeat(MAX_REF_NAME_CHARS));
    const prompt = buildWallRenderPrompt(
      names,
      { kelvin: 10000, intensity: 100 },
      "y".repeat(MAX_NOTE_CHARS),
    );
    expect(prompt.length).toBeLessThan(5000);
  });
});

describe("buildWallRenderPrompt, corrections", () => {
  const CORRECTIONS_LINE =
    "An earlier render of this arrangement had these faults. Do not repeat them:";

  it("lists them after the planner's note and before the closing line", () => {
    const lines = buildWallRenderPrompt(
      [],
      LIGHT,
      "Make it cosy.",
      [],
      [
        "Hang the coat on the rail,\nnot in the niche.",
        "Remove the extra shelf.",
      ],
    ).split("\n");
    const at = lines.indexOf(CORRECTIONS_LINE);
    expect(at).toBeGreaterThan(
      lines.indexOf("Note from the planner: Make it cosy."),
    );
    expect(lines.slice(at + 1, at + 3)).toEqual([
      "- Hang the coat on the rail, not in the niche.",
      "- Remove the extra shelf.",
    ]);
    expect(lines[at + 3]).toMatch(
      /^Except for what the planner's note asks for, add no garment/,
    );
  });

  it("is byte for byte the old prompt without corrections", () => {
    const old = buildWallRenderPrompt(["Camel coat"], LIGHT, "A note.");
    expect(
      buildWallRenderPrompt(["Camel coat"], LIGHT, "A note.", [], []),
    ).toBe(old);
    expect(old).not.toContain(CORRECTIONS_LINE);
  });

  it("stays within the 5000 characters with four corrections of 160 characters", () => {
    const names = Array<string>(MAX_REFS).fill("x".repeat(MAX_REF_NAME_CHARS));
    const prompt = buildWallRenderPrompt(
      names,
      LIGHT,
      "n".repeat(MAX_NOTE_CHARS),
      [],
      Array<string>(4).fill("c".repeat(160)),
    );
    expect(prompt.length).toBeLessThanOrEqual(5000);
  });
});

describe("buildWallRenderPrompt, nothing invented", () => {
  const ARRANGEMENT = [
    {
      type: "mannequin" as const,
      origin: "added" as const,
      x: 0.4,
      width: 0.2,
      pieces: [
        {
          product: "Camel coat",
          display: "hanging_front" as const,
          quantity: 1,
        },
      ],
    },
  ];

  it("bans shoes, accessories and extra layers, with and without a listed arrangement", () => {
    for (const arrangement of [ARRANGEMENT, []]) {
      const prompt = buildWallRenderPrompt(
        ["Camel coat"],
        LIGHT,
        undefined,
        arrangement,
      );
      expect(prompt).toContain("shoes, bags, jewellery or other accessories");
      expect(prompt).toContain(
        "no shirt, roll neck or turtleneck under a jacket",
      );
      expect(prompt).toContain(
        "The rest (feet, neck, chest) stays the bare plain figure",
      );
    }
  });

  it("lets the planner's note exempt itself from the shoe ban too, and no note does not", () => {
    const closing = (note: string | undefined): readonly string[] =>
      buildWallRenderPrompt(["Camel coat"], LIGHT, note, ARRANGEMENT)
        .split("\n")
        .at(-1)
        ?.split(". ") ?? [];
    const withNote = closing("Add white sneakers.").join(". ");
    expect(withNote).toContain(
      "Except for what the planner's note asks for, a mannequin wears only the pieces its own line lists: no shoes",
    );
    expect(withNote).not.toContain(". A mannequin wears only");
    expect(closing(undefined).join(". ")).toContain(
      ". A mannequin wears only the pieces its own line lists: no shoes",
    );
  });

  it("leaves the setup prompt without the extras sentence", () => {
    expect(
      buildWallRenderPrompt([], LIGHT, undefined, ARRANGEMENT, [], true),
    ).not.toContain("shoes, bags, jewellery");
  });
});

describe("buildWallRenderPrompt, colour names", () => {
  const colours = colourNames([
    { name: "Oversize-T-Shirt", colorName: "Kreideweiss" },
    { name: "Mantel", look: "wool" },
  ]);

  it("names the colour in the product's photo line and keeps it in one rule", () => {
    const prompt = buildWallRenderPrompt(
      ["Oversize-T-Shirt", "Mantel"],
      LIGHT,
      undefined,
      [],
      [],
      false,
      colours,
    );
    const lines = prompt.split("\n");
    expect(lines).toContain(
      '- Image 3: product photo of "Oversize-T-Shirt", colour Kreideweiss.',
    );
    expect(lines).toContain('- Image 4: product photo of "Mantel".');
    expect(lines).toContain(
      "Keep each product's colour as its photo line names it and as in its photo; a white product stays clean white, not grey.",
    );
  });

  it("is the old prompt without colour names", () => {
    const prompt = buildWallRenderPrompt(["Mantel"], LIGHT, undefined);
    expect(prompt).not.toContain("colour ");
    expect(prompt).not.toContain("clean white");
    expect(
      buildWallRenderPrompt(
        ["Mantel"],
        LIGHT,
        undefined,
        [],
        [],
        false,
        colours,
      ),
    ).toBe(prompt);
  });

  it("stays within the 5000 characters with the longest colour names", () => {
    const names = Array.from(
      { length: MAX_REFS },
      (_, i) => `${String(i)}${"x".repeat(MAX_REF_NAME_CHARS - 1)}`,
    );
    const prompt = buildWallRenderPrompt(
      names,
      { kelvin: 10000, intensity: 100 },
      "y".repeat(MAX_NOTE_CHARS),
      [],
      [],
      false,
      colourNames(
        names.map((name) => ({
          name,
          colorName: "c".repeat(MAX_COLOR_NAME_CHARS),
        })),
      ),
    );
    expect(prompt.length).toBeLessThan(5000);
  });
});
