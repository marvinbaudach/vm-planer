import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  CATALOG_VERSION,
  EXAMPLES,
  RuleSetDraftSchema,
  RulesResponseSchema,
  validateRuleSet,
  catalog,
  type RulesResponse,
} from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { cacheKey } from "../src/cache.ts";
import { createFakeModel } from "../src/model/fake.ts";
import { PROMPT_VERSION } from "../src/prompt/version.ts";
import { useHarness } from "./support/app.ts";
import { FIXTURE_GUIDELINE, fixture } from "./support/fixtures.ts";
import { scriptedModel } from "./support/scripted-model.ts";

const make = useHarness();
const body = (guideline: string) => ({
  guideline,
  catalogVersion: CATALOG_VERSION,
});

async function parsed(response: Response): Promise<RulesResponse> {
  return RulesResponseSchema.parse(await response.json());
}

describe("POST /api/rules: cache", () => {
  it("writes on a miss and answers the next request without the model", async () => {
    const model = scriptedModel([{ toolInput: fixture("valid") }]);
    const h = make({ model });
    const first = await parsed(await h.post(body(FIXTURE_GUIDELINE)));
    const second = await parsed(await h.post(body(FIXTURE_GUIDELINE)));
    expect(first.cached).toBe(false);
    expect(second).toEqual({ ...first, cached: true });
    expect(model.requests).toHaveLength(1);
    expect(h.logs[1]).toMatchObject({ cached: true, attempts: 0 });
  });

  it("returns spans matching a differently spaced guideline on a hit", async () => {
    const model = scriptedModel([{ toolInput: fixture("valid") }]);
    const h = make({ model });
    await h.post(body(FIXTURE_GUIDELINE));
    const spaced = `  Keep it calm.\n\n   Hero pieces at eye level.  Use more red! `;
    const hit = await parsed(await h.post(body(spaced)));
    expect(hit.cached).toBe(true);
    expect(model.requests).toHaveLength(1);
    const rule = hit.ruleSet.rules[0];
    expect(rule?.source.start).toBe(
      spaced.indexOf("Hero pieces at eye level."),
    );
    expect(spaced.slice(rule?.source.start, rule?.source.end)).toBe(
      rule?.source.text,
    );
    expect(
      validateRuleSet(hit.ruleSet, { catalog, guideline: spaced }),
    ).toEqual([]);
  });

  it("treats a hit whose quotes no longer resolve as a miss", async () => {
    const model = scriptedModel([{ toolInput: fixture("valid") }]);
    const h = make({ model });
    await h.cache.put(
      {
        guideline: FIXTURE_GUIDELINE,
        catalogVersion: CATALOG_VERSION,
        promptVersion: PROMPT_VERSION,
        model: "scripted-1",
      },
      // Quotes a sentence the guideline does not contain.
      RuleSetDraftSchema.parse(fixture("quote-not-in-guideline")),
      new Date(),
    );
    const response = await parsed(await h.post(body(FIXTURE_GUIDELINE)));
    expect(response.cached).toBe(false);
    expect(model.requests).toHaveLength(1);
  });

  it("treats a corrupt entry as a miss and rewrites it", async () => {
    const model = scriptedModel([{ toolInput: fixture("valid") }]);
    const h = make({ model });
    const key = cacheKey({
      guideline: FIXTURE_GUIDELINE,
      catalogVersion: CATALOG_VERSION,
      promptVersion: PROMPT_VERSION,
      model: "scripted-1",
    });
    await writeFile(join(h.cacheDir, `${key}.json`), "{broken");
    expect((await parsed(await h.post(body(FIXTURE_GUIDELINE)))).cached).toBe(
      false,
    );
    expect((await parsed(await h.post(body(FIXTURE_GUIDELINE)))).cached).toBe(
      true,
    );
    expect(model.requests).toHaveLength(1);
  });

  it("does not share entries between model ids", async () => {
    const first = make({
      model: scriptedModel([{ toolInput: fixture("valid") }], "model-a"),
    });
    await first.post(body(FIXTURE_GUIDELINE));
    const other = scriptedModel([{ toolInput: fixture("valid") }], "model-b");
    const second = make({ model: other, cacheDir: first.cacheDir });
    const response = await parsed(await second.post(body(FIXTURE_GUIDELINE)));
    expect(response).toMatchObject({ cached: false, model: "model-b" });
    expect(other.requests).toHaveLength(1);
  });

  it("answers a hit with the model id the entry was written for", async () => {
    const model = scriptedModel([{ toolInput: fixture("valid") }], "model-a");
    const h = make({ model });
    await h.post(body(FIXTURE_GUIDELINE));
    expect(await parsed(await h.post(body(FIXTURE_GUIDELINE)))).toMatchObject({
      cached: true,
      model: "model-a",
    });
  });

  it("still answers when the cache cannot be written", async () => {
    const h = make({ model: scriptedModel([{ toolInput: fixture("valid") }]) });
    // A file where the cache directory should be makes every write fail.
    const blocked = join(h.cacheDir, "blocked");
    await writeFile(blocked, "x");
    const broken = make({
      model: scriptedModel([{ toolInput: fixture("valid") }]),
      cacheDir: blocked,
    });
    expect((await broken.post(body(FIXTURE_GUIDELINE))).status).toBe(200);
  });
});

describe("POST /api/rules: fake provider", () => {
  it.each(EXAMPLES.map((example) => [example.id, example] as const))(
    "returns the bundled rules of the %s example",
    async (_id, example) => {
      const h = make({ model: createFakeModel() });
      const response = await parsed(await h.post(body(example.guideline)));
      expect(response.model).toBe("fake");
      expect(response.ruleSet).toEqual(example.ruleSet);
    },
  );

  it("returns rules for an example edited by one space", async () => {
    const example = EXAMPLES[0];
    if (example === undefined) throw new Error("no example");
    const edited = example.guideline.replace("Hero pieces", "Hero  pieces");
    const h = make({ model: createFakeModel() });
    const response = await parsed(await h.post(body(edited)));
    expect(response.ruleSet.rules).toHaveLength(example.ruleSet.rules.length);
    expect(
      validateRuleSet(response.ruleSet, { catalog, guideline: edited }),
    ).toEqual([]);
  });

  it("lists the sentences of any other text as unsupported", async () => {
    const h = make({ model: createFakeModel() });
    const response = await parsed(
      await h.post(body("Make it pop. Add glitter!")),
    );
    expect(response.ruleSet).toEqual({
      rules: [],
      unsupported: [
        { text: "Make it pop.", reason: "Fake model: not translated." },
        { text: "Add glitter!", reason: "Fake model: not translated." },
      ],
    });
  });
});
