import { describe, expect, it } from "vitest";
import {
  FIXTURE_KINDS,
  allowsColumns,
  allowsDisplay,
  quantityRange,
  rowsFor,
  type Display,
  type FixtureType,
} from "../src/index.ts";

const TABLE: readonly {
  type: FixtureType;
  displays: readonly Display[];
  columns: readonly number[];
  defaultColumns: number;
  rows: number;
}[] = [
  {
    type: "rail",
    displays: ["hanging_front", "hanging_side"],
    columns: [2, 4, 6],
    defaultColumns: 4,
    rows: 1,
  },
  {
    type: "table",
    displays: ["folded_single", "folded_stack", "flat", "standing"],
    columns: [2, 3, 4],
    defaultColumns: 3,
    rows: 1,
  },
  {
    type: "shelf",
    displays: ["folded_single", "folded_stack", "flat", "standing"],
    columns: [1, 2, 3],
    defaultColumns: 2,
    rows: 3,
  },
  {
    type: "mannequin",
    displays: ["worn"],
    columns: [1],
    defaultColumns: 1,
    rows: 3,
  },
  { type: "cabinet", displays: [], columns: [0], defaultColumns: 0, rows: 0 },
];

describe("fixture kinds", () => {
  it.each(TABLE)("$type matches its row of the table", (row) => {
    const kind = FIXTURE_KINDS[row.type];
    expect(kind.allowedDisplays).toEqual(row.displays);
    expect(kind.allowedColumns).toEqual(row.columns);
    expect(kind.defaultColumns).toBe(row.defaultColumns);
    expect(rowsFor(row.type)).toBe(row.rows);
  });

  // `snapColumns` gives a tie to the smaller count only because it walks these lists in order.
  it.each(TABLE)(
    "$type lists its allowed columns strictly ascending",
    (row) => {
      const { allowedColumns } = FIXTURE_KINDS[row.type];
      allowedColumns.forEach((count, index) => {
        if (index > 0) {
          expect(count).toBeGreaterThan(allowedColumns[index - 1] ?? Infinity);
        }
      });
    },
  );

  it("answers the column and display questions per type", () => {
    expect(allowsColumns("rail", 4)).toBe(true);
    expect(allowsColumns("rail", 3)).toBe(false);
    expect(allowsDisplay("rail", "hanging_side")).toBe(true);
    expect(allowsDisplay("rail", "worn")).toBe(false);
    expect(allowsDisplay("cabinet", "flat")).toBe(false);
  });

  it("states the quantity a display may hold in one place", () => {
    expect(quantityRange("folded_stack")).toEqual({ min: 2, max: 6 });
    expect(quantityRange("hanging_front")).toEqual({ min: 2, max: 6 });
    expect(quantityRange("hanging_side")).toEqual({ min: 2, max: 6 });
    for (const display of ["folded_single", "flat", "worn"] as const) {
      expect(quantityRange(display)).toEqual({ min: 1, max: 1 });
    }
  });
});
