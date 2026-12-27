import { parseArgs } from "node:util";
import { z } from "zod";
import { CHECK_KINDS } from "./check-prompt.ts";
import type { RenderCheck } from "./check.ts";

export const CHECK_CASES_USAGE =
  "Usage: check-render [--runs <n>] <case-dir>...";

const MAX_RUNS = 10;

const ArgsSchema = z.object({
  runs: z.coerce.number().int().min(1).max(MAX_RUNS),
  caseDirs: z.array(z.string().min(1)).min(1),
});

export type CheckCasesArgs = z.infer<typeof ArgsSchema>;

/** Parses the CLI arguments; throws an Error with a user-readable message. */
export function parseCheckCasesArgs(argv: readonly string[]): CheckCasesArgs {
  // pnpm forwards the `--` of `pnpm check-render -- <dir>`; it would turn every later option into a positional.
  const args = argv[0] === "--" ? argv.slice(1) : argv;
  const { values, positionals } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: { runs: { type: "string", default: "1" } },
  });
  const parsed = ArgsSchema.safeParse({
    runs: values.runs,
    caseDirs: positionals,
  });
  if (!parsed.success) {
    throw new Error(
      `${parsed.error.issues[0]?.message ?? "Invalid arguments."}\n${CHECK_CASES_USAGE}`,
    );
  }
  return parsed.data;
}

/**
 * What a case expects of the check: `major: true` wants the verdict `major` and, when `kinds` is
 * given, at least one finding of one of them; `major: false` wants any other verdict.
 */
export const ExpectedSchema = z.union([
  z.strictObject({
    major: z.literal(true),
    kinds: z.array(z.enum(CHECK_KINDS)).min(1).optional(),
  }),
  z.strictObject({ major: z.literal(false) }),
]);

export type Expected = z.infer<typeof ExpectedSchema>;

export function meetsExpectation(
  expected: Expected,
  check: Pick<RenderCheck, "verdict" | "findings">,
): boolean {
  if (!expected.major) return check.verdict !== "major";
  if (check.verdict !== "major") return false;
  const { kinds } = expected;
  return (
    kinds === undefined ||
    check.findings.some((finding) => kinds.includes(finding.kind))
  );
}
