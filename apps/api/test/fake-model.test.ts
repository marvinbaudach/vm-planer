import { EXAMPLES, RuleSetDraftSchema } from "@vm-planner/core";
import { collectionById } from "@vm-planner/wall";
import { describe, expect, it, vi } from "vitest";
import { createFakeModel, FAKE_REASON } from "../src/model/fake.ts";
import { arrangeTool } from "../src/wall/arrange-prompt.ts";
import { CHECK_TOOL } from "../src/wall/check-prompt.ts";
import { modelRequest } from "./support/request.ts";
import { TEST_BAG } from "./support/test-accessories.ts";
import { TEST_HAT } from "./support/test-hat.ts";

// The catalogue knows one hat and one bag, pair of shoes and belt, in Akris's collection, not a brand's own range.
vi.mock(
  "../../../packages/wall/src/collections/index.ts",
  async (importOriginal) => {
    const { withTestHat } = await import("./support/test-hat.ts");
    const { withTestAccessories } =
      await import("./support/test-accessories.ts");
    return withTestAccessories(withTestHat(await importOriginal()));
  },
);

async function draftFor(guideline: string): Promise<unknown> {
  const response = await createFakeModel().callTool(modelRequest(guideline));
  return response.toolCall?.input;
}

describe("fake model", () => {
  it("is named fake", () => {
    expect(createFakeModel().model).toBe("fake");
  });

  it.each(EXAMPLES.map((example) => [example.id, example] as const))(
    "returns the %s example's rules",
    async (_id, example) => {
      const draft = RuleSetDraftSchema.parse(await draftFor(example.guideline));
      expect(draft.rules.map((rule) => rule.source.text)).toEqual(
        example.ruleSet.rules.map((rule) => rule.source.text),
      );
      expect(draft.unsupported).toEqual(example.ruleSet.unsupported);
    },
  );

  it("re-locates quotes in a respaced example", async () => {
    const example = EXAMPLES[0];
    if (example === undefined) throw new Error("no example");
    const respaced = example.guideline.replace("Hero pieces", "Hero   pieces");
    const draft = RuleSetDraftSchema.parse(await draftFor(` ${respaced}\n`));
    const quotes = draft.rules.map((rule) => rule.source.text);
    expect(quotes).toContain("Hero   pieces at eye level.");
    for (const quote of quotes) expect(respaced).toContain(quote);
  });

  it("lists every sentence of another text as unsupported", async () => {
    const guideline = "Make it pop.  Use more red! Why not";
    const draft = RuleSetDraftSchema.parse(await draftFor(guideline));
    expect(draft.rules).toEqual([]);
    expect(draft.unsupported).toEqual([
      { text: "Make it pop.", reason: FAKE_REASON },
      { text: "Use more red!", reason: FAKE_REASON },
      { text: "Why not", reason: FAKE_REASON },
    ]);
    for (const entry of draft.unsupported)
      expect(guideline).toContain(entry.text);
  });

  it("answers the check tool with one minor finding", async () => {
    const response = await createFakeModel().callTool({
      system: ["system"],
      messages: [{ role: "user", text: "Compare image 2 with image 1." }],
      tool: CHECK_TOOL,
    });
    expect(response.toolCall?.input).toEqual({
      findings: [
        {
          kind: "misplaced_piece",
          severity: "minor",
          text: "Beispielhinweis ohne KI-Dienst.",
          fix: "Example correction without the AI service.",
        },
      ],
    });
  });

  describe("for the stocking tool", () => {
    const collectionBlock = (id: Parameters<typeof collectionById>[0]) =>
      `<collection>\n${JSON.stringify(
        collectionById(id).products.map(({ id: productId, category }) => ({
          id: productId,
          category,
        })),
      )}\n</collection>`;
    const stock = async (text: string): Promise<unknown> => {
      const response = await createFakeModel().callTool({
        system: ["system"],
        messages: [{ role: "user", text }],
        tool: arrangeTool(collectionById("maxmara").products),
      });
      return response.toolCall?.input;
    };
    type Stocked = { placements: Record<string, unknown>[]; notes: string[] };
    const stockWall = async (
      wall: unknown[],
      id: Parameters<typeof collectionById>[0],
    ): Promise<Stocked> =>
      (await stock(
        `<wall>\n${JSON.stringify(wall)}\n</wall>\n\n${collectionBlock(id)}\n\n<guideline>\n\n</guideline>`,
      )) as Stocked;
    const idsOf = (input: Stocked) =>
      input.placements.map((p) => [
        p["fixtureId"],
        p["slotIndex"],
        p["productId"],
        p["display"],
      ]);

    it("fills every slot of the wall block in order with the products of the collection block, each slot with the next product it takes", async () => {
      const wall = [
        { id: "a", type: "mannequin", slotCount: 3, allowedDisplays: ["worn"] },
        { id: "b", type: "cabinet", slotCount: 0, allowedDisplays: [] },
        {
          id: "c",
          type: "table",
          slotCount: 4,
          allowedDisplays: ["folded_single", "flat"],
        },
      ];
      const input = await stockWall(wall, "maxmara");
      expect(input.notes).toEqual(["Beispielbestückung ohne KI-Dienst."]);
      expect(idsOf(input)).toEqual([
        ["a", 0, "maxmara-icon-coat", "worn"],
        ["a", 1, "maxmara-trousers", "worn"],
        ["c", 0, "maxmara-skirt", "folded_single"],
        ["c", 1, "maxmara-blouse", "folded_single"],
        ["c", 2, "maxmara-icon-coat", "folded_single"],
        ["c", 3, "maxmara-trench", "folded_single"],
      ]);
      expect(input.placements.every((p) => p["quantity"] === 1)).toBe(true);
    });

    it("puts a hat on a mannequin's slot 2 and leaves it out of a rail", async () => {
      const wall = [
        { id: "m", type: "mannequin", slotCount: 3, allowedDisplays: ["worn"] },
        {
          id: "r",
          type: "rail",
          slotCount: 4,
          allowedDisplays: ["hanging_front"],
        },
      ];
      const input = await stockWall(wall, "akris");
      const hats = input.placements.filter(
        (p) => p["productId"] === TEST_HAT.id,
      );
      expect(hats.map((p) => [p["fixtureId"], p["slotIndex"]])).toEqual([
        ["m", 2],
      ]);
      expect(
        idsOf(input)
          .slice(0, 3)
          .map(([, slot]) => slot),
      ).toEqual([0, 1, 2]);
    });

    it("stands an accessory on a table and leaves it off a rail", async () => {
      const wall = [
        {
          id: "r",
          type: "rail",
          slotCount: 1,
          allowedDisplays: ["hanging_front", "hanging_side"],
        },
        {
          id: "t",
          type: "table",
          slotCount: 1,
          allowedDisplays: [
            "folded_single",
            "folded_stack",
            "flat",
            "standing",
          ],
        },
      ];
      const bagOnly = `<collection>\n${JSON.stringify([
        { id: TEST_BAG.id, category: "bag" },
      ])}\n</collection>`;
      const input = (await stock(
        `<wall>\n${JSON.stringify(wall)}\n</wall>\n\n${bagOnly}\n\n<guideline>\n\n</guideline>`,
      )) as Stocked;
      expect(idsOf(input)).toEqual([["t", 0, TEST_BAG.id, "standing"]]);
      expect(input.placements.map((p) => p["quantity"])).toEqual([1]);
    });

    it("leaves the head empty for a collection without a hat and a slot nothing fits", async () => {
      const wall = [
        { id: "m", type: "mannequin", slotCount: 3, allowedDisplays: ["worn"] },
      ];
      const input = await stockWall(wall, "boss");
      expect(input.placements.map((p) => p["slotIndex"])).toEqual([0, 1]);
    });

    it.each([
      "",
      "no wall here",
      "<wall>\nnot json\n</wall>",
      '<wall>\n{"id":"a"}\n</wall>',
      `<wall>\n[{"id":"a","type":"rail","slotCount":1,"allowedDisplays":["hanging_front"]}]\n</wall>`,
    ])(
      "gives no placements for an unreadable wall or a missing collection (%j)",
      async (text) => {
        expect(await stock(text)).toEqual({ placements: [], notes: [] });
      },
    );
  });
});
