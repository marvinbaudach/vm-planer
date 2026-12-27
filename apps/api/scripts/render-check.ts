// Runs the render check over stored cases. Usage: pnpm --dir apps/api check-render -- [--runs <n>] <case-dir>...
// A case directory holds picture.png, sketch.png, spec.json and optionally expected.json. Calls the real model unless MODEL_PROVIDER=fake: it costs money.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { loadEnv } from "../src/env.ts";
import { createModel } from "../src/model/create.ts";
import type { ModelClient, ModelUsage } from "../src/model/types.ts";
import { checkRender } from "../src/wall/check.ts";
import {
  ExpectedSchema,
  meetsExpectation,
  parseCheckCasesArgs,
  type Expected,
} from "../src/wall/check-cases.ts";
import { WallError } from "../src/wall/errors.ts";
import { RenderSpecSchema } from "../src/wall/render-upload.ts";

const EXIT_FAILED = 1;
const EXIT_USAGE = 2;
/** Only the model is used here; the access token is never read. */
const UNUSED_ACCESS_TOKEN = "check-render-unused-access-token";

type Case = {
  readonly name: string;
  readonly picture: Uint8Array;
  readonly sketch: Uint8Array;
  readonly spec: z.infer<typeof RenderSpecSchema>;
  readonly expected: Expected | undefined;
};

class CaseError extends Error {}

async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as unknown;
  } catch (error) {
    throw new CaseError(
      `Cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function readBytes(file: string): Promise<Uint8Array> {
  try {
    return new Uint8Array(await readFile(file));
  } catch (error) {
    throw new CaseError(
      `Cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function parsed<T>(schema: z.ZodType<T>, value: unknown, file: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new CaseError(
      `${file} is invalid:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}

async function loadCase(dir: string): Promise<Case> {
  const spec = path.join(dir, "spec.json");
  const expected = path.join(dir, "expected.json");
  const hasExpected = await readFile(expected).then(
    () => true,
    () => false,
  );
  return {
    name: path.basename(path.resolve(dir)),
    picture: await readBytes(path.join(dir, "picture.png")),
    sketch: await readBytes(path.join(dir, "sketch.png")),
    spec: parsed(RenderSpecSchema, await readJson(spec), spec),
    expected: hasExpected
      ? parsed(ExpectedSchema, await readJson(expected), expected)
      : undefined,
  };
}

/** The model with a running total of the tokens it used. */
function counting(model: ModelClient): {
  client: ModelClient;
  take: () => ModelUsage;
} {
  let total: ModelUsage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
  };
  return {
    client: {
      model: model.model,
      async callTool(request) {
        const response = await model.callTool(request);
        total = {
          inputTokens: total.inputTokens + response.usage.inputTokens,
          outputTokens: total.outputTokens + response.usage.outputTokens,
          cacheReadTokens:
            total.cacheReadTokens + response.usage.cacheReadTokens,
          cacheCreationTokens:
            total.cacheCreationTokens + response.usage.cacheCreationTokens,
        };
        return response;
      },
    },
    take: () => {
      const taken = total;
      total = {
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
      };
      return taken;
    },
  };
}

/** One run of one case; returns whether it counts as passed (`undefined`: nothing was expected). */
async function runOnce(
  model: ReturnType<typeof counting>,
  testCase: Case,
  run: number,
  runs: number,
): Promise<boolean | undefined> {
  const started = Date.now();
  console.log(`\n== ${testCase.name} (run ${String(run)} of ${String(runs)})`);
  try {
    const check = await checkRender({
      picture: testCase.picture,
      sketch: testCase.sketch,
      spec: testCase.spec,
      model: model.client,
    });
    const usage = model.take();
    console.log(
      `verdict ${check.verdict}, ${String(check.findings.length)} finding(s), ${String(check.stats.attempts)} attempt(s), ${String(check.stats.dropped)} dropped`,
    );
    for (const finding of check.findings) {
      console.log(`- ${finding.kind} [${finding.severity}]`);
      console.log(`    text: ${finding.text}`);
      console.log(`    fix:  ${finding.fix}`);
    }
    console.log(
      `tokens in ${String(usage.inputTokens)} out ${String(usage.outputTokens)} cache read ${String(usage.cacheReadTokens)} created ${String(usage.cacheCreationTokens)}; ${String(Date.now() - started)} ms`,
    );
    if (testCase.expected === undefined) return undefined;
    const passed = meetsExpectation(testCase.expected, check);
    console.log(passed ? "PASS" : "FAIL");
    return passed;
  } catch (error) {
    model.take();
    const what =
      error instanceof WallError
        ? `${error.code}: ${error.message}`
        : error instanceof Error
          ? error.message
          : String(error);
    console.log(`ERROR ${what}; ${String(Date.now() - started)} ms`);
    console.log("FAIL");
    return false;
  }
}

async function main(): Promise<number> {
  const args = parseCheckCasesArgs(process.argv.slice(2));
  const env = loadEnv({ ACCESS_TOKEN: UNUSED_ACCESS_TOKEN, ...process.env });
  const model = counting(createModel(env));
  const cases = await Promise.all(args.caseDirs.map(loadCase));
  console.log(`model ${model.client.model}`);
  let judged = 0;
  let passed = 0;
  for (const testCase of cases) {
    for (let run = 1; run <= args.runs; run += 1) {
      const result = await runOnce(model, testCase, run, args.runs);
      if (result === undefined) continue;
      judged += 1;
      if (result) passed += 1;
    }
  }
  console.log(`\npassed ${String(passed)} of ${String(judged)}`);
  return passed === judged ? 0 : EXIT_FAILED;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = EXIT_USAGE;
  },
);
