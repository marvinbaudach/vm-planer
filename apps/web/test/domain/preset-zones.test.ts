import { FORMATS, STORE_FORMAT_IDS, ZONES } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { presetZones, zoneTitle } from "../../src/domain/preset-zones.ts";

describe("presetZones", () => {
  it.each(STORE_FORMAT_IDS)(
    "lists exactly the zones with fixtures in %s, in zone order",
    (id) => {
      const format = FORMATS[id];
      const zones = presetZones(format);
      expect(zones.length).toBeGreaterThan(0);
      for (const zone of zones) {
        expect(format.fixtures.some((f) => f.zone === zone)).toBe(true);
      }
      for (const fixture of format.fixtures) {
        expect(zones).toContain(fixture.zone);
      }
      expect(zones).toEqual(ZONES.filter((zone) => zones.includes(zone)));
    },
  );

  it("capitalises the display name of a zone", () => {
    expect(zoneTitle("window")).toBe("Window");
    expect(zoneTitle("wall-left")).toBe("Left wall");
    expect(zoneTitle("center")).toBe("Centre");
  });
});
