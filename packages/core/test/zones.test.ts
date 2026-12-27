import { describe, expect, it } from "vitest";
import { resolveZone, ZONE_FALLBACKS } from "../src/zones.ts";
import { ZONES, type Zone } from "../src/vocab.ts";

const only =
  (...present: Zone[]) =>
  (zone: Zone): boolean =>
    present.includes(zone);

describe("fallback chains", () => {
  it("defines the chains exactly", () => {
    expect(ZONE_FALLBACKS).toEqual({
      window: ["entrance", "center"],
      entrance: ["center"],
      "wall-left": ["wall-back", "center"],
      "wall-right": ["wall-back", "center"],
      "wall-back": ["center"],
      center: [],
    });
  });

  it("uses the target itself when it is available", () => {
    expect(resolveZone("window", only("window", "entrance"))).toEqual({
      zone: "window",
      fallback: false,
    });
  });

  it.each([
    ["window", ["entrance", "center"], "entrance"],
    ["window", ["center"], "center"],
    ["entrance", ["center"], "center"],
    ["wall-left", ["wall-back", "center"], "wall-back"],
    ["wall-right", ["center"], "center"],
    ["wall-back", ["center"], "center"],
  ] as const)("%s falls back to %s -> %s", (target, present, expected) => {
    expect(resolveZone(target, only(...present))).toEqual({
      zone: expected,
      fallback: true,
    });
  });

  it("is exhausted when no zone of the chain is available", () => {
    expect(resolveZone("window", only("wall-back"))).toBeUndefined();
    expect(resolveZone("center", only("window", "entrance"))).toBeUndefined();
    expect(resolveZone("wall-left", () => false)).toBeUndefined();
  });

  it("never loops: every chain ends in center or is empty", () => {
    for (const zone of ZONES) {
      expect(ZONE_FALLBACKS[zone].at(-1) ?? "center").toBe("center");
    }
  });
});
