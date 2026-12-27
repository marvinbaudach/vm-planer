import { describe, expect, it } from "vitest";
import type { CheckKind } from "../src/wall/check-prompt.ts";
import {
  ExpectedSchema,
  meetsExpectation,
  parseCheckCasesArgs,
} from "../src/wall/check-cases.ts";

const finding = (kind: CheckKind) => ({
  kind,
  severity: "major" as const,
  text: "t",
  fix: "f",
});

describe("parseCheckCasesArgs", () => {
  it("takes the case directories and one run by default", () => {
    expect(parseCheckCasesArgs(["a", "b"])).toEqual({
      runs: 1,
      caseDirs: ["a", "b"],
    });
  });

  it("drops the leading -- that pnpm forwards and reads --runs", () => {
    expect(parseCheckCasesArgs(["--", "--runs", "2", "a"])).toEqual({
      runs: 2,
      caseDirs: ["a"],
    });
  });

  it("refuses no case directory and a bad run count", () => {
    expect(() => parseCheckCasesArgs([])).toThrow(/Usage/);
    expect(() => parseCheckCasesArgs(["--runs", "0", "a"])).toThrow(/Usage/);
    expect(() => parseCheckCasesArgs(["--runs", "x", "a"])).toThrow(/Usage/);
  });
});

describe("meetsExpectation", () => {
  const expected = ExpectedSchema.parse({
    major: true,
    kinds: ["extra_piece", "extra_fixture"],
  });

  it("wants the verdict major and a finding of one of the kinds", () => {
    const findings = [finding("misplaced_piece"), finding("extra_fixture")];
    expect(meetsExpectation(expected, { verdict: "major", findings })).toBe(
      true,
    );
    expect(
      meetsExpectation(expected, {
        verdict: "major",
        findings: [finding("misplaced_piece")],
      }),
    ).toBe(false);
    expect(meetsExpectation(expected, { verdict: "minor", findings })).toBe(
      false,
    );
  });

  it("wants only the verdict major when no kinds are named", () => {
    const any = ExpectedSchema.parse({ major: true });
    expect(
      meetsExpectation(any, {
        verdict: "major",
        findings: [finding("artifact")],
      }),
    ).toBe(true);
  });

  it("wants any verdict but major for major: false", () => {
    const quiet = ExpectedSchema.parse({ major: false });
    expect(meetsExpectation(quiet, { verdict: "ok", findings: [] })).toBe(true);
    expect(meetsExpectation(quiet, { verdict: "minor", findings: [] })).toBe(
      true,
    );
    expect(meetsExpectation(quiet, { verdict: "major", findings: [] })).toBe(
      false,
    );
  });

  it("refuses an unknown kind and a stray key", () => {
    expect(() =>
      ExpectedSchema.parse({ major: true, kinds: ["nope"] }),
    ).toThrow();
    expect(() => ExpectedSchema.parse({ major: false, kinds: [] })).toThrow();
  });
});
