import {
  DEFAULT_HANG,
  DisplaySchema,
  FixtureTypeSchema,
  ProductCategorySchema,
  displaysFor,
  slotTakes,
  type Lang,
  type ProductCategory,
} from "@vm-planner/wall";
import { z } from "zod";
import {
  EXAMPLES,
  normalizeGuideline,
  type RuleSetDraft,
} from "@vm-planner/core";
import { ARRANGE_TOOL_NAME } from "../wall/arrange-prompt.ts";
import { CHECK_TOOL_NAME } from "../wall/check-prompt.ts";
import { DETECT_TOOL_NAME } from "../wall/detect-prompt.ts";
import { fewShotExamples } from "../prompt/examples.ts";
import { extractGuideline } from "../prompt/system.ts";
import {
  NO_USAGE,
  type ModelClient,
  type ModelRequest,
  type ModelResponse,
} from "./types.ts";

export const FAKE_MODEL_ID = "fake";
export const FAKE_REASON = "Fake model: not translated.";

/** What the fake model reports for any wall photo: a rail and a shelf, each with its box. */
export const FAKE_FIXTURES = {
  fixtures: [
    { type: "rail", x: 0.08, width: 0.4, y: 0.2, height: 0.55 },
    { type: "shelf", x: 0.56, width: 0.3, y: 0.3, height: 0.5 },
  ],
};

export const FAKE_ARRANGE_REASON = "Beispiel ohne KI-Dienst.";
export const FAKE_ARRANGE_NOTE = "Beispielbestückung ohne KI-Dienst.";
export const FAKE_ARRANGE_REASON_EN = "Example without the AI service.";
export const FAKE_ARRANGE_NOTE_EN = "Example stocking without the AI service.";

/** What the fake check reports for any render: one minor finding, so the whole loop can be walked without a key. */
export const FAKE_CHECK = {
  findings: [
    {
      kind: "misplaced_piece",
      severity: "minor",
      text: "Beispielhinweis ohne KI-Dienst.",
      fix: "Example correction without the AI service.",
    },
  ],
};

/** The same finding with its `text` for the page in English. */
export const FAKE_CHECK_EN = {
  findings: [
    {
      kind: "misplaced_piece",
      severity: "minor",
      text: "Example note without the AI service.",
      fix: "Example correction without the AI service.",
    },
  ],
};

/** What the fake stocking reads of each fixture in the `<wall>` block. */
const WallBlockSchema = z.array(
  z.object({
    id: z.string(),
    type: FixtureTypeSchema,
    slotCount: z.number().int().nonnegative(),
    allowedDisplays: z.array(DisplaySchema),
  }),
);

/** What the fake stocking reads of each product in the `<collection>` block. */
const CollectionBlockSchema = z
  .array(
    z.object({ id: z.string(), category: ProductCategorySchema.optional() }),
  )
  .min(1);

const blockOf = (tag: string, userText: string | undefined): unknown =>
  parseJson(
    new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`).exec(userText ?? "")?.[1],
  );

function parseJson(text: string | undefined): unknown {
  try {
    return JSON.parse(text ?? "") as unknown;
  } catch {
    return undefined;
  }
}

/**
 * Fills the slots of the `<wall>` block in order with the products of its `<collection>` block:
 * each slot gets the next product, in cycling order, that it takes (`slotTakes`) and that has a
 * display there: one the fixture allows that `displaysFor` gives its category; a slot nothing
 * fits stays empty. A product gets a folded stack of three where those displays include one,
 * a hanging piece hangs in threes, otherwise the first display with quantity 1. A wall or
 * collection it cannot read gets no placements.
 */
function fakeArrangement(userText: string | undefined, lang: Lang): unknown {
  const wall = WallBlockSchema.safeParse(blockOf("wall", userText));
  const collection = CollectionBlockSchema.safeParse(
    blockOf("collection", userText),
  );
  if (!wall.success || !collection.success) {
    return { placements: [], notes: [] };
  }
  const products = collection.data;
  const english = lang === "en";
  let index = 0;
  const placements = wall.data.flatMap((fixture) => {
    const displaysOf = (category: ProductCategory | undefined) =>
      displaysFor(fixture.type, category).filter((display) =>
        fixture.allowedDisplays.includes(display),
      );
    return Array.from({ length: fixture.slotCount }, (_, slotIndex) => {
      const offset = products.findIndex((_product, step) => {
        const candidate = products[(index + step) % products.length];
        return (
          candidate !== undefined &&
          slotTakes(fixture.type, slotIndex, candidate.id) &&
          displaysOf(candidate.category).length > 0
        );
      });
      if (offset === -1) return [];
      const product = products[(index + offset) % products.length];
      index += offset + 1;
      const displays = displaysOf(product?.category);
      const stacks = displays.includes("folded_stack");
      const display = stacks ? "folded_stack" : displays[0];
      return [
        {
          fixtureId: fixture.id,
          slotIndex,
          productId: product?.id,
          display,
          quantity: stacks
            ? 3
            : display?.startsWith("hanging")
              ? DEFAULT_HANG
              : 1,
          reason: english ? FAKE_ARRANGE_REASON_EN : FAKE_ARRANGE_REASON,
        },
      ];
    }).flat();
  });
  return {
    placements,
    notes: [english ? FAKE_ARRANGE_NOTE_EN : FAKE_ARRANGE_NOTE],
  };
}

const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The substring of `guideline` that equals `quote` up to whitespace runs.
 * The request may differ from an example only in whitespace (the cache key
 * ignores it), so quotes are re-located instead of copied.
 */
function relocate(quote: string, guideline: string): string {
  const pattern = quote.trim().split(/\s+/).map(escapeRegExp).join("\\s+");
  return new RegExp(pattern).exec(guideline)?.[0] ?? quote;
}

function exampleDraft(guideline: string): RuleSetDraft | undefined {
  const normalized = normalizeGuideline(guideline);
  const index = EXAMPLES.findIndex(
    (example) => normalizeGuideline(example.guideline) === normalized,
  );
  const shot = fewShotExamples()[index];
  if (shot === undefined) return undefined;
  return {
    rules: shot.draft.rules.map((rule) => ({
      ...rule,
      source: { text: relocate(rule.source.text, guideline) },
    })),
    unsupported: shot.draft.unsupported.map((entry) => ({
      ...entry,
      text: relocate(entry.text, guideline),
    })),
  };
}

/** Sentences as substrings of the original string, so each quote resolves. */
function sentences(guideline: string): string[] {
  const found = (guideline.match(/[^.!?]+[.!?]*/g) ?? [])
    .map((sentence) => sentence.trim())
    .filter((sentence) => /[\p{L}\p{N}]/u.test(sentence));
  return found.length > 0 ? found : [guideline.trim()];
}

function untranslatedDraft(guideline: string): RuleSetDraft {
  return {
    rules: [],
    unsupported: sentences(guideline).map((text) => ({
      text,
      reason: FAKE_REASON,
    })),
  };
}

/**
 * Deterministic stand-in for the model: for the wall furniture tool it reports
 * `FAKE_FIXTURES`; for the stocking tool it fills every slot in order, with its placeholder texts in the request's `lang` (German when absent), as the check does; for rules it returns a bundled example's draft when
 * the guideline equals that example's (whitespace aside), otherwise lists
 * every sentence as unsupported. Runs the whole pipeline without a key.
 */
export function createFakeModel(): ModelClient {
  return {
    model: FAKE_MODEL_ID,
    callTool(request: ModelRequest): Promise<ModelResponse> {
      if (request.tool.name === DETECT_TOOL_NAME) {
        return Promise.resolve({
          toolCall: { id: "fake-tool-use", input: FAKE_FIXTURES },
          usage: NO_USAGE,
        });
      }
      if (request.tool.name === CHECK_TOOL_NAME) {
        return Promise.resolve({
          toolCall: {
            id: "fake-tool-use",
            input: request.lang === "en" ? FAKE_CHECK_EN : FAKE_CHECK,
          },
          usage: NO_USAGE,
        });
      }
      const first = request.messages[0];
      if (request.tool.name === ARRANGE_TOOL_NAME) {
        return Promise.resolve({
          toolCall: {
            id: "fake-tool-use",
            input: fakeArrangement(
              first?.role === "user" ? first.text : undefined,
              request.lang ?? "de",
            ),
          },
          usage: NO_USAGE,
        });
      }
      const guideline =
        first?.role === "user" ? extractGuideline(first.text) : undefined;
      const draft =
        guideline === undefined
          ? { rules: [], unsupported: [] }
          : (exampleDraft(guideline) ?? untranslatedDraft(guideline));
      return Promise.resolve({
        toolCall: { id: "fake-tool-use", input: draft },
        usage: NO_USAGE,
      });
    },
  };
}
