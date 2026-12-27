import { createFixture, type Fixture } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import {
  arrangementText,
  lightText,
  pieceCount,
  versionDateTime,
  versionTime,
  videoFileName,
} from "../../src/wall/step3/summary.ts";

const fixture = (
  id: string,
  quantities: readonly (number | null)[],
): Fixture => ({
  ...createFixture({ id, type: "table", origin: "added", x: 0.1, width: 0.3 }),
  slots: quantities.map((quantity) =>
    quantity === null
      ? null
      : {
          productId: "boss-suede-jacket",
          display: "folded_stack" as const,
          quantity,
        },
  ),
});

describe("arrangementText", () => {
  it("counts the fixtures and the pieces, a stack as its quantity", () => {
    const fixtures = [fixture("a", [3, null]), fixture("b", [2])];
    expect(pieceCount(fixtures)).toBe(5);
    expect(arrangementText(fixtures)).toBe("2 Möbel, 5 Teile");
  });

  it("uses the singular for one piece", () => {
    expect(arrangementText([fixture("a", [1])])).toBe("1 Möbel, 1 Teil");
    expect(arrangementText([])).toBe("0 Möbel, 0 Teile");
  });
});

describe("lightText and versionTime", () => {
  it("writes the light as step 2 does", () => {
    expect(lightText({ kelvin: 2700, intensity: 100 })).toBe("2700 K · 100 %");
  });

  it("gives a time of day, and the text itself for a date it cannot read", () => {
    expect(versionTime("2026-11-25T10:00:00.000Z")).toMatch(/^\d{2}:\d{2}$/);
    expect(versionTime("yesterday")).toBe("yesterday");
  });
});

describe("videoFileName", () => {
  it("names the clip after the local time, and plainly for a date it cannot read", () => {
    const local = new Date(2026, 10, 25, 9, 5).toISOString();
    expect(videoFileName(local)).toBe("promovideo-09-05.mp4");
    expect(videoFileName("yesterday")).toBe("promovideo.mp4");
  });
});

describe("versionDateTime", () => {
  it("writes date and time in the Swiss way", () => {
    expect(versionDateTime("2026-11-25T10:00:00.000Z")).toMatch(
      /^25\.11\.2026, \d{2}:\d{2}$/,
    );
  });

  it("returns a text that is no date as it is", () => {
    expect(versionDateTime("yesterday")).toBe("yesterday");
  });
});
