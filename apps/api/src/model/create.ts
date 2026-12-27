import type { Env } from "../env.ts";
import { createAnthropicModel } from "./anthropic.ts";
import { createFakeModel } from "./fake.ts";
import type { ModelClient } from "./types.ts";

/** The model the environment names: the fake one, or Anthropic with the configured key and model. */
export function createModel(env: Env): ModelClient {
  if (env.modelProvider === "fake") return createFakeModel();
  if (env.anthropicApiKey === undefined) {
    throw new Error(
      "ANTHROPIC_API_KEY is required for the anthropic provider.",
    );
  }
  return createAnthropicModel({
    apiKey: env.anthropicApiKey,
    model: env.anthropicModel,
    timeoutMs: env.modelTimeoutMs,
  });
}
