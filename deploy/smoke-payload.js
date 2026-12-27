// Prints a valid `POST /api/rules` body for the smoke run: the first example
// guideline and the current catalog version. Run with `node smoke-payload.js`.
// Plain JavaScript on purpose: the root ESLint config type-checks only files a
// tsconfig covers, and Node strips the types of the core source it imports.
import { stdout } from "node:process";
import { CATALOG_VERSION, EXAMPLES } from "../packages/core/src/index.ts";

const example = EXAMPLES[0];
if (example === undefined) {
  throw new Error("@vm-planner/core exports no example guideline.");
}

stdout.write(
  JSON.stringify({
    guideline: example.guideline,
    catalogVersion: CATALOG_VERSION,
  }),
);
