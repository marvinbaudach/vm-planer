import { describe, expect, it } from "vitest";
import {
  EXAMPLE_GUIDELINE,
  MAX_WALL_GUIDELINE_CHARS,
  ProjectSchema,
  ProposalSchema,
  applyProposal,
  createFixture,
  reasonFor,
  type Fixture,
  type Proposal,
  type ProposedPlacement,
} from "../src/index.ts";
import { deepFreeze, emptyProject, placement } from "./builders.ts";

const rail = (): Fixture =>
  createFixture({
    id: "rail",
    type: "rail",
    origin: "added",
    x: 0,
    width: 0.4,
  });
const table = (): Fixture =>
  createFixture({
    id: "table",
    type: "table",
    origin: "added",
    x: 0.5,
    width: 0.4,
  });
const cabinet = (): Fixture =>
  createFixture({
    id: "cab",
    type: "cabinet",
    origin: "detected",
    x: 0.9,
    width: 0.1,
  });

const proposed = (
  overrides: Partial<ProposedPlacement> = {},
): ProposedPlacement => ({
  fixtureId: "rail",
  slotIndex: 0,
  productId: "maxmara-icon-coat",
  display: "hanging_front",
  quantity: 3,
  reason: "Der Mantel führt die Stange an.",
  ...overrides,
});

const proposal = (
  placements: readonly ProposedPlacement[],
  notes: readonly string[] = [],
): Proposal => ({ placements: [...placements], notes: [...notes] });

const project = () =>
  deepFreeze(
    emptyProject({
      fixtures: [
        {
          ...rail(),
          slots: [
            placement({ productId: "maxmara-dress" }),
            placement({ productId: "maxmara-blazer" }),
            null,
            null,
          ],
        },
        table(),
        cabinet(),
      ],
    }),
  );

describe("ProposalSchema", () => {
  it("accepts a proposal within the limits", () => {
    expect(ProposalSchema.safeParse(proposal([proposed()])).success).toBe(true);
  });

  it("needs 1 to 60 placements", () => {
    expect(ProposalSchema.safeParse(proposal([])).success).toBe(false);
    const many = Array.from({ length: 61 }, () => proposed());
    expect(ProposalSchema.safeParse(proposal(many)).success).toBe(false);
    expect(ProposalSchema.safeParse(proposal(many.slice(1))).success).toBe(
      true,
    );
  });

  it("limits the reason to 1 to 140 characters", () => {
    expect(
      ProposalSchema.safeParse(proposal([proposed({ reason: "" })])).success,
    ).toBe(false);
    expect(
      ProposalSchema.safeParse(
        proposal([proposed({ reason: "x".repeat(141) })]),
      ).success,
    ).toBe(false);
    expect(
      ProposalSchema.safeParse(
        proposal([proposed({ reason: "x".repeat(140) })]),
      ).success,
    ).toBe(true);
  });

  it("limits the notes to 0 to 6 of 1 to 240 characters", () => {
    const one = [proposed()];
    expect(
      ProposalSchema.safeParse(proposal(one, ["a", "b", "c", "d", "e", "f"]))
        .success,
    ).toBe(true);
    expect(
      ProposalSchema.safeParse(
        proposal(one, ["a", "b", "c", "d", "e", "f", "g"]),
      ).success,
    ).toBe(false);
    expect(ProposalSchema.safeParse(proposal(one, [""])).success).toBe(false);
    expect(
      ProposalSchema.safeParse(proposal(one, ["x".repeat(241)])).success,
    ).toBe(false);
    expect(
      ProposalSchema.safeParse(proposal(one, ["x".repeat(240)])).success,
    ).toBe(true);
  });

  it("refuses a negative or fractional slot index and an unknown display", () => {
    expect(
      ProposalSchema.safeParse(proposal([proposed({ slotIndex: -1 })])).success,
    ).toBe(false);
    expect(
      ProposalSchema.safeParse(proposal([proposed({ slotIndex: 0.5 })]))
        .success,
    ).toBe(false);
    expect(
      ProposalSchema.safeParse({
        placements: [{ ...proposed(), display: "pile" }],
        notes: [],
      }).success,
    ).toBe(false);
  });
});

describe("applyProposal", () => {
  it("empties every slot and sets the proposed ones", () => {
    const result = applyProposal(
      project(),
      proposal([proposed({ slotIndex: 2 })]),
    );
    expect(result.fixtures[0]?.slots).toEqual([
      null,
      null,
      { productId: "maxmara-icon-coat", display: "hanging_front", quantity: 3 },
      null,
    ]);
    expect(result.fixtures[1]?.slots).toEqual([null, null, null]);
  });

  it("carries the proposal and keeps the rest of the project", () => {
    const before = project();
    const given = proposal([proposed()], ["Kein Regal vorhanden."]);
    const result = applyProposal(before, given);
    expect(result.proposal).toBe(given);
    expect(result.light).toBe(before.light);
    expect(result.id).toBe(before.id);
  });

  it("does not mutate its input", () => {
    const before = project();
    const given = deepFreeze(proposal([proposed()]));
    expect(() => applyProposal(before, given)).not.toThrow();
    expect(before.fixtures[0]?.slots[0]?.productId).toBe("maxmara-dress");
  });

  it("applies a hanging entry at 3 and drops one at 7", () => {
    const result = applyProposal(
      project(),
      proposal([
        proposed({ slotIndex: 0, display: "hanging_front", quantity: 3 }),
        proposed({ slotIndex: 1, display: "hanging_side", quantity: 7 }),
      ]),
    );
    expect(result.fixtures[0]?.slots.slice(0, 2)).toEqual([
      { productId: "maxmara-icon-coat", display: "hanging_front", quantity: 3 },
      null,
    ]);
  });

  it("sets a folded stack with its quantity", () => {
    const result = applyProposal(
      project(),
      proposal([
        proposed({
          fixtureId: "table",
          productId: "maxmara-knit",
          display: "folded_stack",
          quantity: 3,
        }),
      ]),
    );
    expect(result.fixtures[1]?.slots[0]).toEqual({
      productId: "maxmara-knit",
      display: "folded_stack",
      quantity: 3,
    });
  });

  it("drops what does not fit its fixture and keeps the rest", () => {
    const result = applyProposal(
      project(),
      proposal([
        proposed({ fixtureId: "missing" }),
        proposed({ slotIndex: 4 }),
        proposed({ slotIndex: 1, display: "folded_single" }),
        proposed({ slotIndex: 1, productId: "scarf" }),
        proposed({ slotIndex: 1, display: "flat", quantity: 2 }),
        proposed({ fixtureId: "table", display: "folded_stack", quantity: 7 }),
        proposed({ fixtureId: "cab" }),
        proposed({ slotIndex: 3, productId: "maxmara-blouse" }),
      ]),
    );
    expect(result.fixtures[0]?.slots).toEqual([
      null,
      null,
      null,
      { productId: "maxmara-blouse", display: "hanging_front", quantity: 3 },
    ]);
    expect(result.fixtures[1]?.slots).toEqual([null, null, null]);
    expect(result.fixtures[2]?.slots).toEqual([]);
  });

  it("lets the first placement win on a doubled slot", () => {
    const result = applyProposal(
      project(),
      proposal([
        proposed({ productId: "maxmara-icon-coat" }),
        proposed({ productId: "maxmara-dress" }),
      ]),
    );
    expect(result.fixtures[0]?.slots[0]?.productId).toBe("maxmara-icon-coat");
  });

  it("empties the wall when no placement fits", () => {
    const result = applyProposal(
      project(),
      proposal([proposed({ fixtureId: "missing" })]),
    );
    expect(
      result.fixtures.flatMap((f) => f.slots.filter((s) => s !== null)),
    ).toEqual([]);
  });
});

describe("reasonFor", () => {
  const stocked = () =>
    applyProposal(
      project(),
      proposal([
        proposed(),
        proposed({
          fixtureId: "table",
          productId: "maxmara-knit",
          display: "folded_stack",
          quantity: 3,
          reason: "Strick liegt als Stapel.",
        }),
      ]),
    );

  it("gives the reason of a slot that holds what was proposed", () => {
    expect(reasonFor(stocked(), { fixtureId: "rail", slotIndex: 0 })).toBe(
      "Der Mantel führt die Stange an.",
    );
    expect(reasonFor(stocked(), { fixtureId: "table", slotIndex: 0 })).toBe(
      "Strick liegt als Stapel.",
    );
  });

  it("is gone once product, display or quantity was changed by hand", () => {
    const base = stocked();
    const edit = (change: Partial<ProposedPlacement>) =>
      reasonFor(
        {
          ...base,
          fixtures: base.fixtures.map((f) =>
            f.id === "table"
              ? {
                  ...f,
                  slots: [
                    {
                      productId: "maxmara-knit",
                      display: "folded_stack",
                      quantity: 3,
                      ...change,
                    },
                    null,
                    null,
                  ],
                }
              : f,
          ),
        },
        { fixtureId: "table", slotIndex: 0 },
      );
    expect(edit({})).toBe("Strick liegt als Stapel.");
    expect(edit({ productId: "maxmara-icon-coat" })).toBeUndefined();
    expect(edit({ display: "flat", quantity: 1 })).toBeUndefined();
    expect(edit({ quantity: 4 })).toBeUndefined();
  });

  it("has none for an empty slot, an unknown slot or a project without a proposal", () => {
    const base = stocked();
    expect(
      reasonFor(base, { fixtureId: "rail", slotIndex: 1 }),
    ).toBeUndefined();
    expect(
      reasonFor(base, { fixtureId: "rail", slotIndex: 9 }),
    ).toBeUndefined();
    expect(
      reasonFor(base, { fixtureId: "gone", slotIndex: 0 }),
    ).toBeUndefined();
    expect(
      reasonFor(project(), { fixtureId: "rail", slotIndex: 0 }),
    ).toBeUndefined();
  });

  it("finds the reason of the placement that was applied, not of a rejected twin", () => {
    const result = applyProposal(
      project(),
      proposal([
        proposed({ display: "folded_single", reason: "Passt nicht." }),
        proposed({ reason: "Passt." }),
      ]),
    );
    expect(reasonFor(result, { fixtureId: "rail", slotIndex: 0 })).toBe(
      "Passt.",
    );
  });
});

describe("ProjectSchema and the proposal", () => {
  const stored = () =>
    JSON.parse(JSON.stringify(emptyProject())) as Record<string, unknown>;

  it("accepts a stored project without a proposal", () => {
    const parsed = ProjectSchema.safeParse(stored());
    expect(parsed.success).toBe(true);
    expect(parsed.data?.proposal).toBeUndefined();
  });

  it("keeps a valid proposal", () => {
    const given = proposal([proposed()], ["Ein Hinweis."]);
    expect(
      ProjectSchema.parse({ ...stored(), proposal: given }).proposal,
    ).toEqual(given);
  });

  it("loads an old project whose hanging pieces say 1 as 3, and its proposal still explains them", () => {
    const rail = {
      ...createFixture({
        id: "rail",
        type: "rail",
        origin: "added",
        x: 0,
        width: 0.4,
      }),
      slots: [
        placement({ quantity: 1 }),
        placement({ display: "hanging_side", quantity: 1 }),
        null,
        null,
      ],
    };
    const oldProposal = proposal([proposed({ quantity: 1 })]);
    const parsed = ProjectSchema.parse({
      ...stored(),
      fixtures: [rail],
      proposal: oldProposal,
    });
    expect(parsed.fixtures[0]?.slots.map((slot) => slot?.quantity)).toEqual([
      3,
      3,
      undefined,
      undefined,
    ]);
    expect(parsed.proposal?.placements[0]?.quantity).toBe(3);
    expect(reasonFor(parsed, { fixtureId: "rail", slotIndex: 0 })).toBe(
      "Der Mantel führt die Stange an.",
    );
  });

  it("drops a broken proposal and keeps the project", () => {
    const parsed = ProjectSchema.safeParse({
      ...stored(),
      proposal: { placements: "x" },
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.proposal).toBeUndefined();
  });
});

describe("the sample guideline", () => {
  it("fits the limit and names the rules of the label", () => {
    expect(EXAMPLE_GUIDELINE.length).toBeLessThanOrEqual(
      MAX_WALL_GUIDELINE_CHARS,
    );
    expect(MAX_WALL_GUIDELINE_CHARS).toBe(2000);
    expect(EXAMPLE_GUIDELINE.startsWith("Markenvorgabe BOSS")).toBe(true);
  });
});
