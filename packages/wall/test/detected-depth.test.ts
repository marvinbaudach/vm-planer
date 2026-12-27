import { describe, expect, it } from "vitest";
import {
  ProjectSchema,
  adoptDetected,
  sanitizeDetected,
  setDetected,
  type DetectedDraft,
} from "../src/index.ts";
import { emptyProject } from "./builders.ts";

const draft = (depth?: unknown, x = 0.1): DetectedDraft =>
  ({
    type: "table",
    x,
    width: 0.3,
    ...(depth === undefined ? {} : { depth }),
  }) as DetectedDraft;

describe("sanitizeDetected with depth", () => {
  it("keeps a valid depth and the rest of the entry", () => {
    const [wall, front] = sanitizeDetected([
      draft("wall"),
      draft("front", 0.5),
    ]);
    expect(wall).toMatchObject({ type: "table", x: 0.1, depth: "wall" });
    expect(front).toMatchObject({ type: "table", x: 0.5, depth: "front" });
  });

  it("writes no depth key when there is none", () => {
    expect(sanitizeDetected([draft()])[0]).not.toHaveProperty("depth");
  });

  it("drops an invalid depth and keeps the entry", () => {
    const result = sanitizeDetected([draft("behind"), draft(3, 0.5)]);
    expect(result).toHaveLength(2);
    for (const item of result) {
      expect(item).toMatchObject({ type: "table", width: 0.3 });
      expect(item).not.toHaveProperty("depth");
    }
  });
});

describe("a measured depth through the project", () => {
  const detected = setDetected(
    emptyProject(),
    [draft("front"), draft(undefined, 0.5)],
    (() => {
      let count = 0;
      return () => `det-${String((count += 1))}`;
    })(),
  );

  it("is stored with the detected entry and keeps the project valid", () => {
    expect(detected.detected.map((entry) => entry.depth)).toEqual([
      "front",
      undefined,
    ]);
    expect(ProjectSchema.safeParse(detected).success).toBe(true);
  });

  it("is the start depth of the adopted fixture; without one it is the wall", () => {
    expect(adoptDetected(detected).fixtures.map((f) => f.depth)).toEqual([
      "front",
      "wall",
    ]);
  });

  it("parses a stored project without depth, and drops a broken one", () => {
    const stored = {
      ...emptyProject(),
      detected: [
        { id: "a", type: "rail", x: 0.1, width: 0.3, keep: true },
        { id: "b", type: "rail", x: 0.5, width: 0.3, keep: true, depth: "?" },
      ],
    };
    const parsed = ProjectSchema.safeParse(stored);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.detected[0]?.depth).toBeUndefined();
    expect(parsed.success && parsed.data.detected[1]?.depth).toBeUndefined();
  });
});
