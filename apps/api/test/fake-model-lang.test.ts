import { RenderCheckSchema, collectionById } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import {
  FAKE_ARRANGE_NOTE,
  FAKE_ARRANGE_NOTE_EN,
  FAKE_ARRANGE_REASON,
  FAKE_ARRANGE_REASON_EN,
  FAKE_CHECK,
  FAKE_CHECK_EN,
  createFakeModel,
} from "../src/model/fake.ts";
import { arrangeTool } from "../src/wall/arrange-prompt.ts";
import { CHECK_TOOL } from "../src/wall/check-prompt.ts";
import type { ModelRequest } from "../src/model/types.ts";

const GERMAN = /[äöüÄÖÜß«»]|\b(ohne|Beispiel|Beispielhinweis)\b/;

const WALL = [
  { id: "a", type: "table", slotCount: 2, allowedDisplays: ["flat"] },
];

const stockingText = `<wall>\n${JSON.stringify(WALL)}\n</wall>\n\n<collection>\n${JSON.stringify(
  collectionById("maxmara").products.map(({ id, category }) => ({
    id,
    category,
  })),
)}\n</collection>\n\n<guideline>\n\n</guideline>`;

const stockRequest = (lang?: "de" | "en"): ModelRequest => ({
  system: ["system"],
  messages: [{ role: "user", text: stockingText }],
  tool: arrangeTool(collectionById("maxmara").products),
  ...(lang === undefined ? {} : { lang }),
});

type Stocked = { placements: { reason: string }[]; notes: string[] };

const stocked = async (request: ModelRequest): Promise<Stocked> =>
  (await createFakeModel().callTool(request)).toolCall?.input as Stocked;

describe("the fake model's language", () => {
  it("stocks with English placeholders for lang en", async () => {
    const input = await stocked(stockRequest("en"));
    expect(input.placements.length).toBeGreaterThan(0);
    for (const placement of input.placements) {
      expect(placement.reason).toBe(FAKE_ARRANGE_REASON_EN);
    }
    expect(input.notes).toEqual([FAKE_ARRANGE_NOTE_EN]);
    expect(JSON.stringify(input)).not.toMatch(GERMAN);
  });

  it.each([undefined, "de" as const])(
    "stocks with German placeholders for lang %s",
    async (lang) => {
      const input = await stocked(stockRequest(lang));
      for (const placement of input.placements) {
        expect(placement.reason).toBe(FAKE_ARRANGE_REASON);
      }
      expect(input.notes).toEqual([FAKE_ARRANGE_NOTE]);
    },
  );

  it("checks with an English finding for lang en and a German one otherwise", async () => {
    const ask = async (lang?: "de" | "en") =>
      (
        await createFakeModel().callTool({
          system: ["system"],
          messages: [{ role: "user", text: "Compare image 2 with image 1." }],
          tool: CHECK_TOOL,
          ...(lang === undefined ? {} : { lang }),
        })
      ).toolCall?.input;
    expect(await ask("en")).toEqual(FAKE_CHECK_EN);
    expect(await ask("de")).toEqual(FAKE_CHECK);
    expect(await ask()).toEqual(FAKE_CHECK);
    expect(FAKE_CHECK_EN.findings[0]?.text).not.toMatch(GERMAN);
    expect(
      RenderCheckSchema.safeParse({ verdict: "minor", ...FAKE_CHECK_EN })
        .success,
    ).toBe(true);
  });
});
