import { describe, expect, it } from "vitest";
import { solve } from "../src/solver/solve.ts";
import {
  look,
  makeCatalog,
  makeFormat,
  mannequinIn,
  messages,
  placementOf,
  railIn,
  reasonIds,
  ruleSet,
  rules,
} from "./helpers/builders.ts";

const catalogOf = (...ids: string[]) =>
  makeCatalog(
    [],
    ids.map((id) => look(id)),
  );
const catalog = catalogOf("L1", "L2", "L3");

describe("lookOnMannequin", () => {
  it("dresses the first free mannequin of the zone, by fixture id", () => {
    const format = makeFormat([
      mannequinIn("m2", "window"),
      mannequinIn("m1", "window"),
    ]);
    const result = solve(
      ruleSet(
        rules.look("r1", 0, "L1", "window"),
        rules.look("r2", 10, "L2", "window"),
      ),
      format,
      catalogOf("L1", "L2"),
    );
    expect(placementOf(result, "L1")?.slotId).toBe("m1:0:0");
    expect(placementOf(result, "L2")?.slotId).toBe("m2:0:0");
    expect(placementOf(result, "L1")?.reasons).toEqual([
      {
        ruleId: "r1",
        text: 'Look "L1" on the window mannequin ("Sentence r1").',
      },
    ]);
    expect(result.warnings).toEqual([]);
  });

  it("falls back along the chain with a warning and a reason that says so", () => {
    const format = makeFormat([mannequinIn("m", "entrance")]);
    const result = solve(
      ruleSet(rules.look("r1", 0, "L1", "window")),
      format,
      catalogOf("L1"),
    );
    expect(placementOf(result, "L1")?.slotId).toBe("m:0:0");
    expect(placementOf(result, "L1")?.reasons.map((r) => r.text)).toEqual([
      'Look "L1" on the entrance mannequin ("Sentence r1").',
      'No window in this format, so placed at the entrance ("Sentence r1").',
    ]);
    expect(result.warnings).toEqual([
      {
        ruleId: "r1",
        kind: "zoneFallback",
        message:
          "No window in this format; ‘Sentence r1’ was applied to the entrance instead.",
      },
    ]);
  });

  it("skips zones that have fixtures but no mannequin", () => {
    const format = makeFormat([
      railIn("rail", "entrance"),
      mannequinIn("m", "center"),
    ]);
    const result = solve(
      ruleSet(rules.look("r1", 0, "L1", "entrance")),
      format,
      catalogOf("L1"),
    );
    expect(placementOf(result, "L1")?.slotId).toBe("m:0:0");
    expect(result.warnings.map((w) => w.kind)).toEqual(["zoneFallback"]);
  });

  it("is unsatisfiable when the chain has no mannequin", () => {
    const format = makeFormat([railIn("rail", "wall-back")]);
    const result = solve(
      ruleSet(rules.look("r1", 0, "L1", "window")),
      format,
      catalogOf("L1"),
    );
    expect(placementOf(result, "L1")).toBeUndefined();
    expect(result.warnings.map((w) => w.kind)).toEqual([
      "unsatisfiable",
      "capacity",
    ]);
    expect(result.warnings[0]).toMatchObject({ ruleId: "r1" });
  });

  it("does not fall back when the zone exists but its mannequin is taken", () => {
    const format = makeFormat([
      mannequinIn("w", "window"),
      mannequinIn("e", "entrance"),
    ]);
    const result = solve(
      ruleSet(
        rules.look("r1", 0, "L1", "window"),
        rules.look("r2", 10, "L2", "window"),
      ),
      format,
      catalogOf("L1", "L2"),
    );
    expect(result.warnings).toEqual([
      expect.objectContaining({ ruleId: "r2", kind: "unsatisfiable" }),
    ]);
    expect(messages(result)[0]).toContain("No free mannequin in the window");
    // L2 is not on the window mannequin; default fill dresses the free one.
    expect(placementOf(result, "L2")?.slotId).toBe("e:0:0");
    expect(reasonIds(result, "L2")).toEqual(["default-fill"]);
  });

  it("reports an unknown look id", () => {
    const format = makeFormat([mannequinIn("m", "window")]);
    const result = solve(
      ruleSet(rules.look("r1", 0, "nope", "window")),
      format,
      catalogOf("L1"),
    );
    expect(result.warnings).toEqual([
      expect.objectContaining({ ruleId: "r1", kind: "unsatisfiable" }),
    ]);
    expect(messages(result)[0]).toContain("unknown look");
  });

  it("treats an identical repeat as no conflict and keeps both reasons", () => {
    const format = makeFormat([
      mannequinIn("a", "window"),
      mannequinIn("b", "window"),
    ]);
    const result = solve(
      ruleSet(
        rules.look("r1", 0, "L1", "window"),
        rules.look("r2", 10, "L1", "window"),
      ),
      format,
      catalogOf("L1"),
    );
    expect(result.warnings).toEqual([]);
    expect(reasonIds(result, "L1")).toEqual(["r1", "r2"]);
    expect(placementOf(result, "L1")?.slotId).toBe("a:0:0");
  });

  it("lets the earlier rule win when the same look is sent to two zones", () => {
    const format = makeFormat([
      mannequinIn("w", "window"),
      mannequinIn("e", "entrance"),
    ]);
    const result = solve(
      ruleSet(
        rules.look("r2", 10, "L1", "entrance"),
        rules.look("r1", 0, "L1", "window"),
      ),
      format,
      catalogOf("L1"),
    );
    expect(placementOf(result, "L1")?.slotId).toBe("w:0:0");
    expect(result.warnings).toEqual([
      {
        ruleId: "r2",
        kind: "unsatisfiable",
        message:
          "‘Sentence r2’ conflicts with ‘Sentence r1’; the earlier sentence wins.",
      },
    ]);
  });

  describe("conflicts", () => {
    it("reports the conflict instead of a missing mannequin", () => {
      const format = makeFormat([mannequinIn("w", "window")]);
      const result = solve(
        ruleSet(
          rules.look("r1", 0, "L1", "window"),
          rules.look("r2", 10, "L1", "wall-left"),
        ),
        format,
        catalogOf("L1"),
      );
      expect(result.warnings).toEqual([
        {
          ruleId: "r2",
          kind: "unsatisfiable",
          message:
            "‘Sentence r2’ conflicts with ‘Sentence r1’; the earlier sentence wins.",
        },
      ]);
    });

    it("raises no fallback warning for a rule that loses the conflict", () => {
      const format = makeFormat([
        mannequinIn("e", "entrance"),
        mannequinIn("c", "center"),
      ]);
      const result = solve(
        ruleSet(
          rules.look("r1", 0, "L1", "center"),
          rules.look("r2", 10, "L1", "window"),
        ),
        format,
        catalogOf("L1"),
      );
      expect(result.warnings.map((w) => w.kind)).toEqual(["unsatisfiable"]);
      expect(reasonIds(result, "L1")).toEqual(["r1"]);
    });

    it("treats different requested zones that fall back to the same zone as a conflict", () => {
      const format = makeFormat([mannequinIn("e", "entrance")]);
      const result = solve(
        ruleSet(
          rules.look("r1", 0, "L1", "entrance"),
          rules.look("r2", 10, "L1", "window"),
        ),
        format,
        catalogOf("L1"),
      );
      expect(result.warnings).toEqual([
        {
          ruleId: "r2",
          kind: "unsatisfiable",
          message:
            "‘Sentence r2’ conflicts with ‘Sentence r1’; the earlier sentence wins.",
        },
      ]);
      expect(reasonIds(result, "L1")).toEqual(["r1"]);
    });

    it("is no conflict when the earlier rule could not place the look", () => {
      const format = makeFormat([
        mannequinIn("w", "window"),
        mannequinIn("e", "entrance"),
      ]);
      const result = solve(
        ruleSet(
          rules.look("r1", 0, "L2", "window"),
          rules.look("r2", 10, "L1", "window"),
          rules.look("r3", 20, "L1", "entrance"),
        ),
        format,
        catalogOf("L1", "L2"),
      );
      expect(messages(result)).toEqual([
        "No free mannequin in the window for ‘Sentence r2’.",
      ]);
      expect(placementOf(result, "L1")?.slotId).toBe("e:0:0");
      expect(reasonIds(result, "L1")).toEqual(["r3"]);
    });
  });

  it("dresses free mannequins by default: window, entrance, centre, then walls", () => {
    const format = makeFormat([
      mannequinIn("m-back", "wall-back"),
      mannequinIn("m-center", "center"),
      mannequinIn("m-entrance", "entrance"),
      mannequinIn("m-window", "window"),
      mannequinIn("m-right", "wall-right"),
    ]);
    const four = makeCatalog([], [look("A"), look("B"), look("C"), look("D")]);
    const result = solve(ruleSet(), format, four);
    expect(
      ["A", "B", "C", "D"].map((id) => placementOf(result, id)?.slotId),
    ).toEqual(["m-window:0:0", "m-entrance:0:0", "m-center:0:0", "m-back:0:0"]);
    expect(placementOf(result, "A")?.reasons).toEqual([
      {
        ruleId: "default-fill",
        text: "No rule chose this look; it dresses a free mannequin in the window.",
      },
    ]);
    expect(result.warnings).toEqual([]);
  });

  it("warns about each look that default fill finds no free mannequin for", () => {
    const format = makeFormat([mannequinIn("m", "window")]);
    const result = solve(ruleSet(), format, catalog);
    expect(result.placements.map((p) => p.kind)).toEqual(["look"]);
    expect(result.warnings).toEqual([
      {
        kind: "capacity",
        message: "No free mannequin left for L2; it is not shown.",
      },
      {
        kind: "capacity",
        message: "No free mannequin left for L3; it is not shown.",
      },
    ]);
  });
});
