import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The guideline all synthetic fixtures were written for. */
export const FIXTURE_GUIDELINE =
  "Keep it calm. Hero pieces at eye level. Use more red!";

export type FixtureName =
  | "valid"
  | "unsupported"
  | "quote-not-in-guideline"
  | "unknown-product-id"
  | "schema-invalid";

/** A synthetic tool-use input, as the model would send it. */
export function fixture(name: FixtureName): unknown {
  const url = new URL(`../fixtures/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(fileURLToPath(url), "utf8"));
}
