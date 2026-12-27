import { parseArgs } from "node:util";
import { z } from "zod";

type OptionSpec = Record<
  string,
  { type: "string" | "boolean"; multiple?: boolean }
>;

const NEGATIVE_NUMBER = /^-\.?\d/;

/**
 * `parseArgs` reads a value that starts with "-" as the next flag, so `--rotate -90,0,0` would
 * fail. For string options, a following token that starts with "-" and a digit is joined to its
 * flag as `--rotate=-90,0,0`. Tokens after a bare `--` are left alone.
 */
function joinNegativeValues(
  args: readonly string[],
  options: OptionSpec,
): string[] {
  const out: string[] = [];
  const terminator = args.indexOf("--");
  const end = terminator === -1 ? args.length : terminator;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    const next = args[i + 1];
    const flag = arg.startsWith("--") ? arg.slice(2) : null;
    if (
      i < end &&
      flag !== null &&
      options[flag]?.type === "string" &&
      next !== undefined &&
      i + 1 < end &&
      NEGATIVE_NUMBER.test(next)
    ) {
      out.push(`${arg}=${next}`);
      i += 1;
    } else {
      out.push(arg);
    }
  }
  return out;
}

/** Parses CLI arguments; a leading `--` (forwarded by some package managers) is dropped. */
export function parseCli(argv: readonly string[], options: OptionSpec) {
  const args = argv[0] === "--" ? argv.slice(1) : argv;
  return parseArgs({
    args: joinNegativeValues(args, options),
    options,
    allowPositionals: true,
    strict: true,
  });
}

/** Wraps a CLI entry point: prints the message of any failure and exits 1. */
export async function runCli(main: () => Promise<void>): Promise<void> {
  try {
    await main();
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error(
        error.issues
          .map((i) => `${i.path.join(".") || "arguments"}: ${i.message}`)
          .join("\n"),
      );
    } else {
      console.error(error instanceof Error ? error.message : String(error));
    }
    process.exitCode = 1;
  }
}

const VEC3 = z.tuple([z.number(), z.number(), z.number()]);

/** "x,y,z" -> [x, y, z] */
export const Vec3FromString = z
  .string()
  // An empty segment would become 0 with Number(""), so make it NaN, which z.number() rejects.
  .transform((s) =>
    s.split(",").map((part) => (part.trim() === "" ? NaN : Number(part))),
  )
  .pipe(VEC3);
