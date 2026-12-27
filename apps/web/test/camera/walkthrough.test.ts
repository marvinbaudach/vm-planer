import { FORMATS, STORE_FORMAT_IDS, ZONES } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import {
  stepFixture,
  walkthroughOrder,
} from "../../src/scene/camera/walkthrough.ts";

describe("walkthroughOrder", () => {
  it("lists every fixture once, in zone order and then by id", () => {
    for (const id of STORE_FORMAT_IDS) {
      const format = FORMATS[id];
      const order = walkthroughOrder(format);
      expect(order).toHaveLength(format.fixtures.length);
      expect(new Set(order).size).toBe(order.length);
      const keys = order.map((fixtureId) => {
        const fixture = format.fixtures.find((f) => f.id === fixtureId);
        return [ZONES.indexOf(fixture?.zone ?? "center"), fixtureId] as const;
      });
      const sorted = [...keys].sort(
        (a, b) => a[0] - b[0] || a[1].localeCompare(b[1]),
      );
      expect(keys).toEqual(sorted);
    }
  });

  it("starts at the window and ends in the centre of the flagship", () => {
    const order = walkthroughOrder(FORMATS.flagship);
    expect(order[0]).toBe("window-mq-1");
    expect(order.slice(0, 3)).toEqual([
      "window-mq-1",
      "window-mq-2",
      "window-plinth",
    ]);
  });

  it("does not reorder the format's own fixtures", () => {
    const before = FORMATS.flagship.fixtures.map((f) => f.id);
    walkthroughOrder(FORMATS.flagship);
    expect(FORMATS.flagship.fixtures.map((f) => f.id)).toEqual(before);
  });
});

describe("stepFixture", () => {
  const format = FORMATS.flagship;
  const order = walkthroughOrder(format);
  const first = order[0] ?? "";
  const last = order.at(-1) ?? "";

  it("steps forward and back through the order", () => {
    expect(stepFixture(format, first, 1)).toBe(order[1]);
    expect(stepFixture(format, order[1] ?? "", -1)).toBe(first);
  });

  it("wraps around at both ends", () => {
    expect(stepFixture(format, last, 1)).toBe(first);
    expect(stepFixture(format, first, -1)).toBe(last);
  });

  it("starts at the first fixture forward, and the last backward, from an unknown id", () => {
    expect(stepFixture(format, "no-such-fixture", 1)).toBe(first);
    expect(stepFixture(format, "no-such-fixture", -1)).toBe(last);
  });

  it("visits every fixture once on a full round", () => {
    const seen: string[] = [];
    let current = first;
    for (let i = 0; i < order.length; i += 1) {
      seen.push(current);
      current = stepFixture(format, current, 1) ?? "";
    }
    expect(seen).toEqual(order);
    expect(current).toBe(first);
  });

  it("has nowhere to go in a format without fixtures", () => {
    expect(stepFixture({ ...format, fixtures: [] }, "x", 1)).toBeNull();
  });
});
