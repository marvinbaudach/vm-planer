import { describe, expect, it } from "vitest";
import { regionToPixels } from "../src/image/region.ts";
import { CaseSchema } from "../src/probe/case.ts";
import type { CaseSpec } from "../src/probe/case.ts";
import {
  buildClearPrompt,
  buildProbeRenderPrompt,
  describeLight,
  framedForCrop,
  referencedProducts,
} from "../src/probe/prompts.ts";

const base = {
  photo: "photo.jpg",
  region: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
  keptFixtures: ["the rail on the left"],
  sketch: "sketch.png",
  fixtures: [
    {
      number: 1,
      type: "rail",
      xPercent: 5,
      widthPercent: 40,
      depth: "wall",
      origin: "detected",
    },
    {
      number: 2,
      type: "table",
      xPercent: 55,
      widthPercent: 35,
      depth: "front",
      origin: "added",
    },
  ],
  placements: [
    { fixture: 1, productIndex: 2, display: "hanging_front", quantity: 1 },
    { fixture: 2, productIndex: 0, display: "folded_stack", quantity: 3 },
    { fixture: 1, productIndex: 2, display: "hanging_side", quantity: 1 },
  ],
  products: [
    { name: "Camel coat", image: "a.png" },
    { name: "Unused knit", image: "b.png" },
    { name: "Red dress", image: "c.png" },
  ],
  light: { kelvin: 3000, intensity: 60 },
};

function spec(
  overrides: Partial<Record<keyof CaseSpec, unknown>> = {},
): CaseSpec {
  return CaseSchema.parse({ ...base, ...overrides });
}

describe("buildClearPrompt", () => {
  it("removes merchandise, keeps the listed fixtures empty and the scene unchanged", () => {
    const prompt = buildClearPrompt(spec());
    expect(prompt).toMatch(/remove all merchandise/i);
    expect(prompt).toContain("the rail on the left");
    expect(prompt).toMatch(/completely empty/i);
    expect(prompt).toMatch(/wall, floor, ceiling, lighting.*perspective/i);
  });

  it("says so when no fixture stays", () => {
    expect(buildClearPrompt(spec({ keptFixtures: [] }))).toMatch(
      /remove every fixture/i,
    );
  });
});

describe("buildProbeRenderPrompt", () => {
  const prompt = buildProbeRenderPrompt(spec({ regionWidthMeters: 3.5 }));

  it("explains the images", () => {
    expect(prompt).toContain("Image 1");
    expect(prompt).toContain("Image 2");
    expect(prompt).toContain("Images 3 to 4 are the product photos");
  });

  it("has one line per fixture", () => {
    expect(prompt).toContain("Fixture 1: clothing rail");
    expect(prompt).toContain("Fixture 2: display table");
    expect(prompt).toMatch(/already in the photo/);
    expect(prompt).toMatch(/new, to be added/);
    expect(prompt).toMatch(/in front, in the room/);
  });

  it("has one line per placement and points at the reference image of the used product only", () => {
    const lines = prompt
      .split("\n")
      .filter((line) => line.startsWith("- On fixture"));
    expect(lines).toHaveLength(3);
    // Used products in first-use order: index 2 -> image 3, index 0 -> image 4.
    expect(lines[0]).toContain('"Red dress" as shown in image 3');
    expect(lines[1]).toContain('"Camel coat" as shown in image 4');
    expect(lines[1]).toContain("quantity 3");
    expect(lines[2]).toContain("turned sideways");
    expect(prompt).not.toContain("Unused knit");
  });

  it("translates the light and the scale into words", () => {
    expect(prompt).toContain(
      "Light: warm spotlight, medium brightness (3000 K, 60 %)",
    );
    expect(prompt).toContain("3.5 metres wide");
  });

  it("states the prohibitions", () => {
    expect(prompt).toMatch(
      /Do not add people, extra fixtures or extra products/,
    );
    expect(prompt).toMatch(/Do not add any text/);
    expect(prompt).toMatch(
      /Do not change the colours or patterns of the products/,
    );
  });

  it("omits the scale line without a width", () => {
    expect(buildProbeRenderPrompt(spec())).not.toMatch(/metres wide/);
  });
});

describe("framedForCrop", () => {
  it("remaps region percentages and metres to the margin crop, with a clamped margin", () => {
    // The left margin is clamped at the photo border, the other sides are not.
    const size = { width: 1000, height: 500 };
    const region = { x: 0.02, y: 0.1, width: 0.5, height: 0.5 };
    const crop = regionToPixels(region, size, 0.15);
    const inner = regionToPixels(region, size, 0);
    expect(crop).toMatchObject({ left: 0, width: 595 });
    const relative = { left: inner.left - crop.left, width: inner.width };
    expect(relative).toEqual({ left: 20, width: 500 });

    const input = spec({ regionWidthMeters: 4 });
    const framed = framedForCrop(input, relative, crop);
    // 5 % of the region = 25 px, plus the 20 px offset = 45 px of 595.
    expect(framed.fixtures[0]).toMatchObject({
      xPercent: 7.6,
      widthPercent: 33.6,
    });
    expect(framed.regionWidthMeters).toBe(4.8);
    // The input is untouched.
    expect(input.fixtures[0]).toMatchObject({ xPercent: 5, widthPercent: 40 });
    expect(buildProbeRenderPrompt(framed)).toContain(
      "left edge 7.6 % from the left of the image",
    );
  });
});

describe("referencedProducts and describeLight", () => {
  it("lists distinct indices in first-use order", () => {
    expect(referencedProducts(spec())).toEqual([2, 0]);
  });

  it("covers the light range", () => {
    expect(describeLight({ kelvin: 2700, intensity: 20 })).toContain(
      "warm spotlight, low brightness",
    );
    expect(describeLight({ kelvin: 4000, intensity: 50 })).toContain(
      "warm white",
    );
    expect(describeLight({ kelvin: 4800, intensity: 90 })).toContain(
      "neutral white light, high",
    );
    expect(describeLight({ kelvin: 6500, intensity: 90 })).toContain("cool");
  });
});

describe("CaseSchema", () => {
  it("rejects placements pointing nowhere and more than six products", () => {
    expect(
      CaseSchema.safeParse({
        ...base,
        placements: [
          { fixture: 9, productIndex: 0, display: "flat", quantity: 1 },
        ],
      }).success,
    ).toBe(false);
    expect(
      CaseSchema.safeParse({
        ...base,
        placements: [
          { fixture: 1, productIndex: 7, display: "flat", quantity: 1 },
        ],
      }).success,
    ).toBe(false);
    expect(
      CaseSchema.safeParse({
        ...base,
        products: Array.from({ length: 7 }, (_, i) => ({
          name: `p${String(i)}`,
          image: "x.png",
        })),
      }).success,
    ).toBe(false);
  });

  it("rejects a region leaving the photo", () => {
    expect(
      CaseSchema.safeParse({
        ...base,
        region: { x: 0.8, y: 0, width: 0.5, height: 0.5 },
      }).success,
    ).toBe(false);
  });

  it("accepts the tracked example case", async () => {
    const { readFileSync } = await import("node:fs");
    const raw: unknown = JSON.parse(
      readFileSync(
        new URL("../probe/cases/example/case.json", import.meta.url),
        "utf8",
      ),
    );
    expect(CaseSchema.safeParse(raw).success).toBe(true);
  });
});

describe("buildProbeRenderPrompt without clearing", () => {
  it("does not call the area empty when --skip-clear leaves the merchandise", () => {
    const cleared = buildProbeRenderPrompt(spec());
    const skipped = buildProbeRenderPrompt(spec(), { areaCleared: false });
    expect(cleared).toContain("Image 1 shows an empty area");
    expect(skipped).not.toContain("empty area");
    expect(skipped).toMatch(/may still hold merchandise/);
    expect(skipped).toMatch(/Replace any merchandise/);
  });
});
