import { EXAMPLES, type RulesErrorCode } from "@vm-planner/core";
import { vi } from "vitest";

const example = EXAMPLES[1];
if (!example) throw new Error("no example");

/** The rule set the fake api answers with: that of the second bundled example. */
export const API_RULE_SET = example.ruleSet;

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export const successResponse = (): Response =>
  json({
    ruleSet: API_RULE_SET,
    cached: false,
    model: "fake",
    promptVersion: "1",
  });

export const errorResponse = (
  code: RulesErrorCode,
  status: number,
  retryAfterSeconds?: number,
): Response =>
  json(
    {
      error: {
        code,
        message: "Server wording.",
        ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
      },
    },
    status,
  );

export const fetchAnswering = (response: () => Response) =>
  vi.fn<typeof fetch>(() => Promise.resolve(response()));

/** A fetch that never answers and rejects like the platform once it is aborted. */
export function hangingFetch() {
  return vi.fn<typeof fetch>(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      }),
  );
}

/** The parsed JSON body of the n-th call. */
export function sentBody(
  fetchMock: ReturnType<typeof vi.fn<typeof fetch>>,
  call = 0,
): unknown {
  const init = fetchMock.mock.calls[call]?.[1];
  return JSON.parse(typeof init?.body === "string" ? init.body : "") as unknown;
}
