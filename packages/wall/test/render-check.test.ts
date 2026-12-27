import { describe, expect, it } from "vitest";
import {
  MAX_CORRECTIONS,
  MAX_FINDINGS,
  RenderCheckSchema,
  RenderFindingSchema,
  correctionsOf,
  type RenderCheck,
  type RenderFinding,
} from "../src/index.ts";

const finding = (
  fix: string,
  severity: RenderFinding["severity"] = "major",
): RenderFinding => ({
  kind: "extra_piece",
  severity,
  text: "Ein Teil ist zu viel.",
  fix,
});

const check = (findings: readonly RenderFinding[]): RenderCheck => ({
  verdict: findings.length === 0 ? "ok" : "major",
  findings: [...findings],
});

describe("RenderFindingSchema", () => {
  it("accepts every kind and both severities", () => {
    const kinds = [
      "missing_piece",
      "extra_piece",
      "wrong_piece",
      "misplaced_piece",
      "missing_fixture",
      "extra_fixture",
      "changed_fixture",
      "artifact",
    ];
    for (const kind of kinds) {
      expect(
        RenderFindingSchema.safeParse({ ...finding("Remove it."), kind })
          .success,
      ).toBe(true);
    }
    expect(
      RenderFindingSchema.safeParse({ ...finding("x"), severity: "minor" })
        .success,
    ).toBe(true);
    expect(
      RenderFindingSchema.safeParse({ ...finding("x"), kind: "other" }).success,
    ).toBe(false);
    expect(
      RenderFindingSchema.safeParse({ ...finding("x"), severity: "fatal" })
        .success,
    ).toBe(false);
  });

  it("holds the text to 1..140 and the fix to 1..160 characters", () => {
    const parse = (text: string, fix: string): boolean =>
      RenderFindingSchema.safeParse({ ...finding(fix), text }).success;
    expect(parse("a".repeat(140), "b".repeat(160))).toBe(true);
    expect(parse("a".repeat(141), "b")).toBe(false);
    expect(parse("a", "b".repeat(161))).toBe(false);
    expect(parse("", "b")).toBe(false);
    expect(parse("a", "")).toBe(false);
  });
});

describe("RenderCheckSchema", () => {
  it("reads a check with no findings and one with findings", () => {
    expect(RenderCheckSchema.safeParse(check([])).success).toBe(true);
    expect(RenderCheckSchema.safeParse(check([finding("x")])).success).toBe(
      true,
    );
  });

  it("allows at most eight findings and the three verdicts", () => {
    const many = (count: number): unknown =>
      check(Array.from({ length: count }, () => finding("x")));
    expect(RenderCheckSchema.safeParse(many(MAX_FINDINGS)).success).toBe(true);
    expect(RenderCheckSchema.safeParse(many(MAX_FINDINGS + 1)).success).toBe(
      false,
    );
    expect(
      RenderCheckSchema.safeParse({ verdict: "bad", findings: [] }).success,
    ).toBe(false);
    expect(RenderCheckSchema.safeParse({ findings: [] }).success).toBe(false);
  });
});

describe("correctionsOf", () => {
  it("lists the fixes, the major ones first and the order otherwise kept", () => {
    const result = correctionsOf(
      check([
        finding("minor one", "minor"),
        finding("major one"),
        finding("minor two", "minor"),
        finding("major two"),
      ]),
    );
    expect(result).toEqual([
      "major one",
      "major two",
      "minor one",
      "minor two",
    ]);
  });

  it("takes the first four", () => {
    const fixes = ["a", "b", "c", "d", "e", "f"];
    const result = correctionsOf(check(fixes.map((fix) => finding(fix))));
    expect(MAX_CORRECTIONS).toBe(4);
    expect(result).toEqual(["a", "b", "c", "d"]);
  });

  it("is empty without a check or without findings", () => {
    expect(correctionsOf(undefined)).toEqual([]);
    expect(correctionsOf(check([]))).toEqual([]);
  });

  it("does not change its input", () => {
    const input = Object.freeze(check([finding("m", "minor"), finding("M")]));
    expect(correctionsOf(input)).toEqual(["M", "m"]);
    expect(input.findings.map(({ fix }) => fix)).toEqual(["m", "M"]);
  });
});
