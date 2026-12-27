import {
  COLLECTION,
  createFixture,
  resizeFixture,
  type Fixture,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import {
  FAKE_ARRANGE_NOTE_EN,
  FAKE_ARRANGE_REASON_EN,
} from "../src/model/fake.ts";
import type { ArrangedPlacement } from "../src/wall/arrange.ts";
import {
  ARRANGE_SYSTEM,
  arrangeSystem,
  arrangeTool,
  arrangeUserText,
} from "../src/wall/arrange-prompt.ts";
import {
  SPREAD_REASON,
  SPREAD_REASON_EN,
  spreadRails,
} from "../src/wall/arrange-spread.ts";
import { scriptedModel } from "./support/scripted-model.ts";
import { wallHarness } from "./support/wall.ts";

const rail = createFixture({
  id: "rail-1",
  type: "rail",
  origin: "detected",
  x: 0.1,
  width: 0.3,
});
const table = createFixture({
  id: "table-1",
  type: "table",
  origin: "added",
  x: 0.5,
  width: 0.2,
});

/** What would give a German prompt away: its letters, its quotation marks and its words. */
const GERMAN = /[äöüÄÖÜß«»]|German|Erfahrung|Beispiel/;

const body = (lang?: unknown) =>
  JSON.stringify({
    guideline: "Coats to the front.",
    fixtures: [rail, table],
    collection: "boss",
    ...(lang === undefined ? {} : { lang }),
  });

describe("the English stocking prompt", () => {
  const english = arrangeSystem("en");

  it("differs from the German one in the last paragraph only", () => {
    const head = (text: string) => text.slice(0, text.lastIndexOf("\n\n"));
    expect(head(english)).toBe(head(ARRANGE_SYSTEM));
    expect(arrangeSystem("de")).toBe(ARRANGE_SYSTEM);
    expect(english.slice(english.lastIndexOf("\n\n") + 2)).toBe(
      "For every placement give a `reason`: one English sentence of at most 15 words that names the rule of the guideline it follows, or says that it is experience or an adaptation to this wall. In `notes` list, in English, in at most six short sentences, what of the guideline could not be met at this wall or was adapted, and what fixtures the guideline expects that are missing. No notes when everything fits. Use the page's words: fixture, rail, shelf level, position, piece, products, guideline, layout. Write British English with “ ” for quotations.",
    );
  });

  it("gives the page's words in English only", () => {
    expect(english).toContain(
      "Use the page's words: fixture, rail, shelf level, position, piece, products, guideline, layout.",
    );
    expect(ARRANGE_SYSTEM).not.toContain("Use the page's words");
  });

  it("holds no German instruction", () => {
    expect(english).not.toMatch(GERMAN);
  });

  it("names English in the tool's descriptions and nothing German", () => {
    const tool = arrangeTool(COLLECTION, "en");
    expect(tool.description).toBe(arrangeTool(COLLECTION).description);
    const json = JSON.stringify(tool);
    expect(json).toContain("One English sentence");
    expect(json).toContain("English sentences of at most");
    expect(json).not.toMatch(GERMAN);
  });

  it("keeps the German tool as it was without a language", () => {
    expect(JSON.stringify(arrangeTool(COLLECTION))).toContain(
      "One German sentence",
    );
    expect(arrangeTool(COLLECTION, "de")).toEqual(arrangeTool(COLLECTION));
  });

  it("lists the collection with the English name, colour and fabric", () => {
    const text = arrangeUserText("", [rail], COLLECTION, "en");
    const entries = JSON.parse(
      /<collection>\n([\s\S]*?)\n<\/collection>/.exec(text)?.[1] ?? "",
    ) as Record<string, unknown>[];
    const first = COLLECTION[0];
    expect(entries[0]).toEqual({
      id: first?.id,
      name: first?.en?.name,
      category: first?.category,
      colorName: first?.en?.colorName,
      ...(first?.en?.fabric === undefined ? {} : { fabric: first.en.fabric }),
    });
    expect(first?.en?.name).not.toBe(first?.name);
  });

  it("leaves the guideline as written", () => {
    const text = arrangeUserText("Mäntel nach vorn.", [rail], COLLECTION, "en");
    expect(text).toContain("<guideline>\nMäntel nach vorn.\n</guideline>");
  });
});

describe("POST /api/wall/arrange with a language", () => {
  const asked = async (lang?: unknown) => {
    const model = scriptedModel([{ toolInput: { placements: [], notes: [] } }]);
    const response = await wallHarness({ model }).post("arrange", body(lang));
    return { model, response };
  };

  it("asks in English for lang en: prompt, tool, products and the call's lang", async () => {
    const { model } = await asked("en");
    const request = model.requests[0];
    expect(request?.lang).toBe("en");
    expect(request?.system).toEqual([arrangeSystem("en")]);
    expect(JSON.stringify(request?.tool)).toContain("One English sentence");
    const first = request?.messages[0];
    const text = first?.role === "user" ? first.text : "";
    expect(text).toContain(COLLECTION[0]?.en?.name ?? "missing");
  });

  it("asks in German without a lang and for lang de, byte for byte as before", async () => {
    for (const lang of [undefined, "de"]) {
      const { model } = await asked(lang);
      const request = model.requests[0];
      expect(request?.lang).toBe("de");
      expect(request?.system).toEqual([ARRANGE_SYSTEM]);
      expect(request?.tool).toEqual(arrangeTool(COLLECTION));
    }
  });

  it("answers 400 for a language that is none of the two", async () => {
    const { response } = await asked("fr");
    expect(response.status).toBe(400);
  });

  it("answers English placeholder texts from the fake provider", async () => {
    const response = await wallHarness().post("arrange", body("en"));
    expect(response.status).toBe(200);
    const answer = (await response.json()) as {
      placements: ArrangedPlacement[];
      notes: string[];
    };
    expect(answer.placements.length).toBeGreaterThan(0);
    for (const { reason } of answer.placements) {
      expect(reason).toBe(FAKE_ARRANGE_REASON_EN);
    }
    expect(answer.notes).toEqual([FAKE_ARRANGE_NOTE_EN]);
  });
});

describe("the sections the server fills", () => {
  const wide: Fixture = resizeFixture(rail, 4);
  const piece = (slotIndex: number): ArrangedPlacement => ({
    fixtureId: "rail-1",
    slotIndex,
    productId: "boss-suit-jacket",
    display: "hanging_front",
    quantity: 3,
    reason: "Rule.",
  });

  it("gives the repeated sections their reason in the page's language", () => {
    const placements = [piece(0)];
    const reasons = (lang?: "de" | "en") =>
      spreadRails([wide], placements, lang).map(({ reason }) => reason);
    expect(reasons("en")).toEqual([
      "Rule.",
      SPREAD_REASON_EN,
      SPREAD_REASON_EN,
      SPREAD_REASON_EN,
    ]);
    expect(SPREAD_REASON_EN).toBe(
      "Repeats the piece beside it so the rail hangs full.",
    );
    expect(reasons()).toEqual([
      "Rule.",
      SPREAD_REASON,
      SPREAD_REASON,
      SPREAD_REASON,
    ]);
  });
});
