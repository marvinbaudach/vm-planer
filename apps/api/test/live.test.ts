import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { catalog, EXAMPLES, validateRuleSet } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { createFileCache } from "../src/cache.ts";
import { loadEnv } from "../src/env.ts";
import { createAnthropicModel } from "../src/model/anthropic.ts";
import { translate } from "../src/translate.ts";

/**
 * One real model call. Needs ANTHROPIC_API_KEY and costs money, so it runs
 * only with LIVE_MODEL_TEST=1.
 */
describe.skipIf(!process.env["LIVE_MODEL_TEST"])("live model", () => {
  it("translates an example guideline into a valid rule set", async () => {
    const env = loadEnv({
      ...process.env,
      ACCESS_TOKEN: "live-test-token-0123456789abcdef",
    });
    if (env.anthropicApiKey === undefined)
      throw new Error("ANTHROPIC_API_KEY is not set.");
    const example = EXAMPLES[0];
    if (example === undefined) throw new Error("no example");
    const cache = createFileCache(await mkdtemp(join(tmpdir(), "vm-live-")));
    const outcome = await translate(example.guideline, {
      model: createAnthropicModel({
        apiKey: env.anthropicApiKey,
        model: env.anthropicModel,
        timeoutMs: env.modelTimeoutMs,
      }),
      cache,
      clock: () => Date.now(),
      admit: () => ({ allowed: true }),
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(
      validateRuleSet(outcome.response.ruleSet, {
        catalog,
        guideline: example.guideline,
      }),
    ).toEqual([]);
    expect(outcome.response.ruleSet.rules.length).toBeGreaterThan(0);
  }, 40_000);
});
