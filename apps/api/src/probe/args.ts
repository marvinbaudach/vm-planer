import { parseArgs } from "node:util";
import { MODEL_IDS, isModelId } from "../higgsfield/models.ts";
import type { ModelId } from "../higgsfield/models.ts";

export type ProbeArgs = {
  readonly caseDir: string;
  /** Undefined: use the default candidates of each stage. */
  readonly models: readonly ModelId[] | undefined;
  readonly skipClear: boolean;
};

export const USAGE = `Usage: probe <case-dir> [--models ${MODEL_IDS.join(",")}] [--skip-clear]`;

/** Parses the CLI arguments; throws an Error with a user-readable message. */
export function parseProbeArgs(argv: readonly string[]): ProbeArgs {
  // pnpm forwards the `--` of `pnpm probe -- <dir>`; it would turn every later option into a positional.
  const args = argv[0] === "--" ? argv.slice(1) : argv;
  const { values, positionals } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: {
      models: { type: "string" },
      "skip-clear": { type: "boolean", default: false },
    },
  });
  const [caseDir, ...extra] = positionals;
  if (caseDir === undefined || extra.length > 0) {
    throw new Error(`Expected exactly one case directory.\n${USAGE}`);
  }
  if (values.models === undefined) {
    return { caseDir, models: undefined, skipClear: values["skip-clear"] };
  }
  const requested = values.models
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
  const unknown = requested.filter((id) => !isModelId(id));
  if (requested.length === 0 || unknown.length > 0) {
    throw new Error(
      `Unknown model(s): ${unknown.join(", ") || "(none given)"}.\n${USAGE}`,
    );
  }
  return {
    caseDir,
    models: requested.filter(isModelId),
    skipClear: values["skip-clear"],
  };
}
