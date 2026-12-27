import {
  CATALOG_VERSION,
  RulesErrorSchema,
  RulesRequestSchema,
  RulesResponseSchema,
  type RulesError,
  type RulesResponse,
} from "@vm-planner/core";

export const RULES_PATH = "/api/rules";

/** The api gives each model attempt 15 s and may retry once; the web gives up after 35 s. */
export const REQUEST_TIMEOUT_MS = 35_000;

const SECONDS_PER_MINUTE = 60;

export type RulesFailureKind =
  | "unauthorized"
  | "catalogChanged"
  | "rateLimited"
  | "invalidInput"
  | "unavailable";

/** A failed request with the copy to show; the current arrangement stays on every failure. */
export type RulesFailure = {
  kind: RulesFailureKind;
  message: string;
};

export type RulesOutcome =
  | { kind: "success"; response: RulesResponse }
  /** The caller's own abort: nothing to show. */
  | { kind: "aborted" }
  | { kind: "failure"; failure: RulesFailure };

export type RequestRulesOptions = {
  /** Aborts the request; the outcome is then `aborted`. */
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

const UNAVAILABLE: RulesFailure = {
  kind: "unavailable",
  message:
    "The rule agent is unavailable right now. The examples keep working.",
};

const failure = (value: RulesFailure): RulesOutcome => ({
  kind: "failure",
  failure: value,
});

function rateLimitedMessage(
  retryAfterSeconds: number | undefined,
  header: string | null,
): string {
  const headerSeconds =
    header !== null && /^\d+$/.test(header.trim())
      ? Number(header.trim())
      : undefined;
  const seconds = retryAfterSeconds ?? headerSeconds;
  const wait =
    seconds === undefined
      ? "later"
      : `in ${minutesLabel(Math.max(1, Math.ceil(seconds / SECONDS_PER_MINUTE)))}`;
  return `Too many requests. Try again ${wait}. The examples keep working.`;
}

const minutesLabel = (minutes: number): string =>
  `${String(minutes)} ${minutes === 1 ? "minute" : "minutes"}`;

function failureFor(
  error: RulesError["error"],
  retryAfter: string | null,
): RulesFailure {
  switch (error.code) {
    case "unauthorized":
      return {
        kind: "unauthorized",
        message:
          "Custom guidelines need access through your demo link. The examples work without it.",
      };
    case "unknown_catalog_version":
      return {
        kind: "catalogChanged",
        message: "The collection has changed. Reload the page.",
      };
    case "rate_limited":
      return {
        kind: "rateLimited",
        message: rateLimitedMessage(error.retryAfterSeconds, retryAfter),
      };
    case "invalid_input":
      return {
        kind: "invalidInput",
        message: "This guideline can't be processed.",
      };
    case "not_found":
    case "model_invalid_output":
    case "model_unavailable":
    case "model_timeout":
    case "internal":
      return UNAVAILABLE;
  }
}

async function readJson(
  response: Response,
  signal: AbortSignal,
): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch (error) {
    // An aborted read must reach the abort handling; any other failure is an unparsable body.
    if (signal.aborted) throw error;
    return undefined;
  }
}

function interpret(response: Response, body: unknown): RulesOutcome {
  if (response.ok) {
    const parsed = RulesResponseSchema.safeParse(body);
    return parsed.success
      ? { kind: "success", response: parsed.data }
      : failure(UNAVAILABLE);
  }
  const parsed = RulesErrorSchema.safeParse(body);
  return parsed.success
    ? failure(
        failureFor(parsed.data.error, response.headers.get("Retry-After")),
      )
    : failure(UNAVAILABLE);
}

/**
 * `POST /api/rules` with the guideline exactly as given. Never throws: every
 * outcome is a value. A timeout counts as unavailable, a caller abort as
 * `aborted`.
 */
export async function requestRules(
  guideline: string,
  options: RequestRulesOptions = {},
): Promise<RulesOutcome> {
  const { signal, fetchImpl = fetch, timeoutMs = REQUEST_TIMEOUT_MS } = options;
  const request = RulesRequestSchema.safeParse({
    guideline,
    catalogVersion: CATALOG_VERSION,
  });
  if (!request.success) {
    return failure({
      kind: "invalidInput",
      message: "This guideline can't be processed.",
    });
  }
  if (signal?.aborted) return { kind: "aborted" };

  const controller = new AbortController();
  const abortFromCaller = (): void => {
    controller.abort();
  };
  signal?.addEventListener("abort", abortFromCaller, { once: true });
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetchImpl(RULES_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request.data),
      signal: controller.signal,
    });
    const outcome = interpret(
      response,
      await readJson(response, controller.signal),
    );
    return signal?.aborted ? { kind: "aborted" } : outcome;
  } catch {
    // Network failure, timeout or abort: only the caller's own abort is silent.
    return signal?.aborted ? { kind: "aborted" } : failure(UNAVAILABLE);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abortFromCaller);
  }
}
