import { createFixture, placeProduct } from "@vm-planner/wall";
import { act, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountStep2 } from "./step2-mount.tsx";
import { TEST_HAT } from "./test-hat.ts";

// The catalogue knows one hat, in Akris's collection: no brand sells one any more.
vi.mock(
  "../../../../packages/wall/src/collections/index.ts",
  async (importOriginal) => {
    const { withTestHat } = await import("./test-hat.ts");
    return withTestHat(await importOriginal());
  },
);

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-head-focus";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const wearing = () =>
  placeProduct(
    createFixture({
      id: "m",
      type: "mannequin",
      origin: "added",
      x: 0.4,
      width: 0.1,
    }),
    2,
    TEST_HAT.id,
  );

const headCell = (): Element | null =>
  document.querySelector('[data-fixture="m"] [data-cell="2"]');

const headButton = (): HTMLElement => {
  const button = headCell()?.querySelector<HTMLElement>("[data-slot]");
  if (button === null || button === undefined) {
    throw new Error("no head button");
  }
  return button;
};

/** The focus is on a mounted slot button of the mannequin, not on the page. */
function expectFocusOnSlotZero(): void {
  const focused = document.activeElement;
  expect(focused).not.toBe(document.body);
  expect(focused?.isConnected).toBe(true);
  expect(focused?.matches("[data-slot]")).toBe(true);
  expect(focused?.closest('[data-fixture="m"] [data-cell="0"]')).not.toBeNull();
}

describe("step 2: the focus when a mannequin's head goes", () => {
  it.each(["Delete", "Backspace"])(
    "stays in the mannequin when %s empties a head that is only focused, not selected",
    async (key) => {
      const user = userEvent.setup();
      const step2 = await mountStep2({
        fixtures: [wearing()],
        collectionId: "akris",
      });
      // Tab reaches the head's button without selecting it.
      act(() => {
        headButton().focus();
      });
      expect(step2.store.getState().selection).toBeNull();
      await user.keyboard(`{${key}}`);
      expect(step2.store.getState().project.fixtures[0]?.slots[2]).toBeNull();
      expect(headCell()).toBeNull();
      expectFocusOnSlotZero();
    },
  );

  it("stays in the mannequin when Escape deselects the head that Delete has emptied", async () => {
    const user = userEvent.setup();
    const step2 = await mountStep2({
      fixtures: [wearing()],
      collectionId: "akris",
    });
    await user.click(headButton());
    await user.keyboard("{Delete}");
    // Selected, so the empty head stays, with the focus on it.
    expect(headCell()).not.toBeNull();
    expect(document.activeElement).toBe(headButton());
    await user.keyboard("{Escape}");
    expect(step2.store.getState().selection).toBeNull();
    expect(headCell()).toBeNull();
    expectFocusOnSlotZero();
  });
});
