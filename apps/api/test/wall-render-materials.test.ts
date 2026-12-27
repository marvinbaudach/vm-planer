import {
  COLLECTION,
  MAX_FABRIC_LOOK_CHARS,
  type ArrangedFixture,
  type Arrangement,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { MAX_MARKETING_PROMPT_CHARS } from "../src/higgsfield/models.ts";
import {
  MAX_NOTE_CHARS,
  MAX_REF_NAME_CHARS,
  MAX_COLOR_NAME_CHARS,
  MAX_REFS,
} from "../src/wall/config.ts";
import { REST_LINE } from "../src/wall/render-arrangement.ts";
import { buildWallRenderPrompt } from "../src/wall/render-prompt.ts";
import { plainPng } from "./support/images.ts";
import { runJob } from "./support/wall-job.ts";
import {
  LIGHT,
  MODEL_PATH,
  REGION,
  renderForm,
  setup,
} from "./support/wall-render.ts";

const looks = COLLECTION.flatMap(({ name, fabricLook }) =>
  fabricLook === undefined ? [] : [{ name, look: fabricLook }],
);
const names = ["Zopfpullover", "Mantel"].concat(
  COLLECTION.map(({ name }) => name).filter(
    (name) => name !== "Zopfpullover" && name !== "Mantel",
  ),
);

const piece = (
  product: string,
  display: ArrangedFixture["pieces"][number]["display"],
  quantity = 1,
  position?: "top" | "bottom",
): ArrangedFixture["pieces"][number] => ({
  product,
  display,
  quantity,
  ...(position === undefined ? {} : { position }),
});

describe("the prompt does not carry the material", () => {
  it("keeps the photo lines and the keep rule as before the fabric looks", () => {
    const prompt = buildWallRenderPrompt(
      ["Zopfpullover", "Mantel"],
      LIGHT,
      undefined,
    );
    expect(prompt.split("\n")).toContain(
      '- Image 3: product photo of "Zopfpullover".',
    );
    expect(prompt.split("\n")).toContain(
      '- Image 4: product photo of "Mantel".',
    );
    expect(prompt).toContain(
      "Do not change the colours or patterns of the products.",
    );
    expect(prompt).not.toMatch(/Material:|materials/);
  });
});

describe("the prompt with the products of the collection", () => {
  const example: Arrangement = [
    {
      type: "rail",
      origin: "detected",
      pieces: [
        piece("Mantel", "hanging_front"),
        piece("Seidenkleid", "hanging_side"),
        piece("Samtblazer", "hanging_side"),
      ],
    },
    {
      type: "shelf",
      origin: "detected",
      pieces: [
        piece("Zopfpullover", "folded_stack", 3),
        piece("Hemdbluse", "folded_single"),
      ],
    },
    {
      type: "mannequin",
      origin: "added",
      pieces: [
        piece("Bouclé-Jacke", "worn", 1, "top"),
        piece("Lederhose", "worn", 1, "bottom"),
      ],
    },
    {
      type: "table",
      origin: "added",
      pieces: [piece("Flanellhose", "folded_single")],
    },
  ];

  it("lists every fixture inside the character cap", () => {
    const prompt = buildWallRenderPrompt(
      names,
      { kelvin: 4000, intensity: 70 },
      undefined,
      example,
    );
    const all = prompt.split("\n");
    expect(prompt.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
    expect(all.filter((line) => /^\d+\. /.test(line))).toHaveLength(
      example.length,
    );
    expect(all).not.toContain("Follow image 2 for the remaining fixtures.");
    expect(prompt).not.toContain("Material:");
  });

  it("still fits with the longest names and note", () => {
    // With seven longest names the mannequin sentences push the fourth fixture out of the list.
    const longNames = Array.from({ length: MAX_REFS - 2 }, (_, i) =>
      String(i).padEnd(MAX_REF_NAME_CHARS, "n"),
    );
    const prompt = buildWallRenderPrompt(
      longNames,
      { kelvin: 10000, intensity: 100 },
      "y".repeat(MAX_NOTE_CHARS),
      example,
    );
    expect(prompt.length).toBeLessThanOrEqual(MAX_MARKETING_PROMPT_CHARS);
    expect(
      prompt.split("\n").filter((line) => /^\d+\. /.test(line)),
    ).toHaveLength(example.length);
    expect(prompt.split("\n")).not.toContain(REST_LINE);
  });
});

describe("POST /api/wall/render with products", () => {
  const send = async (
    products: unknown,
    refCount = 2,
  ): Promise<{ status: number; prompt: string }> => {
    const { harness, image } = await setup();
    const ref = await plainPng(20, 20, [1, 2, 3]);
    const response = await runJob(
      harness,
      "render",
      await renderForm({
        refs: Array<Uint8Array>(refCount).fill(ref),
        spec: {
          region: REGION,
          light: LIGHT,
          refs: names.slice(0, refCount),
          ...(products === undefined ? {} : { products }),
        },
      }),
    );
    const [submitted] = image.to(MODEL_PATH);
    const body = submitted?.body as { prompt?: string } | undefined;
    return { status: response.status, prompt: body?.prompt ?? "" };
  };

  it("accepts products and writes no material into the prompt", async () => {
    const { status, prompt } = await send([
      { name: "Zopfpullover", look: "chunky cable-knit cashmere" },
      { name: "Lederhose", look: "nappa leather" },
    ]);
    expect(status).toBe(200);
    expect(prompt).toContain('- Image 3: product photo of "Zopfpullover".\n');
    expect(prompt).not.toContain("cashmere");
    expect(prompt).not.toContain("nappa leather");
    expect(prompt).not.toContain("Material:");
  });

  it("answers an older page's request, which sends no products, the same way", async () => {
    const { status, prompt } = await send(undefined);
    expect(status).toBe(200);
    expect(prompt).not.toContain("Material:");
    const withProducts = await send([
      { name: "Zopfpullover", look: "chunky cable-knit cashmere" },
      { name: "Mantel", look: "wool" },
    ]);
    expect(withProducts.prompt).toBe(prompt);
  });

  it("writes a product's colour name into its photo line, with or without a look", async () => {
    const { status, prompt } = await send([
      { name: "Zopfpullover", colorName: "Kreideweiss" },
      { name: "Mantel", look: "wool", colorName: "Kamel" },
    ]);
    expect(status).toBe(200);
    expect(prompt).toContain(
      '- Image 3: product photo of "Zopfpullover", colour Kreideweiss.\n',
    );
    expect(prompt).toContain(
      '- Image 4: product photo of "Mantel", colour Kamel.\n',
    );
    expect(prompt).toContain("a white product stays clean white, not grey");
    expect(prompt).not.toContain("wool");
  });

  it("takes up to eight product photos", async () => {
    const { status } = await send(undefined, 8);
    expect(status).toBe(200);
  });

  it("takes eight product photos with their looks", async () => {
    const { status, prompt } = await send(looks.slice(0, MAX_REFS), MAX_REFS);
    expect(status).toBe(200);
    expect(prompt).not.toContain("Material:");
  });

  it("refuses a look that is too long, an empty one, too many entries and a wrong shape", async () => {
    const entry = { name: "Mantel", look: "wool" };
    for (const products of [
      [{ name: "Mantel", look: "x".repeat(MAX_FABRIC_LOOK_CHARS + 1) }],
      [{ name: "Mantel", look: "" }],
      [{ name: "Mantel", colorName: "" }],
      [{ name: "Mantel", colorName: "x".repeat(MAX_COLOR_NAME_CHARS + 1) }],
      [{ name: "", look: "wool" }],
      Array<unknown>(MAX_REFS + 1).fill(entry),
      "wool",
    ]) {
      expect((await send(products)).status).toBe(400);
    }
  });
});
