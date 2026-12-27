import { createFixture, placeProduct, type Fixture } from "@vm-planner/wall";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { inSidebar, mountStep3 } from "./step3-mount.tsx";

// The sketch needs a canvas and the cleared photo's bytes, which jsdom has not: stand-ins.
vi.mock("../../src/wall/step3/sketch-export.ts", () => ({
  exportSketch: () =>
    Promise.resolve(new Blob(["sketch"], { type: "image/png" })),
}));
vi.mock("../../src/wall/step3/render-inputs.ts", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/wall/step3/render-inputs.ts")
  >()),
  fetchImage: () => Promise.resolve(new Blob(["cleared"])),
}));

// jsdom has no modal dialogs: opening one only sets `open`, closing one removes it and fires `close`.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

afterEach(cleanup);

const GUIDE = "Bestückungsanleitung";

/** The project's own fixtures: not what the version's snapshot holds (a coat on a rail). */
const projectFixtures = (): Fixture[] => {
  const table = createFixture({
    id: "other",
    type: "table",
    origin: "added",
    x: 0.2,
    width: 0.3,
  });
  return [
    {
      ...table,
      slots: table.slots.map((_, index) =>
        index === 0
          ? {
              productId: "boss-suit-trousers",
              display: "folded_stack",
              quantity: 4,
            }
          : null,
      ),
    },
  ];
};

const guideButton = (): HTMLElement =>
  inSidebar().getByRole("button", { name: GUIDE });

describe("placement guide", () => {
  it("is offered only while a version is shown", async () => {
    await mountStep3();
    expect(inSidebar().queryByRole("button", { name: GUIDE })).toBeNull();
    cleanup();
    await mountStep3({}, ["v1"]);
    expect(guideButton()).toBeTruthy();
  });

  it("opens with the snapshot's pieces, not the project's current ones", async () => {
    const user = userEvent.setup();
    await mountStep3({}, ["v1"], { fixtures: projectFixtures() });
    await user.click(guideButton());
    const dialog = screen.getByRole("dialog", { name: GUIDE });
    const sheet = within(dialog);
    expect(sheet.getByRole("heading", { name: GUIDE })).toBeTruthy();
    expect(sheet.getByText(/^25\.11\.2026, \d{2}:\d{2}$/)).toBeTruthy();
    expect(
      sheet.getByText("1 Möbel, 3 Teile · Licht: 3000 K · 60 %"),
    ).toBeTruthy();
    expect(sheet.getByText("1 · Kleiderstange · neu")).toBeTruthy();
    expect(sheet.getAllByText("Veloursjacke Malbano")).toHaveLength(2);
    expect(sheet.getByText("Abschnitt 1")).toBeTruthy();
    expect(sheet.getByText("Hängend frontal")).toBeTruthy();
    expect(sheet.queryByText("Anzughose Huge")).toBeNull();
    expect(await sheet.findByAltText("Render des Aufbaus")).toBeTruthy();
    expect(await sheet.findByAltText("Skizze des Aufbaus")).toBeTruthy();
    expect(
      sheet.getAllByTestId("guide-badge").map((b) => b.textContent),
    ).toEqual(["1"]);
  });

  it("names the pieces of a version rendered with another brand than the active one", async () => {
    const user = userEvent.setup();
    const rail = placeProduct(
      createFixture({
        id: "other-rail",
        type: "rail",
        origin: "added",
        x: 0.1,
        width: 0.28,
      }),
      0,
      "akris-coat",
    );
    await mountStep3(
      {},
      ["v1"],
      { collectionId: "ralphlauren" },
      {
        v1: {
          snapshot: {
            fixtures: [rail],
            light: { kelvin: 3000, intensity: 60 },
          },
        },
      },
    );
    await user.click(guideButton());
    const sheet = within(screen.getByRole("dialog", { name: GUIDE }));
    expect(sheet.getAllByText("Mantel Zelda").length).toBeGreaterThan(0);
    expect(sheet.queryByText("akris-coat")).toBeNull();
  });

  it("prints only once the render and the sketch are there", async () => {
    const user = userEvent.setup();
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    await mountStep3({}, ["v1"]);
    await user.click(guideButton());
    const button = screen.getByRole("button", { name: "Drucken / als PDF" });
    await screen.findByAltText("Skizze des Aufbaus");
    await waitFor(() => {
      expect(button.hasAttribute("disabled")).toBe(false);
    });
    await user.click(button);
    expect(print).toHaveBeenCalledTimes(1);
    print.mockRestore();
  });

  it("closes on its button with the page no longer inert, and on Escape, and hands the focus back", async () => {
    const user = userEvent.setup();
    await mountStep3({}, ["v1"]);
    const trigger = guideButton();
    await user.click(trigger);
    // A modal dialog makes the page inert, and an inert element cannot take the focus: the dialog
    // must be closed by the time the trigger is focused.
    const openAtFocus: number[] = [];
    const focus = trigger.focus.bind(trigger);
    vi.spyOn(trigger, "focus").mockImplementation(() => {
      openAtFocus.push(document.querySelectorAll("dialog[open]").length);
      focus();
    });
    await user.click(screen.getByRole("button", { name: "Schliessen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(openAtFocus).toEqual([0]);
    expect(document.activeElement).toBe(trigger);

    await user.click(trigger);
    openAtFocus.length = 0;
    // Escape closes a modal dialog natively, which fires `close`.
    act(() => {
      screen.getByRole<HTMLDialogElement>("dialog").close();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(openAtFocus).toEqual([0]);
    expect(document.activeElement).toBe(trigger);
  });
});
