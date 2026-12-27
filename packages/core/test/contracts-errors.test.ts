import { describe, expect, it } from "vitest";
import {
  ACCESS_COOKIE_NAME,
  RULES_ERROR_CODES,
  RULES_ERROR_STATUS,
  RulesErrorSchema,
} from "../src/schemas/contracts.ts";

describe("RULES_ERROR_STATUS", () => {
  it("maps each code to its HTTP status", () => {
    expect(RULES_ERROR_STATUS).toEqual({
      invalid_input: 400,
      unauthorized: 401,
      not_found: 404,
      unknown_catalog_version: 409,
      rate_limited: 429,
      model_invalid_output: 502,
      model_unavailable: 502,
      model_timeout: 504,
      internal: 500,
    });
  });

  it("has an entry for every code", () => {
    expect(Object.keys(RULES_ERROR_STATUS).toSorted()).toEqual(
      [...RULES_ERROR_CODES].toSorted(),
    );
  });
});

describe("RulesErrorSchema", () => {
  const body = (code: string) => ({ error: { code, message: "Nope." } });

  it("accepts every code", () => {
    for (const code of RULES_ERROR_CODES) {
      expect(RulesErrorSchema.safeParse(body(code)).success).toBe(true);
    }
  });

  it("accepts a retry hint on a rate limit", () => {
    const parsed = RulesErrorSchema.safeParse({
      error: {
        code: "rate_limited",
        message: "Slow down.",
        retryAfterSeconds: 30,
      },
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects unknown codes", () => {
    expect(RulesErrorSchema.safeParse(body("teapot")).success).toBe(false);
  });

  it("rejects an empty message and a non-positive retry hint", () => {
    expect(
      RulesErrorSchema.safeParse({ error: { code: "internal", message: "" } })
        .success,
    ).toBe(false);
    expect(
      RulesErrorSchema.safeParse({
        error: { code: "rate_limited", message: "x", retryAfterSeconds: 0 },
      }).success,
    ).toBe(false);
  });

  it("rejects extra keys at both levels", () => {
    expect(
      RulesErrorSchema.safeParse({ ...body("internal"), extra: 1 }).success,
    ).toBe(false);
    expect(
      RulesErrorSchema.safeParse({
        error: { code: "internal", message: "x", detail: "y" },
      }).success,
    ).toBe(false);
  });
});

describe("ACCESS_COOKIE_NAME", () => {
  it("is vm_access", () => {
    expect(ACCESS_COOKIE_NAME).toBe("vm_access");
  });
});
