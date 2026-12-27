import {
  DEFAULT_HANG,
  DisplaySchema,
  displaysForProduct,
  quantityRange,
  slotTakes,
  type Collection,
  type Display,
  type Fixture,
  type Lang,
} from "@vm-planner/wall";
import {
  ModelTimeoutError,
  ModelUnavailableError,
  type ModelClient,
  type ModelMessage,
  type ModelRequest,
  type ModelResponse,
} from "../model/types.ts";
import { spreadRails } from "./arrange-spread.ts";
import {
  ARRANGE_TOOL_NAME,
  arrangeSystem,
  arrangeTool,
  arrangeUserText,
} from "./arrange-prompt.ts";
import {
  ARRANGE_TIMEOUT_MS,
  MAX_ARRANGE_NOTE_CHARS,
  MAX_ARRANGE_NOTES,
  MAX_REASON_CHARS,
} from "./config.ts";
import { WallError } from "./errors.ts";

/** One stocked slot, as the route answers it. */
export type ArrangedPlacement = {
  fixtureId: string;
  slotIndex: number;
  productId: string;
  display: Display;
  quantity: number;
  reason: string;
};

export type Arrangement = {
  placements: ArrangedPlacement[];
  notes: string[];
  stats: {
    /** Entries of the accepted answer that broke a rule and were left out. */
    dropped: number;
    /** Model calls made: 1 or 2. */
    attempts: number;
  };
};

export type ArrangeInput = {
  guideline: string;
  fixtures: readonly Fixture[];
  /** The wall's collection: the products, ids and tool come from it, never from the page. */
  collection: Collection;
  model: ModelClient;
  /** The language of the reasons and notes; German when absent. */
  lang?: Lang;
};

/** The model is asked once, and once more when its answer is unusable. */
const MAX_ATTEMPTS = 2;
/** The stack size when the model names none. */
const DEFAULT_STACK = 3;
/** A reason is cut out of the feedback after this many distinct causes. */
const MAX_FEEDBACK_CAUSES = 8;

type Checked = {
  placements: ArrangedPlacement[];
  /** How many entries were dropped, per cause. */
  dropped: Map<string, number>;
  /** Set when the answer is not an object with a `placements` array. */
  unreadable: boolean;
  notes: string[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** At most `limit` UTF-16 units, trimmed, without a split surrogate pair at the end. */
function cut(text: string, limit: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= limit) return trimmed;
  const head = trimmed.slice(0, limit);
  const last = head.charCodeAt(head.length - 1);
  const isHighSurrogate = last >= 0xd800 && last <= 0xdbff;
  return (isHighSurrogate ? head.slice(0, -1) : head).trim();
}

/**
 * Set, not checked: a stack takes 2 to 6 pieces and a hanging piece 2 to 6 (`quantityRange`),
 * 3 when none is named and for a hanging piece below the minimum, whatever junk it was;
 * everything else, `standing` too, one.
 */
function quantityFor(display: Display, asked: unknown): number {
  const { min, max } = quantityRange(display);
  if (min === max) return 1;
  if (typeof asked !== "number" || !Number.isFinite(asked)) {
    return display === "folded_stack" ? DEFAULT_STACK : DEFAULT_HANG;
  }
  const rounded = Math.round(asked);
  const raised =
    display !== "folded_stack" && rounded < min ? DEFAULT_HANG : rounded;
  return Math.min(Math.max(raised, min), max);
}

function notesOf(answer: Record<string, unknown>): string[] {
  const raw = answer["notes"];
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((note: unknown) =>
      typeof note === "string" ? [cut(note, MAX_ARRANGE_NOTE_CHARS)] : [],
    )
    .filter((note) => note !== "")
    .slice(0, MAX_ARRANGE_NOTES);
}

/**
 * Reads the answer's envelope leniently and checks every entry on its own:
 * one bad entry costs that entry, not the answer.
 */
function check(
  input: unknown,
  fixtures: readonly Fixture[],
  productIds: ReadonlySet<string>,
): Checked {
  const dropped = new Map<string, number>();
  if (!isRecord(input) || !Array.isArray(input["placements"])) {
    return { placements: [], dropped, unreadable: true, notes: [] };
  }
  const byId = new Map(fixtures.map((fixture) => [fixture.id, fixture]));
  const taken = new Set<string>();
  const placements: ArrangedPlacement[] = [];
  const drop = (cause: string): void => {
    dropped.set(cause, (dropped.get(cause) ?? 0) + 1);
  };

  for (const entry of input["placements"] as unknown[]) {
    if (!isRecord(entry)) {
      drop("an entry is not an object");
      continue;
    }
    const { fixtureId, slotIndex, productId, reason } = entry;
    const fixture =
      typeof fixtureId === "string" ? byId.get(fixtureId) : undefined;
    if (fixture === undefined) {
      drop("the fixtureId is not one of the fixtures in <wall>");
      continue;
    }
    if (
      typeof slotIndex !== "number" ||
      !Number.isInteger(slotIndex) ||
      slotIndex < 0 ||
      slotIndex >= fixture.columns * fixture.rows
    ) {
      drop("the slotIndex lies outside the fixture");
      continue;
    }
    if (typeof productId !== "string" || !productIds.has(productId)) {
      drop("the productId is not in <collection>");
      continue;
    }
    if (!slotTakes(fixture.type, slotIndex, productId)) {
      drop("the slot does not take the product");
      continue;
    }
    const display = DisplaySchema.safeParse(entry["display"]);
    if (
      !display.success ||
      !displaysForProduct(fixture.type, productId).includes(display.data)
    ) {
      drop("the display is not allowed for the fixture's type");
      continue;
    }
    const slotKey = `${fixture.id}\u0000${String(slotIndex)}`;
    if (taken.has(slotKey)) {
      drop("the slot was named twice");
      continue;
    }
    const sentence =
      typeof reason === "string" ? cut(reason, MAX_REASON_CHARS) : "";
    if (sentence === "") {
      drop("the reason is empty");
      continue;
    }
    taken.add(slotKey);
    placements.push({
      fixtureId: fixture.id,
      slotIndex,
      productId,
      display: display.data,
      quantity: quantityFor(display.data, entry["quantity"]),
      reason: sentence,
    });
  }
  return { placements, dropped, unreadable: false, notes: notesOf(input) };
}

function droppedCount(checked: Checked): number {
  return [...checked.dropped.values()].reduce((sum, count) => sum + count, 0);
}

function feedbackText(checked: Checked): string {
  if (checked.unreadable) {
    return `The input must be an object with a \`placements\` array and a \`notes\` array. Call ${ARRANGE_TOOL_NAME} again with the complete stocking.`;
  }
  const causes = [...checked.dropped]
    .slice(0, MAX_FEEDBACK_CAUSES)
    .map(([cause, count]) => `- ${cause} (${String(count)}x)`);
  const detail =
    causes.length === 0
      ? "The list of placements was empty."
      : `Every placement was rejected:\n${causes.join("\n")}`;
  return `${detail}\nCall ${ARRANGE_TOOL_NAME} again with the complete stocking; use only the fixtures, slots and displays in <wall> and the product ids in <collection>, and give every placement a reason.`;
}

/** The messages that follow a rejected answer, in the same conversation. */
function retryMessages(
  response: ModelResponse,
  checked: Checked | undefined,
): ModelMessage[] {
  if (response.toolCall === undefined || checked === undefined) {
    return [
      { role: "assistant", text: "(no tool call)" },
      {
        role: "user",
        text: `Your reply did not call ${ARRANGE_TOOL_NAME}. Call it now with the complete stocking.`,
      },
    ];
  }
  return [
    {
      role: "assistant",
      toolUse: { id: response.toolCall.id, input: response.toolCall.input },
    },
    {
      role: "toolResult",
      toolUseId: response.toolCall.id,
      isError: true,
      text: feedbackText(checked),
    },
  ];
}

async function ask(
  model: ModelClient,
  request: ModelRequest,
): Promise<ModelResponse> {
  try {
    return await model.callTool(request);
  } catch (error) {
    if (error instanceof ModelTimeoutError) {
      throw new WallError(
        "model_timeout",
        "The model did not answer in time.",
        {
          cause: error,
        },
      );
    }
    if (error instanceof ModelUnavailableError) {
      throw new WallError("model_failed", "The model call failed.", {
        cause: error,
      });
    }
    throw error;
  }
}

/**
 * Stocks the wall's fixtures by the guideline with one model call, and a
 * second one in the same conversation when the first answer has no tool call,
 * an unreadable envelope or no valid placement. The second answer is the last:
 * still nothing is `model_failed`. A timeout is `model_timeout` and not
 * retried; an unavailable model is `model_failed`.
 */
export async function arrangeWall(input: ArrangeInput): Promise<Arrangement> {
  const lang = input.lang ?? "de";
  const messages: ModelMessage[] = [
    {
      role: "user",
      text: arrangeUserText(
        input.guideline,
        input.fixtures,
        input.collection.products,
        lang,
      ),
    },
  ];
  const tool = arrangeTool(input.collection.products, lang);
  const productIds: ReadonlySet<string> = new Set(
    input.collection.products.map((product) => product.id),
  );
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const response = await ask(input.model, {
      system: [arrangeSystem(lang)],
      messages,
      tool,
      timeoutMs: ARRANGE_TIMEOUT_MS,
      lang,
    });
    const checked =
      response.toolCall === undefined
        ? undefined
        : check(response.toolCall.input, input.fixtures, productIds);
    if (checked !== undefined && checked.placements.length > 0) {
      return {
        placements: spreadRails(input.fixtures, checked.placements, lang),
        notes: checked.notes,
        stats: { dropped: droppedCount(checked), attempts: attempt },
      };
    }
    messages.push(...retryMessages(response, checked));
  }
  throw new WallError("model_failed", "The model gave no usable stocking.");
}
