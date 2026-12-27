import { describe, expect, it } from "vitest";
import {
  MAX_GUIDELINE_CHARS,
  RulesRequestSchema,
  RulesResponseSchema,
} from "../src/schemas/contracts.ts";
import { EXAMPLES } from "../src/examples/index.ts";

describe("RulesRequestSchema", () => {
  const request = (guideline: string) =>
    RulesRequestSchema.safeParse({ guideline, catalogVersion: "2026-11-20.1" })
      .success;

  it("accepts 1 to 2000 characters", () => {
    expect(MAX_GUIDELINE_CHARS).toBe(2000);
    expect(request("a")).toBe(true);
    expect(request("a".repeat(2000))).toBe(true);
  });

  it("rejects an empty or too long guideline", () => {
    expect(request("")).toBe(false);
    expect(request(" \n\t ")).toBe(false);
    expect(request("a".repeat(2001))).toBe(false);
  });

  it("requires the catalog version", () => {
    expect(
      RulesRequestSchema.safeParse({ guideline: "x", catalogVersion: "" })
        .success,
    ).toBe(false);
    expect(RulesRequestSchema.safeParse({ guideline: "x" }).success).toBe(
      false,
    );
  });
});

describe("RulesResponseSchema", () => {
  const [example] = EXAMPLES;
  const body = {
    ruleSet: example?.ruleSet,
    cached: false,
    model: "claude-sonnet-5-5",
    promptVersion: "v1",
  };

  it("accepts a rule set with its metadata", () => {
    expect(RulesResponseSchema.parse(body)).toEqual(body);
  });

  it("rejects an invalid rule set or missing metadata", () => {
    expect(
      RulesResponseSchema.safeParse({
        ...body,
        ruleSet: { rules: [{}], unsupported: [] },
      }).success,
    ).toBe(false);
    expect(
      RulesResponseSchema.safeParse({ ...body, cached: "no" }).success,
    ).toBe(false);
    expect(
      RulesResponseSchema.safeParse({ ruleSet: body.ruleSet }).success,
    ).toBe(false);
  });
});
