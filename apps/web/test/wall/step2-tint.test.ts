import { describe, expect, it } from "vitest";
import { tintFor } from "../../src/wall/step2/tint.ts";

describe("tintFor", () => {
  it("is the warm end at 2700 K and full intensity", () => {
    expect(tintFor({ kelvin: 2700, intensity: 100 })).toEqual({
      color: "rgb(255, 205, 150)",
      colorOpacity: 0.35,
      shadeOpacity: 0,
    });
  });

  it("is rgb(242, 209, 172) and 0.11 black at 3500 K and 80 %", () => {
    const tint = tintFor({ kelvin: 3500, intensity: 80 });
    expect(tint.color).toBe("rgb(242, 209, 172)");
    expect(tint.colorOpacity).toBe(0.35);
    expect(tint.shadeOpacity).toBeCloseTo(0.11, 12);
  });

  it("is the cool end at 6500 K and darkest at 20 %", () => {
    const tint = tintFor({ kelvin: 6500, intensity: 20 });
    expect(tint.color).toBe("rgb(195, 225, 255)");
    expect(tint.shadeOpacity).toBeCloseTo(0.44, 12);
  });
});
