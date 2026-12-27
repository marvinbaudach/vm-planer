import { describe, expect, it } from "vitest";
import {
  DetectedFixtureSchema,
  OutlineSchema,
  ProjectSchema,
  sanitizeDetected,
  setDetected,
  type DetectedDraft,
  type DetectedFixture,
  type Outline,
} from "../src/index.ts";
import { emptyProject } from "./builders.ts";

const SQUARE: Outline = [
  [
    [0.1, 0.1],
    [0.4, 0.1],
    [0.4, 0.6],
    [0.1, 0.6],
  ],
];

const ring = (points: number): [number, number][] =>
  Array.from({ length: points }, (_, index): [number, number] => [
    index / 1000,
    0.5,
  ]);

const rings = (count: number): [number, number][][] =>
  Array.from({ length: count }, () => ring(3));

const draft = (outline?: unknown): DetectedDraft =>
  ({ type: "rail", x: 0.1, width: 0.3, outline }) as DetectedDraft;

const entry: DetectedFixture = {
  id: "det-1",
  type: "rail",
  x: 0.1,
  width: 0.3,
  keep: true,
};

describe("OutlineSchema", () => {
  it("accepts 1 to 8 rings of 3 to 200 points in the unit square", () => {
    expect(OutlineSchema.safeParse(SQUARE).success).toBe(true);
    expect(OutlineSchema.safeParse([ring(3)]).success).toBe(true);
    expect(OutlineSchema.safeParse([ring(200)]).success).toBe(true);
    expect(OutlineSchema.safeParse(rings(8)).success).toBe(true);
  });

  it.each([
    ["no ring", []],
    ["nine rings", rings(9)],
    ["a ring of two points", [ring(2)]],
    ["a ring of 201 points", [ring(201)]],
    [
      "a coordinate above 1",
      [
        [
          [0, 0],
          [1.5, 0],
          [0, 1],
        ],
      ],
    ],
    [
      "a negative coordinate",
      [
        [
          [0, 0],
          [-0.1, 0],
          [0, 1],
        ],
      ],
    ],
    [
      "a NaN",
      [
        [
          [0, 0],
          [Number.NaN, 0],
          [0, 1],
        ],
      ],
    ],
    [
      "a triple",
      [
        [
          [0, 0, 0],
          [1, 0, 0],
          [0, 1, 0],
        ],
      ],
    ],
    ["a string", "outline"],
  ])("rejects %s", (_name, outline) => {
    expect(OutlineSchema.safeParse(outline).success).toBe(false);
  });
});

describe("sanitizeDetected with outlines", () => {
  it("passes a valid outline through", () => {
    expect(sanitizeDetected([draft(SQUARE)])[0]?.outline).toEqual(SQUARE);
  });

  it("keeps 8 rings and drops the outline of 9, the entry stays", () => {
    const result = sanitizeDetected([draft(rings(8)), draft(rings(9))]);
    expect(result).toHaveLength(2);
    expect(result[0]?.outline).toHaveLength(8);
    expect(result[1]).not.toHaveProperty("outline");
  });

  it("writes no outline key when there is none", () => {
    expect(sanitizeDetected([draft()])[0]).not.toHaveProperty("outline");
  });

  it("drops an invalid outline and keeps the entry", () => {
    const result = sanitizeDetected([
      draft([ring(2)]),
      draft([
        [
          [0, 0],
          [2, 0],
          [0, 1],
        ],
      ]),
      draft("nope"),
    ]);
    expect(result).toHaveLength(3);
    for (const item of result) {
      expect(item).toMatchObject({ type: "rail", x: 0.1, width: 0.3 });
      expect(item).not.toHaveProperty("outline");
    }
  });

  it("is stored by setDetected and keeps the project valid", () => {
    const next = setDetected(emptyProject(), [draft(SQUARE)], () => "det-1");
    expect(next.detected[0]?.outline).toEqual(SQUARE);
    expect(ProjectSchema.safeParse(next).success).toBe(true);
  });
});

describe("stored projects and outlines", () => {
  it("loads a project without outlines", () => {
    const project = emptyProject({ detected: [entry] });
    const parsed = ProjectSchema.parse(project);
    expect(parsed.detected[0]?.outline).toBeUndefined();
  });

  it("survives a JSON round trip with outlines", () => {
    const project = emptyProject({
      detected: [{ ...entry, outline: SQUARE }],
    });
    const stored: unknown = JSON.parse(JSON.stringify(project));
    const parsed = ProjectSchema.parse(stored);
    expect(parsed.detected[0]?.outline).toEqual(SQUARE);
  });

  it("drops one invalid outline and keeps the project and its other entries", () => {
    const stored = {
      ...emptyProject(),
      detected: [
        { ...entry, outline: [ring(2)] },
        { ...entry, id: "det-2", outline: SQUARE },
      ],
    };
    const parsed = ProjectSchema.parse(stored);
    expect(parsed.detected).toHaveLength(2);
    expect(parsed.detected[0]?.outline).toBeUndefined();
    expect(parsed.detected[1]?.outline).toEqual(SQUARE);
  });

  it("still rejects an entry whose other fields are invalid", () => {
    expect(
      DetectedFixtureSchema.safeParse({ ...entry, x: 2, outline: SQUARE })
        .success,
    ).toBe(false);
  });
});
