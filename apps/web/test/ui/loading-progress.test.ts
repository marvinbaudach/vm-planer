import { describe, expect, it } from "vitest";
import { LOADING_LABEL, loadingLabel } from "../../src/ui/loading-progress.ts";

describe("loadingLabel", () => {
  it("reads as one line without numbers while anything is outstanding", () => {
    expect(loadingLabel({ active: true, loaded: 7, total: 13 })).toBe(
      "Loading collection…",
    );
    expect(LOADING_LABEL).not.toMatch(/\d/);
    // The line is the same at the start and near the end: no counts to read.
    expect(loadingLabel({ active: true, loaded: 0, total: 1 })).toBe(
      loadingLabel({ active: true, loaded: 12, total: 13 }),
    );
  });

  it("is null when nothing is loading", () => {
    expect(loadingLabel({ active: false, loaded: 0, total: 0 })).toBeNull();
    expect(loadingLabel({ active: false, loaded: 5, total: 5 })).toBeNull();
  });

  it("treats a batch whose items have all ended, failed ones included, as over", () => {
    expect(loadingLabel({ active: true, loaded: 13, total: 13 })).toBeNull();
    expect(loadingLabel({ active: true, loaded: 20, total: 13 })).toBeNull();
  });
});
