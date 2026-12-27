import { createFixture, createProject, type Fixture } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import {
  EMPTY_HISTORY,
  HISTORY_LIMIT,
  arrangementOf,
  record,
  redo,
  undo,
  withArrangement,
  type Arrangement,
} from "../../src/wall/history.ts";

const fixture = (id: string): Fixture =>
  createFixture({ id, type: "rail", origin: "added", x: 0.1, width: 0.3 });

const arrangement = (id: string): Arrangement => ({
  fixtures: [fixture(id)],
  light: { kelvin: 3500, intensity: 80 },
  proposal: undefined,
});

describe("history", () => {
  it("takes an arrangement back and forth", () => {
    const a = arrangement("a");
    const b = arrangement("b");
    const recorded = record(EMPTY_HISTORY, a, "edit");
    const back = undo(recorded, b);
    expect(back?.arrangement).toBe(a);
    const forth = back === null ? null : redo(back.history, a);
    expect(forth?.arrangement).toBe(b);
    expect(forth?.history.past).toEqual([a]);
    expect(forth?.history.future).toEqual([]);
  });

  it("has nothing to take when it is empty", () => {
    expect(undo(EMPTY_HISTORY, arrangement("a"))).toBeNull();
    expect(redo(EMPTY_HISTORY, arrangement("a"))).toBeNull();
  });

  it("ends the redo line with a new edit", () => {
    const back = undo(
      record(EMPTY_HISTORY, arrangement("a"), "edit"),
      arrangement("b"),
    );
    expect(back?.history.future).toHaveLength(1);
    const next = record(
      back?.history ?? EMPTY_HISTORY,
      arrangement("a"),
      "edit",
    );
    expect(next.future).toEqual([]);
  });

  it("makes light edits one after the other one step, and starts again after another edit", () => {
    const one = record(EMPTY_HISTORY, arrangement("a"), "light");
    const two = record(one, arrangement("b"), "light");
    const three = record(two, arrangement("c"), "light");
    expect(three.past).toEqual([arrangement("a")]);
    const edited = record(three, arrangement("d"), "edit");
    expect(record(edited, arrangement("e"), "light").past).toHaveLength(3);
  });

  it("makes nudges one after the other one step, and an edit between two nudges splits them", () => {
    const one = record(EMPTY_HISTORY, arrangement("a"), "nudge");
    const two = record(one, arrangement("b"), "nudge");
    const three = record(two, arrangement("c"), "nudge");
    expect(three.past).toEqual([arrangement("a")]);
    const edited = record(three, arrangement("d"), "edit");
    const after = record(edited, arrangement("e"), "nudge");
    const last = record(after, arrangement("f"), "nudge");
    expect(last.past).toEqual([
      arrangement("a"),
      arrangement("d"),
      arrangement("e"),
    ]);
  });

  it("does not join a nudge to a light edit", () => {
    const light = record(EMPTY_HISTORY, arrangement("a"), "light");
    expect(record(light, arrangement("b"), "nudge").past).toHaveLength(2);
  });

  it("starts a new light step after an undo", () => {
    const light = record(EMPTY_HISTORY, arrangement("a"), "light");
    const back = undo(light, arrangement("b"));
    const again = record(
      back?.history ?? EMPTY_HISTORY,
      arrangement("c"),
      "light",
    );
    expect(again.past).toEqual([arrangement("c")]);
  });

  it(`keeps at most ${String(HISTORY_LIMIT)} steps, the newest`, () => {
    const history = Array.from({ length: HISTORY_LIMIT + 5 }, (_, i) =>
      String(i),
    ).reduce((so, id) => record(so, arrangement(id), "edit"), EMPTY_HISTORY);
    expect(history.past).toHaveLength(HISTORY_LIMIT);
    expect(history.past[0]).toEqual(arrangement("5"));
  });

  it("swaps the arrangement of a project and nothing else", () => {
    const project = { ...createProject("p"), photoUrl: "idb:photo" };
    const next = withArrangement(project, arrangement("a"));
    expect(next.photoUrl).toBe("idb:photo");
    expect(next.fixtures).toEqual([fixture("a")]);
    expect(arrangementOf(next).fixtures).toBe(next.fixtures);
  });
});
