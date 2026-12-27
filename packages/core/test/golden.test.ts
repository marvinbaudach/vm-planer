import { describe, expect, it } from "vitest";
import { catalog } from "../src/data/catalog.ts";
import { FORMATS } from "../src/data/formats/index.ts";
import { EXAMPLES } from "../src/examples/index.ts";
import { solve } from "../src/solver/solve.ts";

/**
 * Golden snapshots for every format x example guideline. Regenerate only
 * deliberately, with `vitest run -u`, and say so in the commit message.
 */
describe.each(Object.values(FORMATS))("golden: $id", (format) => {
  it.each(EXAMPLES)("$id", async (example) => {
    const result = solve(example.ruleSet, format, catalog);
    await expect(`${JSON.stringify(result, null, 2)}\n`).toMatchFileSnapshot(
      `golden/${format.id}__${example.id}.json`,
    );
  });
});
