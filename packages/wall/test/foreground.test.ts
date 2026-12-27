import { describe, expect, it } from "vitest";
import {
  ForegroundSchema,
  foregroundOf,
  type FixtureType,
} from "../src/index.ts";
import { deepFreeze, emptyRail } from "./builders.ts";

const of = (...types: FixtureType[]) =>
  foregroundOf(
    deepFreeze(
      types.map((type, i) => emptyRail({ id: `f-${String(i)}`, type })),
    ),
  );

describe("foregroundOf", () => {
  it.each([
    [[], { mannequin: false, table: false }],
    [["rail", "shelf", "cabinet"], { mannequin: false, table: false }],
    [["rail", "mannequin"], { mannequin: true, table: false }],
    [["table", "shelf"], { mannequin: false, table: true }],
    [["mannequin", "table", "table"], { mannequin: true, table: true }],
  ] as const)("reads %j as %j", (types, expected) => {
    expect(of(...types)).toEqual(expected);
  });
});

describe("ForegroundSchema", () => {
  it("takes two booleans and nothing else", () => {
    expect(
      ForegroundSchema.safeParse({ mannequin: true, table: false }).success,
    ).toBe(true);
    expect(ForegroundSchema.safeParse({ mannequin: true }).success).toBe(false);
    expect(
      ForegroundSchema.safeParse({ mannequin: 1, table: false }).success,
    ).toBe(false);
  });
});
