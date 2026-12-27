import type { Warning } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { notShownWarnings } from "../../src/domain/not-shown.ts";

describe("notShownWarnings", () => {
  it("keeps capacity warnings without a rule, in solver order", () => {
    const warnings: Warning[] = [
      { kind: "capacity", message: "c1" },
      { kind: "zoneFallback", ruleId: "r1", message: "z1" },
      { kind: "unsatisfiable", ruleId: "r2", message: "u1" },
      { kind: "capacity", message: "c2" },
    ];
    expect(notShownWarnings(warnings).map((w) => w.message)).toEqual([
      "c1",
      "c2",
    ]);
  });

  it("leaves out a capacity warning that names a rule", () => {
    expect(
      notShownWarnings([{ kind: "capacity", ruleId: "r1", message: "c" }]),
    ).toEqual([]);
    expect(notShownWarnings([])).toEqual([]);
  });
});
