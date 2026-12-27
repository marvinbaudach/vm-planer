import { describe, expect, it } from "vitest";
import { buildClearPrompt } from "../src/probe/prompts.ts";
import { buildWallClearPrompt } from "../src/wall/clear-prompt.ts";

// The frame sits at x 20..80 of a crop that is 100 px wide.
const CROP = { left: 0, top: 0, width: 100, height: 50 };
const REGION = { left: 20, top: 0, width: 60, height: 50 };

describe("buildWallClearPrompt with removeUnlisted", () => {
  it("names a kept entry with its position in percent of the crop", () => {
    const prompt = buildWallClearPrompt(
      [{ type: "rail", x: 0.1, width: 0.5, keep: true }],
      CROP,
      REGION,
      true,
    );
    expect(prompt).toContain(
      "leave them completely empty, with nothing hanging on, standing on or lying on them: " +
        "a clothing rail between 26 % and 56 % of the image width from the left.",
    );
    expect(prompt).not.toContain("Remove these fixtures completely");
  });

  it("puts an unchecked entry on a line of its own", () => {
    const lines = buildWallClearPrompt(
      [
        { type: "rail", x: 0, width: 0.5, keep: true },
        { type: "cabinet", x: 0.5, width: 0.5, keep: false },
      ],
      CROP,
      REGION,
      true,
    ).split("\n");
    const kept = lines.findIndex((line) => line.startsWith("Keep exactly"));
    expect(lines[kept]).toContain("a clothing rail between 20 % and 50 % of");
    expect(lines[kept]).not.toContain("cabinet");
    expect(lines[kept + 1]).toBe(
      "Remove these fixtures completely: a cabinet between 50 % and 80 % of the image width from the left.",
    );
  });

  it("joins several entries with semicolons, in the probe's words", () => {
    const prompt = buildWallClearPrompt(
      [
        { type: "shelf", x: 0, width: 0.1, keep: true },
        { type: "table", x: 0.5, width: 0.1, keep: true },
        { type: "mannequin", x: 0.2, width: 0.1, keep: false },
      ],
      CROP,
      REGION,
      true,
    );
    expect(prompt).toContain("a shelf unit between 20 %");
    expect(prompt).toContain("; a display table between 50 %");
    expect(prompt).toContain(
      "Remove these fixtures completely: a mannequin between 32 %",
    );
  });

  it("uses the probe's sentence when nothing is kept", () => {
    const prompt = buildWallClearPrompt(
      [{ type: "rail", x: 0, width: 0.5, keep: false }],
      CROP,
      REGION,
      true,
    );
    expect(prompt).toContain(
      "There are no fixtures to keep: remove every fixture as well.",
    );
    expect(prompt).toContain(
      "Remove these fixtures completely: a clothing rail",
    );
  });

  it("also removes wall signs and rugs, after the kept fixtures and before the clean-up", () => {
    const lines = buildWallClearPrompt(
      [{ type: "table", x: 0.1, width: 0.5, keep: true }],
      CROP,
      REGION,
      true,
    ).split("\n");
    const kept = lines.findIndex((line) =>
      line.startsWith("Keep exactly these fixtures"),
    );
    const signs = lines.findIndex(
      (line) => line.includes("brand signs") && line.includes("rugs"),
    );
    const cleanUp = lines.findIndex((line) =>
      line.startsWith("Where something was removed"),
    );
    expect(kept).toBeGreaterThan(-1);
    expect(lines[kept]).toContain("a display table between 26 % and 56 %");
    expect(signs).toBeGreaterThan(kept);
    expect(cleanUp).toBeGreaterThan(signs);
    expect(lines.filter((line) => line.includes("brand signs"))).toHaveLength(
      1,
    );
  });

  it("is the probe's prompt, line for line, without entries", () => {
    const probe = buildClearPrompt({
      keptFixtures: [],
    } as unknown as Parameters<typeof buildClearPrompt>[0]);
    expect(buildWallClearPrompt([], CROP, REGION, true)).toBe(probe);
  });
});

describe("buildWallClearPrompt by default", () => {
  const instructsToRemoveUnlisted = (prompt: string): boolean =>
    /not listed|remove every fixture|Keep exactly/.test(prompt);

  it("removes the merchandise only and keeps all furniture, whatever the list", () => {
    for (const detected of [
      [],
      [{ type: "rail", x: 0.1, width: 0.5, keep: true }],
      [{ type: "rail", x: 0.1, width: 0.5, keep: false }],
    ] as const) {
      const prompt = buildWallClearPrompt(detected, CROP, REGION);
      expect(prompt).toContain("Remove only the merchandise");
      expect(prompt).toContain(
        "Keep every piece of furniture, fixture, decoration, plant and architectural element exactly as it is",
      );
      expect(instructsToRemoveUnlisted(prompt)).toBe(false);
      expect(prompt).not.toMatch(/brand signs|rugs/);
    }
  });

  it("is byte for byte the merchandise-only prompt for a fixed example", () => {
    const prompt = buildWallClearPrompt(
      [
        { type: "rail", x: 0, width: 0.5, keep: true },
        { type: "cabinet", x: 0.5, width: 0.5, keep: false },
      ],
      CROP,
      REGION,
    );
    expect(prompt).toBe(
      [
        "Edit this photo of a shop wall area.",
        "Remove only the merchandise: every garment, shoe, bag, accessory, folded item, hanger and price tag, and anything else displayed for sale.",
        "Keep every piece of furniture, fixture, decoration, plant and architectural element exactly as it is: in the same place, with the same shape, material and colour. Do not remove, move, redraw or replace any of them, except the fixtures named below for removal.",
        "These fixtures stay in place and must be left completely empty, with nothing hanging on, standing on or lying on them: a clothing rail between 20 % and 50 % of the image width from the left.",
        "Remove these fixtures completely: a cabinet between 50 % and 80 % of the image width from the left.",
        "Where merchandise or a fixture was removed, show the wall, floor and shadows that would be behind it.",
        "Leave the wall, floor, ceiling, lighting, colours, camera perspective and framing exactly as they are.",
        "Do not add people, text or new objects.",
      ].join("\n"),
    );
  });

  it("differs from the prompt with removeUnlisted", () => {
    const entries = [{ type: "rail", x: 0.1, width: 0.5, keep: true }] as const;
    const byDefault = buildWallClearPrompt(entries, CROP, REGION);
    const everything = buildWallClearPrompt(entries, CROP, REGION, true);
    expect(byDefault).not.toBe(everything);
    expect(everything).toContain("that are not listed below");
  });

  it("says that kept fixtures stay, empty, and names no exception without removals", () => {
    const lines = buildWallClearPrompt(
      [{ type: "rail", x: 0.1, width: 0.5, keep: true }],
      CROP,
      REGION,
    ).split("\n");
    expect(lines).toContain(
      "These fixtures stay in place and must be left completely empty, with nothing hanging on, standing on or lying on them: " +
        "a clothing rail between 26 % and 56 % of the image width from the left.",
    );
    expect(lines.join("\n")).not.toContain("except the fixtures");
    expect(lines.join("\n")).not.toContain("Remove these fixtures");
  });

  it("removes an unchecked fixture in addition and exempts it from the keep sentence", () => {
    const lines = buildWallClearPrompt(
      [
        { type: "rail", x: 0, width: 0.5, keep: true },
        { type: "cabinet", x: 0.5, width: 0.5, keep: false },
      ],
      CROP,
      REGION,
    ).split("\n");
    const keep = lines.find((line) => line.startsWith("Keep every piece"));
    expect(keep).toMatch(/, except the fixtures named below for removal\.$/);
    const removed = lines.findIndex((line) =>
      line.startsWith("Remove these fixtures completely: a cabinet"),
    );
    expect(removed).toBeGreaterThan(-1);
    expect(lines.join("\n")).not.toContain("no fixtures to keep");
  });

  it("does not claim a fixture is kept when every entry is unchecked", () => {
    const prompt = buildWallClearPrompt(
      [{ type: "rail", x: 0, width: 0.5, keep: false }],
      CROP,
      REGION,
    );
    expect(prompt).not.toContain("These fixtures stay");
    expect(prompt).toContain(
      "Remove these fixtures completely: a clothing rail",
    );
  });
});
