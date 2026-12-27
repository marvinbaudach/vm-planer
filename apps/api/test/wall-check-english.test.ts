import { ALL_PRODUCTS } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { FAKE_CHECK, FAKE_CHECK_EN } from "../src/model/fake.ts";
import { checkRender } from "../src/wall/check.ts";
import {
  CHECK_SYSTEM,
  CHECK_SYSTEM_EN,
  CHECK_TOOL,
  CHECK_TOOL_EN,
  checkUserText,
} from "../src/wall/check-prompt.ts";
import { MAX_FINDING_TEXT_CHARS } from "../src/wall/config.ts";
import { plainPng } from "./support/images.ts";
import { scriptedModel } from "./support/scripted-model.ts";
import { LIGHT, REGION, renderForm } from "./support/wall-render.ts";
import { wallHarness } from "./support/wall.ts";

const PRODUCT = ALL_PRODUCTS.find((product) => product.en !== undefined);
const ARRANGEMENT = [
  {
    type: "rail" as const,
    origin: "detected" as const,
    pieces: [
      {
        product: PRODUCT?.name ?? "",
        display: "hanging_front" as const,
        quantity: 1,
      },
      {
        product: "Unbekannt",
        display: "hanging_side" as const,
        quantity: 1,
      },
    ],
  },
];

describe("the English check request", () => {
  it("changes only the sentence about `text` in the system prompt", () => {
    const sentence = (system: string): string => {
      const from = system.indexOf("For each finding give `text`");
      return system.slice(from, system.indexOf(" And give `fix`"));
    };
    const rest = (system: string): string =>
      system.replace(sentence(system), "");
    expect(rest(CHECK_SYSTEM_EN)).toBe(rest(CHECK_SYSTEM));
    expect(sentence(CHECK_SYSTEM_EN)).toBe(
      `For each finding give \`text\`: one English sentence of at most ${String(MAX_FINDING_TEXT_CHARS)} characters for the person who made the plan, saying what is wrong and where (“on the left”, “in the middle niche”, “on the table”). Name each piece by its \`label\` in \`<plan>\`. Use the page's words: fixture, rail, shelf level, position, piece, products, guideline, layout. Write British English with “ ” for quotations.`,
    );
    expect(CHECK_SYSTEM_EN).toContain(
      "Use the page's words: fixture, rail, shelf level, position, piece, products, guideline, layout.",
    );
    expect(CHECK_SYSTEM).not.toContain("Use the page's words");
    expect(CHECK_SYSTEM_EN).not.toContain("German");
    expect(CHECK_SYSTEM_EN).toContain("And give `fix`: one English sentence");
  });

  it("says English in the tool's descriptions", () => {
    expect(CHECK_TOOL_EN.name).toBe(CHECK_TOOL.name);
    expect(CHECK_TOOL_EN.description).toContain("an English text");
    expect(CHECK_TOOL_EN.description).not.toContain("German");
    const schema = JSON.stringify(CHECK_TOOL_EN.inputSchema);
    expect(schema).toContain("One English sentence");
    expect(schema).not.toContain("German");
  });

  it("gives each known piece its English name as `label`, the product stays German", () => {
    const text = checkUserText(ARRANGEMENT, ALL_PRODUCTS, "en");
    const plan = JSON.parse(text.slice(7, text.indexOf("\n</plan>"))) as {
      pieces: Record<string, unknown>[];
    }[];
    expect(plan[0]?.pieces[0]).toMatchObject({
      product: PRODUCT?.name,
      label: PRODUCT?.en?.name,
    });
    expect(plan[0]?.pieces[1]).not.toHaveProperty("label");
  });

  it("leaves the German plan without `label`", () => {
    expect(checkUserText(ARRANGEMENT, ALL_PRODUCTS)).not.toContain("label");
    expect(checkUserText(ARRANGEMENT, ALL_PRODUCTS, "de")).toBe(
      checkUserText(ARRANGEMENT, ALL_PRODUCTS),
    );
  });

  it("asks the model in English for `lang` en and in German without it", async () => {
    const model = scriptedModel([{ toolInput: { findings: [] } }]);
    const picture = await plainPng(1200, 800, [120, 120, 120]);
    const sketch = await plainPng(300, 200, [10, 200, 10]);
    await checkRender({
      picture,
      sketch,
      spec: { region: REGION, arrangement: ARRANGEMENT, lang: "en" },
      model,
    });
    await checkRender({
      picture,
      sketch,
      spec: { region: REGION, arrangement: ARRANGEMENT },
      model,
    });
    const [english, german] = model.requests;
    expect(english?.system).toEqual([CHECK_SYSTEM_EN]);
    expect(english?.tool).toBe(CHECK_TOOL_EN);
    expect(english?.lang).toBe("en");
    const message = english?.messages[0];
    if (message?.role !== "user") throw new Error("no user message");
    expect(message.text).toContain('"label"');
    expect(german?.system).toEqual([CHECK_SYSTEM]);
    expect(german?.tool).toBe(CHECK_TOOL);
    expect(german?.lang).toBe("de");
  });
});

describe("POST /api/wall/render/check with lang", () => {
  const specOf = (extra: Record<string, unknown>) => ({
    region: REGION,
    light: LIGHT,
    refs: [],
    ...extra,
  });

  it("answers the fake provider's English finding for `lang` en", async () => {
    const harness = wallHarness();
    const response = await harness.postTo(
      "render/check",
      await renderForm({ spec: specOf({ lang: "en" }) }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      verdict: "minor",
      findings: FAKE_CHECK_EN.findings,
    });
  });

  it("answers the German finding without `lang`", async () => {
    const harness = wallHarness();
    const response = await harness.postTo("render/check", await renderForm());
    expect(await response.json()).toEqual({
      verdict: "minor",
      findings: FAKE_CHECK.findings,
    });
  });

  it("sends the English prompt to the model and keeps the finding's English text", async () => {
    const model = scriptedModel([
      {
        toolInput: {
          findings: [
            {
              kind: "extra_piece",
              severity: "major",
              text: "A coat hangs on the left that is not in the plan.",
              fix: "Remove the coat from the left rod.",
            },
          ],
        },
      },
    ]);
    const harness = wallHarness({ model });
    const response = await harness.postTo(
      "render/check",
      await renderForm({
        spec: specOf({ lang: "en", arrangement: ARRANGEMENT }),
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      verdict: "major",
      findings: [{ text: "A coat hangs on the left that is not in the plan." }],
    });
    expect(model.requests[0]?.system[0]).toBe(CHECK_SYSTEM_EN);
  });

  it("drops a “ quotation the cut leaves open, with the words inside it", async () => {
    const text = `${"x".repeat(115)} rail “a coat that hangs on the left rod”`;
    const model = scriptedModel([
      {
        toolInput: {
          findings: [
            { kind: "extra_piece", severity: "minor", text, fix: "Remove it." },
          ],
        },
      },
    ]);
    const harness = wallHarness({ model });
    const response = await harness.postTo(
      "render/check",
      await renderForm({ spec: specOf({ lang: "en" }) }),
    );
    expect(await response.json()).toMatchObject({
      findings: [{ text: `${"x".repeat(115)} rail…` }],
    });
  });

  it("refuses a language that is neither de nor en with 400", async () => {
    const model = scriptedModel([{ toolInput: { findings: [] } }]);
    const harness = wallHarness({ model });
    const response = await harness.postTo(
      "render/check",
      await renderForm({ spec: specOf({ lang: "fr" }) }),
    );
    expect(response.status).toBe(400);
    expect(model.requests).toHaveLength(0);
  });
});
