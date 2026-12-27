import {
  CATALOG_VERSION,
  RulesErrorSchema,
  RulesResponseSchema,
  type RulesError,
} from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { PROMPT_VERSION } from "../src/prompt/version.ts";
import { useHarness } from "./support/app.ts";
import { FIXTURE_GUIDELINE, fixture } from "./support/fixtures.ts";
import { SCRIPTED_USAGE, scriptedModel } from "./support/scripted-model.ts";

const make = useHarness();
const request = (guideline: string = FIXTURE_GUIDELINE) => ({
  guideline,
  catalogVersion: CATALOG_VERSION,
});

async function errorOf(response: Response): Promise<RulesError["error"]> {
  const body: unknown = await response.json();
  return RulesErrorSchema.parse(body).error;
}

describe("POST /api/rules: translation", () => {
  it("answers 200 with the resolved rule set", async () => {
    const model = scriptedModel([{ toolInput: fixture("valid") }]);
    const h = make({ model });
    const response = await h.post(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = RulesResponseSchema.parse(await response.json());
    expect(body).toMatchObject({
      cached: false,
      model: "scripted-1",
      promptVersion: PROMPT_VERSION,
    });
    const start = FIXTURE_GUIDELINE.indexOf("Hero pieces at eye level.");
    expect(body.ruleSet.rules).toEqual([
      {
        id: "r1",
        source: {
          text: "Hero pieces at eye level.",
          start,
          end: start + "Hero pieces at eye level.".length,
        },
        type: "heroAtEyeLevel",
        selector: { tags: ["hero"] },
      },
    ]);
    expect(body.ruleSet.unsupported).toHaveLength(2);
    expect(model.requests).toHaveLength(1);
  });

  it("sends the guideline in tags and names the tool", async () => {
    const model = scriptedModel([{ toolInput: fixture("valid") }]);
    await make({ model }).post(request());
    const sent = model.requests[0];
    expect(sent?.tool.name).toBe("submit_rules");
    expect(sent?.messages).toEqual([
      { role: "user", text: `<guideline>\n${FIXTURE_GUIDELINE}\n</guideline>` },
    ]);
  });

  it("returns unsupported sentences without rules", async () => {
    const h = make({
      model: scriptedModel([{ toolInput: fixture("unsupported") }]),
    });
    const body = RulesResponseSchema.parse(
      await (await h.post(request())).json(),
    );
    expect(body.ruleSet.rules).toEqual([]);
    expect(body.ruleSet.unsupported.map((u) => u.text)).toEqual([
      "Keep it calm.",
      "Hero pieces at eye level.",
      "Use more red!",
    ]);
  });

  it.each([
    ["quote-not-in-guideline", "does not occur in the guideline"],
    ["unknown-product-id", 'Unknown product id "no-such-product"'],
    ["schema-invalid", "rules.0.max"],
  ] as const)(
    "retries once with the issues of a %s answer",
    async (name, expected) => {
      const model = scriptedModel([
        { toolInput: fixture(name) },
        { toolInput: fixture("valid") },
      ]);
      const h = make({ model });
      const response = await h.post(request());
      expect(response.status).toBe(200);
      expect(model.requests).toHaveLength(2);
      const retry = model.requests[1]?.messages;
      expect(retry).toHaveLength(3);
      expect(retry?.[1]).toEqual({
        role: "assistant",
        toolUse: { id: "tu_1", input: fixture(name) },
      });
      const result = retry?.[2];
      expect(result).toMatchObject({
        role: "toolResult",
        toolUseId: "tu_1",
        isError: true,
      });
      expect(result && "text" in result ? result.text : "").toContain(expected);
      expect(h.logs[0]).toMatchObject({ attempts: 2, status: 200 });
    },
  );

  it("lists issues as `path: message` lines", async () => {
    const model = scriptedModel([
      { toolInput: fixture("quote-not-in-guideline") },
      { toolInput: fixture("valid") },
    ]);
    await make({ model }).post(request());
    const result = model.requests[1]?.messages[2];
    expect(result && "text" in result ? result.text : "").toMatch(
      /^- rules\.0\.source\.text: /m,
    );
  });

  it("answers 502 model_invalid_output when the retry is invalid too", async () => {
    const model = scriptedModel([
      { toolInput: fixture("quote-not-in-guideline") },
    ]);
    const h = make({ model });
    const response = await h.post(request());
    expect(response.status).toBe(502);
    expect((await errorOf(response)).code).toBe("model_invalid_output");
    expect(model.requests).toHaveLength(2);
    expect(h.logs[0]).toMatchObject({
      status: 502,
      code: "model_invalid_output",
      attempts: 2,
      usage: {
        inputTokens: SCRIPTED_USAGE.inputTokens * 2,
        outputTokens: SCRIPTED_USAGE.outputTokens * 2,
      },
    });
  });

  it("counts a response without a tool call as invalid and retries as plain text", async () => {
    const model = scriptedModel([
      "no-tool-call",
      { toolInput: fixture("valid") },
    ]);
    const response = await make({ model }).post(request());
    expect(response.status).toBe(200);
    expect(model.requests).toHaveLength(2);
    expect(model.requests[1]?.messages.map((m) => m.role)).toEqual([
      "user",
      "assistant",
      "user",
    ]);
    expect(model.requests[1]?.messages[2]).toEqual({
      role: "user",
      text: expect.stringContaining("did not call submit_rules") as string,
    });
  });

  it("answers 502 when the model never calls the tool", async () => {
    const response = await make({
      model: scriptedModel(["no-tool-call"]),
    }).post(request());
    expect(response.status).toBe(502);
    expect((await errorOf(response)).code).toBe("model_invalid_output");
  });

  it("answers 504 model_timeout and 502 model_unavailable", async () => {
    const timeout = await make({ model: scriptedModel(["timeout"]) }).post(
      request(),
    );
    expect(timeout.status).toBe(504);
    expect((await errorOf(timeout)).code).toBe("model_timeout");
    const down = await make({ model: scriptedModel(["unavailable"]) }).post(
      request(),
    );
    expect(down.status).toBe(502);
    expect((await errorOf(down)).code).toBe("model_unavailable");
  });

  it("answers 500 internal, with a RulesError body, on an unexpected failure", async () => {
    const model = scriptedModel([]);
    const broken = {
      ...model,
      callTool: (): never => {
        throw new Error("boom");
      },
    };
    const response = await make({ model: broken }).post(request());
    expect(response.status).toBe(500);
    expect((await errorOf(response)).code).toBe("internal");
  });
});

describe("POST /api/rules: errors and check order", () => {
  const model = (): ReturnType<typeof scriptedModel> =>
    scriptedModel([{ toolInput: fixture("valid") }]);

  it.each([
    ["not json", "{nope"],
    ["blank guideline", request("   ")],
    ["over-long guideline", request("x".repeat(2001))],
    ["missing version", { guideline: "Hi." }],
    ["wrong type", { guideline: 5, catalogVersion: CATALOG_VERSION }],
  ] as const)("answers 400 for %s", async (_name, body) => {
    const m = model();
    const response = await make({ model: m }).post(body);
    expect(response.status).toBe(400);
    expect((await errorOf(response)).code).toBe("invalid_input");
    expect(m.requests).toHaveLength(0);
  });

  it("answers 400 for a body over 16 KiB", async () => {
    const response = await make({ model: model() }).post(
      JSON.stringify({ ...request(), padding: "x".repeat(17 * 1024) }),
    );
    expect(response.status).toBe(400);
    expect((await errorOf(response)).code).toBe("invalid_input");
  });

  it("answers 401 without a valid cookie", async () => {
    const h = make({ model: model() });
    for (const cookie of [null, "vm_access=wrong"]) {
      const response = await h.post(request(), { cookie });
      expect(response.status).toBe(401);
      expect((await errorOf(response)).code).toBe("unauthorized");
    }
  });

  it("checks auth before the body", async () => {
    const h = make({ model: model() });
    const invalidBody = await h.post("{nope", { cookie: "vm_access=wrong" });
    expect(invalidBody.status).toBe(401);
    const oversize = await h.post("x".repeat(20 * 1024), { cookie: null });
    expect(oversize.status).toBe(401);
  });

  it("checks the body before the catalog version", async () => {
    const response = await make({ model: model() }).post({
      guideline: "   ",
      catalogVersion: "old",
    });
    expect(response.status).toBe(400);
  });

  it("answers 409 for an unknown catalog version before cache, limit and model", async () => {
    const m = model();
    const response = await make({
      model: m,
      env: { RATE_LIMIT_PER_IP_HOURLY: "1", TRUST_PROXY: "1" },
    }).post({ guideline: FIXTURE_GUIDELINE, catalogVersion: "old" });
    expect(response.status).toBe(409);
    expect((await errorOf(response)).code).toBe("unknown_catalog_version");
    expect(m.requests).toHaveLength(0);
  });

  it("sets no-store on error responses", async () => {
    const response = await make({ model: model() }).post("{nope");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("POST /api/rules: logging", () => {
  it("logs one entry per request without the guideline, token or address", async () => {
    const h = make({ model: scriptedModel([{ toolInput: fixture("valid") }]) });
    await h.post(request());
    await h.post(request(), { cookie: null });
    expect(h.logs).toHaveLength(2);
    expect(h.logs[0]).toMatchObject({
      status: 200,
      code: undefined,
      cached: false,
      attempts: 1,
      usage: SCRIPTED_USAGE,
    });
    expect(h.logs[1]).toMatchObject({
      status: 401,
      code: "unauthorized",
      attempts: 0,
    });
    const text = JSON.stringify(h.logs);
    expect(text).not.toContain("Hero");
    expect(text).not.toContain("vm_access");
    expect(Object.keys(h.logs[0] ?? {}).sort()).toEqual([
      "attempts",
      "cached",
      "code",
      "latencyMs",
      "status",
      "usage",
    ]);
  });

  it("logs the upstream status and error class of a failed model call", async () => {
    const h = make({ model: scriptedModel(["unavailable"]) });
    await h.post(request());
    expect(h.logs[0]).toMatchObject({
      status: 502,
      code: "model_unavailable",
      upstreamStatus: 400,
      upstreamError: "BadRequestError",
    });
  });

  it("logs nothing for other paths", async () => {
    const h = make({ model: scriptedModel([{ toolInput: fixture("valid") }]) });
    await h.app.request("/api/nope");
    await h.app.request("/api/health");
    await h.app.request("/api/rules");
    expect(h.logs).toEqual([]);
    await h.post(request());
    expect(h.logs).toHaveLength(1);
  });
});
