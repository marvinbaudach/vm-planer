import {
  catalog,
  resolveDraft,
  RuleSetDraftSchema,
  validateRuleSet,
  zodIssues,
  ruleSetDraftJsonSchema,
  type Issue,
  type RuleSet,
  type RuleSetDraft,
  type RulesErrorCode,
  type RulesResponse,
} from "@vm-planner/core";
import type { RuleCache, CacheLookup } from "./cache.ts";
import type { Clock } from "./clock.ts";
import {
  ModelTimeoutError,
  ModelUnavailableError,
  NO_USAGE,
  type ModelClient,
  type ModelMessage,
  type ModelResponse,
  type ModelUsage,
  type ToolDefinition,
  type UpstreamFailure,
} from "./model/types.ts";
import {
  guidelineMessage,
  systemBlocks,
  TOOL_DESCRIPTION,
  TOOL_NAME,
} from "./prompt/system.ts";
import { PROMPT_VERSION } from "./prompt/version.ts";
import type { Admission } from "./rate-limit.ts";

const MAX_ISSUES_IN_RETRY = 20;

export type TranslateDeps = {
  model: ModelClient;
  cache: RuleCache;
  clock: Clock;
  /** Called once per cache miss, before the model; cache hits never count. */
  admit: () => Admission;
};

/** What the request cost, for the log line. */
export type TranslateStats = {
  cached: boolean;
  /** Model calls made: 0 for a cache hit, 1 or 2 otherwise. */
  attempts: number;
  usage: ModelUsage;
  /** Set when the model call failed with a known upstream reason. */
  upstream?: UpstreamFailure;
};

export type TranslateOutcome =
  | { ok: true; response: RulesResponse; stats: TranslateStats }
  | {
      ok: false;
      code: RulesErrorCode;
      message: string;
      retryAfterSeconds?: number;
      stats: TranslateStats;
    };

type Checked =
  | { ok: true; draft: RuleSetDraft; ruleSet: RuleSet }
  | { ok: false; issues: Issue[] };

/** Parse, resolve spans against the exact request string, validate. */
function checkDraft(input: unknown, guideline: string): Checked {
  const parsed = RuleSetDraftSchema.safeParse(input);
  if (!parsed.success) return { ok: false, issues: zodIssues(parsed.error) };
  const resolved = resolveDraft(parsed.data, guideline);
  if ("issues" in resolved) return { ok: false, issues: resolved.issues };
  const issues = validateRuleSet(resolved.ruleSet, { catalog, guideline });
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, draft: parsed.data, ruleSet: resolved.ruleSet };
}

const sumUsage = (a: ModelUsage, b: ModelUsage): ModelUsage => ({
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
  cacheCreationTokens: a.cacheCreationTokens + b.cacheCreationTokens,
});

function issueLines(issues: readonly Issue[]): string {
  const lines = issues
    .slice(0, MAX_ISSUES_IN_RETRY)
    .map(
      (issue) =>
        `- ${issue.path === "" ? "(root)" : issue.path}: ${issue.message}`,
    );
  const more = issues.length - MAX_ISSUES_IN_RETRY;
  return more > 0
    ? [...lines, `- ... and ${String(more)} more`].join("\n")
    : lines.join("\n");
}

/** The messages that follow a rejected answer, in the same conversation. */
function retryMessages(
  response: ModelResponse,
  issues: readonly Issue[],
): ModelMessage[] {
  if (response.toolCall === undefined) {
    return [
      { role: "assistant", text: "(no tool call)" },
      {
        role: "user",
        text: `Your reply did not call ${TOOL_NAME}. Call it now with the full rule set for the guideline.`,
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
      text: `The rule set was rejected. Fix every issue and call ${TOOL_NAME} again with the complete corrected rule set:\n${issueLines(issues)}`,
    },
  ];
}

type Attempt =
  | { kind: "answer"; response: ModelResponse }
  | {
      kind: "failure";
      code: RulesErrorCode;
      message: string;
      upstream?: UpstreamFailure;
    };

async function callModel(
  model: ModelClient,
  messages: readonly ModelMessage[],
  tool: ToolDefinition,
): Promise<Attempt> {
  try {
    const response = await model.callTool({
      system: systemBlocks(),
      messages,
      tool,
    });
    return { kind: "answer", response };
  } catch (error) {
    if (error instanceof ModelTimeoutError) {
      return {
        kind: "failure",
        code: "model_timeout",
        message: "The model took too long to answer.",
      };
    }
    if (error instanceof ModelUnavailableError) {
      return {
        kind: "failure",
        code: "model_unavailable",
        message: "The model is not available right now.",
        ...(error.upstream === undefined ? {} : { upstream: error.upstream }),
      };
    }
    throw error;
  }
}

function lookupFor(guideline: string, model: ModelClient): CacheLookup {
  return {
    guideline,
    catalogVersion: catalog.version,
    promptVersion: PROMPT_VERSION,
    model: model.model,
  };
}

/**
 * The LLM step: cache, then rate limit, then one model call with one
 * validation retry. `guideline` must be the exact string the client sent,
 * because rule spans are offsets into it.
 */
export async function translate(
  guideline: string,
  deps: TranslateDeps,
): Promise<TranslateOutcome> {
  const { model, cache, clock, admit } = deps;
  const lookup = lookupFor(guideline, model);

  const hit = await cache.get(lookup);
  if (hit !== undefined) {
    const checked = checkDraft(hit.draft, guideline);
    if (checked.ok) {
      return {
        ok: true,
        response: {
          ruleSet: checked.ruleSet,
          cached: true,
          model: hit.model,
          promptVersion: hit.promptVersion,
        },
        stats: { cached: true, attempts: 0, usage: NO_USAGE },
      };
    }
  }

  const admission = admit();
  if (!admission.allowed) {
    return {
      ok: false,
      code: "rate_limited",
      message: "Too many requests. Please try again later.",
      retryAfterSeconds: admission.retryAfterSeconds,
      stats: { cached: false, attempts: 0, usage: NO_USAGE },
    };
  }

  const tool: ToolDefinition = {
    name: TOOL_NAME,
    description: TOOL_DESCRIPTION,
    inputSchema: ruleSetDraftJsonSchema(),
  };
  let usage = NO_USAGE;
  let attempts = 0;
  let messages: readonly ModelMessage[] = [
    { role: "user", text: guidelineMessage(guideline) },
  ];

  for (;;) {
    attempts += 1;
    const attempt = await callModel(model, messages, tool);
    const stats = (): TranslateStats => ({ cached: false, attempts, usage });
    if (attempt.kind === "failure") {
      return {
        ok: false,
        code: attempt.code,
        message: attempt.message,
        stats: {
          ...stats(),
          ...(attempt.upstream === undefined
            ? {}
            : { upstream: attempt.upstream }),
        },
      };
    }
    usage = sumUsage(usage, attempt.response.usage);

    const checked: Checked =
      attempt.response.toolCall === undefined
        ? { ok: false, issues: [] }
        : checkDraft(attempt.response.toolCall.input, guideline);
    if (checked.ok) {
      try {
        await cache.put(lookup, checked.draft, new Date(clock()));
      } catch {
        // The cache is an optimisation; a full disk must not fail the request.
      }
      return {
        ok: true,
        response: {
          ruleSet: checked.ruleSet,
          cached: false,
          model: model.model,
          promptVersion: PROMPT_VERSION,
        },
        stats: stats(),
      };
    }
    if (attempts >= 2) {
      return {
        ok: false,
        code: "model_invalid_output",
        message: "The model did not return a usable rule set.",
        stats: stats(),
      };
    }
    messages = [
      ...messages,
      ...retryMessages(attempt.response, checked.issues),
    ];
  }
}
