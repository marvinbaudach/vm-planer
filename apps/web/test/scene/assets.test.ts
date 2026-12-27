import type { Look } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { lookModelUrl } from "../../src/scene/assets.ts";

function look(modelUrl: string): Look {
  return { id: "look-test", name: "Test", productIds: ["a"], modelUrl };
}

describe("lookModelUrl", () => {
  it("always names the look's GLB, so a missing file falls back at load time", () => {
    expect(lookModelUrl(look("assets/looks/look-test.glb"))).toBe(
      "assets/looks/look-test.glb",
    );
    expect(lookModelUrl(look("https://example.test/look.glb"))).toBe(
      "https://example.test/look.glb",
    );
  });
});
