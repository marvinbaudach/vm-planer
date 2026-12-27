import { createFixture, type Fixture, type Proposal } from "@vm-planner/wall";
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ApiResult } from "../../src/wall/api.ts";
import { deferred } from "./fake-api.ts";
import { inMain, inSidebar, mountStep2 } from "./step2-mount.tsx";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-arrange-veil";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const PROPOSAL: Proposal = {
  placements: [
    {
      fixtureId: "det-rail",
      slotIndex: 0,
      productId: "boss-suede-jacket",
      display: "hanging_front",
      quantity: 3,
      reason: "Der Veloursjacke Malbano führt die Stange an.",
    },
  ],
  notes: [],
};

const rail = (): Fixture =>
  createFixture({
    id: "det-rail",
    type: "rail",
    origin: "detected",
    x: 0.1,
    width: 0.3,
  });

const veil = (): HTMLElement | null => screen.queryByTestId("arrange-veil");
const picture = (): HTMLElement => screen.getByTestId("sketch-picture");

/** Mounts step 2 with an arrange that answers when the test says so, and starts it. */
async function running() {
  const answer = deferred<ApiResult<Proposal>>();
  const step2 = await mountStep2(
    { fixtures: [rail()] },
    { arrange: () => answer.promise },
  );
  const button = inSidebar().getByRole("button", {
    name: "Nach Vorgabe bestücken",
  });
  await userEvent.setup().click(button);
  return { step2, answer };
}

describe("step 2 while the AI stocks the wall", () => {
  it("covers the stage with a veil that says so and offers «Abbrechen»", async () => {
    await running();
    const shown = veil();
    expect(shown?.textContent).toContain("Die KI bestückt die Wand …");
    expect(screen.getByTestId("arrange-progress")).toBeTruthy();
    expect(shown?.querySelector("button")?.textContent).toBe("Abbrechen");
    expect(inMain().getByTestId("stage-view").contains(shown)).toBe(true);
  });

  it("shuts the sketch, the bar, the pieces and the light, and keeps the guideline and the footer", async () => {
    await running();
    expect(screen.getByTestId("region").hasAttribute("inert")).toBe(true);
    expect(
      document.querySelector("[data-selection-bar]")?.hasAttribute("inert"),
    ).toBe(true);
    const inertBlocks = Array.from(
      inSidebar().getByText("Kollektion · BOSS").closest("[inert]")?.children ??
        [],
    );
    expect(inertBlocks.length).toBeGreaterThanOrEqual(3);
    expect(
      inSidebar().getByText("Markenvorgabe").closest("[inert]"),
    ).toBeNull();
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: /^Zurück/ })
        .disabled,
    ).toBe(false);
  });

  it("changes nothing with a key while it runs", async () => {
    const { step2 } = await running();
    const before = step2.store.getState().project;
    act(() => {
      step2.store.setState({
        selection: { fixtureId: "det-rail", slotIndex: null },
      });
    });
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(step2.store.getState().project).toBe(before);
  });

  it("goes away with «Abbrechen» and leaves the wall as it was", async () => {
    const { step2, answer } = await running();
    const before = step2.store.getState().project;
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(veil()).toBeNull();
    expect(step2.store.getState().arrangeActivity.status).toBe("idle");
    answer.resolve({ ok: true, value: PROPOSAL });
    await act(() => Promise.resolve());
    expect(step2.store.getState().project).toBe(before);
    expect(screen.getByTestId("region").hasAttribute("inert")).toBe(false);
  });

  it("fades the picture in once when the answer lands, and not for another edit", async () => {
    const { step2, answer } = await running();
    expect(picture().className).not.toContain("animate-picture-in");
    answer.resolve({ ok: true, value: PROPOSAL });
    await waitFor(() => {
      expect(veil()).toBeNull();
    });
    expect(picture().className).toContain("animate-picture-in");
    const landed = picture();
    act(() => {
      step2.store.getState().placeProduct("det-rail", 2, "boss-knit-polo");
    });
    // The same canvas keeps its class: nothing remounts, so nothing replays.
    expect(picture()).toBe(landed);
    act(() => {
      step2.store.getState().undo();
    });
    expect(picture()).toBe(landed);
    // Undoing the answer itself is no landing either.
    act(() => {
      step2.store.getState().undo();
    });
    expect(picture()).toBe(landed);
  });

  it("offers a retry on the error line", async () => {
    const calls: number[] = [];
    await mountStep2(
      { fixtures: [rail()] },
      {
        arrange: () => {
          calls.push(1);
          return Promise.resolve({
            ok: false,
            code: "rate_limited",
            retryAfterSeconds: 90,
          });
        },
      },
    );
    const user = userEvent.setup();
    await user.click(
      inSidebar().getByRole("button", { name: "Nach Vorgabe bestücken" }),
    );
    await user.click(
      await inSidebar().findByRole("button", { name: "Nochmal versuchen" }),
    );
    expect(calls).toHaveLength(2);
  });
});

describe("step 2 on a touch screen", () => {
  it("leaves the pointer of the sketch to the drag, not to scrolling", async () => {
    await mountStep2({ fixtures: [rail()] });
    expect(screen.getByTestId("region").className).toContain("touch-none");
  });
});
