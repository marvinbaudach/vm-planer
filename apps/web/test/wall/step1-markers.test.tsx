import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { DetectedDraft } from "@vm-planner/wall";
import type { ApiResult } from "../../src/wall/api.ts";
import { FAKE_DETECTED, deferred, pngBlob } from "./fake-api.ts";
import {
  at,
  button,
  drawFrame,
  installBrowserStubs,
  mount,
  overlay,
  photoAndFrame,
  photoImage,
  upload,
} from "./step1-mount.tsx";

installBrowserStubs();

const rows = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>("[data-detected]"),
];
const chips = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>("[data-marker]"),
];
const areas = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>("[data-area]"),
];
const guideText = (): string | null | undefined =>
  document.querySelector("[data-guide-instruction]")?.textContent;
const currentStep = (): string | null | undefined =>
  document.querySelector("[data-status=current]")?.textContent;

describe("step 1: the guide in the sidebar", () => {
  it("keeps later sub-steps readable", async () => {
    await photoAndFrame();
    const later = document.querySelector('[data-guide][data-status="later"]');
    expect(later?.className).toContain("opacity-70");
  });

  it("walks from the photo to the clearing and on to step 2", async () => {
    const answer = deferred<ApiResult<Blob>>();
    await photoAndFrame({ clear: () => answer.promise });
    expect(currentStep()).toBe("3 Auswahl");
    expect(guideText()).toBe(
      "Pro Möbel wählen: Behalten oder Entfernen. Dann unten leeren.",
    );
    // A polite live region that stays mounted: only its text changes.
    const sentence = document.querySelector("[data-guide-instruction]");
    expect(sentence?.getAttribute("role")).toBe("status");
    const user = userEvent.setup();
    await user.click(button("Bereich von KI leeren"));
    await waitFor(() => {
      expect(currentStep()).toBe("4 Leeren");
    });
    expect(guideText()).toMatch(/etwa eine Minute/);
    answer.resolve({ ok: true, value: pngBlob("cleared") });
    await screen.findByRole("button", { name: "Geleert" });
    expect(currentStep()).toBeUndefined();
    expect(guideText()).toMatch(/Weiter: Aufbau/);
    expect(document.querySelector("[data-guide-instruction]")).toBe(sentence);
    expect(
      [...document.querySelectorAll("[data-guide]")].every(
        (item) => item.getAttribute("data-status") === "done",
      ),
    ).toBe(true);
  });
});

describe("step 1: the choice and what it says", () => {
  it("summarises the choice in numbers over the buttons and follows the toggle", async () => {
    await photoAndFrame();
    expect(
      screen.getByText("Nur die Ware wird entfernt, alle 2 Möbel bleiben."),
    ).toBeTruthy();
    await userEvent.setup().click(
      within(rows()[0] as HTMLElement).getByRole("button", {
        name: "Entfernen",
      }),
    );
    expect(
      screen.getByText("Ware und 1 Möbel werden entfernt, 1 Möbel bleibt."),
    ).toBeTruthy();
    await userEvent.setup().click(button("Alle entfernen"));
    expect(
      screen.getByText("Ware und alle 2 Möbel werden entfernt."),
    ).toBeTruthy();
  });

  it("sends the choice with the clear call", async () => {
    const world = await photoAndFrame();
    const user = userEvent.setup();
    await user.click(
      within(rows()[0] as HTMLElement).getByRole("button", {
        name: "Entfernen",
      }),
    );
    await user.click(button("Bereich von KI leeren"));
    await screen.findByRole("button", { name: "Geleert" });
    expect(world.api.clearCalls[0]?.detected.map((item) => item.keep)).toEqual([
      false,
      true,
    ]);
  });

  it("explains the original toggle and the reset once cleared, and the reset keeps the choice", async () => {
    await photoAndFrame();
    const user = userEvent.setup();
    await user.click(button("Alle entfernen"));
    await user.click(button("Bereich von KI leeren"));
    await screen.findByRole("button", { name: "Geleert" });
    expect(
      screen.getByText("Zurücksetzen, um die Auswahl zu ändern."),
    ).toBeTruthy();
    expect(screen.getByText(/verwirft nur das geleerte Foto/)).toBeTruthy();
    await user.click(button("Leeren zurücksetzen"));
    expect(rows().map((row) => row.dataset.keep)).toEqual(["false", "false"]);
    expect(chips().map((chip) => chip.dataset.keep)).toEqual([
      "false",
      "false",
    ]);
  });

  it("says when to use 'schon leer' and what it does, before it is clicked", async () => {
    await photoAndFrame();
    expect(
      screen.getByText(/lässt das Foto unverändert, ohne KI/),
    ).toBeTruthy();
  });
});

describe("step 1: the markers on the photo", () => {
  it("draws one area and one chip per entry, kept and removed told apart in words", async () => {
    await photoAndFrame();
    expect(areas()).toHaveLength(2);
    expect(chips().map((chip) => chip.textContent)).toEqual([
      "✓ Kleiderstange · bleibt",
      "✓ Regal · bleibt",
    ]);
    await userEvent.setup().click(
      within(rows()[0] as HTMLElement).getByRole("button", {
        name: "Entfernen",
      }),
    );
    expect(chips().map((chip) => chip.textContent)).toEqual([
      "✕ Kleiderstange · wird entfernt",
      "✓ Regal · bleibt",
    ]);
    expect(
      areas().map(
        (area) => `${area.dataset.area ?? ""}:${area.dataset.keep ?? ""}`,
      ),
    ).toContain(`${rows()[0]?.dataset.detected ?? ""}:false`);
  });

  it("toggles the entry when its chip is clicked, and the list follows", async () => {
    await photoAndFrame();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^Regal · bleibt/ }));
    expect(rows().map((row) => row.dataset.keep)).toEqual(["true", "false"]);
    expect(
      screen.getByText("Ware und 1 Möbel werden entfernt, 1 Möbel bleibt."),
    ).toBeTruthy();
    await user.click(
      screen.getByRole("button", { name: /^Regal · wird entfernt/ }),
    );
    expect(rows().map((row) => row.dataset.keep)).toEqual(["true", "true"]);
  });

  it("does not start a new frame when a chip is pressed and the pointer moves", async () => {
    const world = await photoAndFrame();
    const before = world.api.detectCalls.length;
    const frame = world.store.getState().project.region;
    const box = overlay();
    fireEvent.pointerDown(chips()[0] as HTMLElement, at(300, 200));
    fireEvent.pointerMove(box, at(500, 300));
    fireEvent.pointerUp(box, at(800, 450));
    expect(world.api.detectCalls).toHaveLength(before);
    expect(world.store.getState().project.region).toEqual(frame);
  });

  it("highlights the area of a row that is hovered, and of a hovered chip the row", async () => {
    await photoAndFrame();
    const user = userEvent.setup();
    await user.hover(rows()[1] as HTMLElement);
    expect(
      areas().find((area) => area.dataset.area === rows()[1]?.dataset.detected)
        ?.className,
    ).toContain("bg-accent/25");
    await user.hover(chips()[0] as HTMLElement);
    expect(rows()[0]?.className).toContain("outline-accent");
  });

  it("lights the chip and the area of a row that is hovered or focused, and lets go again", async () => {
    await photoAndFrame();
    const user = userEvent.setup();
    const id = rows()[1]?.dataset.detected;
    const lit = (element: HTMLElement | undefined): boolean =>
      /brightness-110|bg-accent\/25|brightness-150/.test(
        element?.className ?? "",
      );
    const chipOf = (): HTMLElement | undefined =>
      chips().find((chip) => chip.dataset.marker === id);
    const areaOf = (): HTMLElement | undefined =>
      areas().find((area) => area.dataset.area === id);
    expect([lit(chipOf()), lit(areaOf())]).toEqual([false, false]);

    await user.hover(rows()[1] as HTMLElement);
    expect([lit(chipOf()), lit(areaOf())]).toEqual([true, true]);
    expect(lit(chips()[0])).toBe(false);
    await user.unhover(rows()[1] as HTMLElement);
    expect([lit(chipOf()), lit(areaOf())]).toEqual([false, false]);

    // The keyboard does the same: focus on the row's toggle lights it, leaving lets go.
    const toggle = within(rows()[1] as HTMLElement).getAllByRole("button")[0];
    act(() => {
      toggle?.focus();
    });
    expect([lit(chipOf()), lit(areaOf())]).toEqual([true, true]);
    act(() => {
      toggle?.blur();
    });
    expect([lit(chipOf()), lit(areaOf())]).toEqual([false, false]);
  });

  it("shows the legend beside the photo button", async () => {
    await photoAndFrame();
    expect(screen.getByText("bleibt")).toBeTruthy();
    expect(screen.getByText("wird entfernt")).toBeTruthy();
  });

  it("shows them read-only while clearing and not at all once cleared", async () => {
    const answer = deferred<ApiResult<Blob>>();
    await photoAndFrame({ clear: () => answer.promise });
    await userEvent.setup().click(button("Bereich von KI leeren"));
    await screen.findByRole("button", { name: "Leere Bereich …" });
    expect(chips()).toHaveLength(2);
    for (const chip of chips()) {
      expect((chip as HTMLButtonElement).disabled).toBe(true);
    }
    const lockedRows = rows();
    for (const row of lockedRows) {
      const buttons = within(row).getAllByRole<HTMLButtonElement>("button");
      const pressed = buttons.find(
        (item) => item.getAttribute("aria-pressed") === "true",
      );
      const unpressed = buttons.find(
        (item) => item.getAttribute("aria-pressed") === "false",
      );
      expect(pressed?.className).toContain("disabled:opacity-100");
      expect(unpressed?.className).toContain("disabled:opacity-60");
    }
    answer.resolve({ ok: true, value: pngBlob("cleared") });
    await screen.findByRole("button", { name: "Geleert" });
    expect(chips()).toHaveLength(0);
    expect(areas()).toHaveLength(0);
  });

  it("shows none while the detection runs", async () => {
    const answer = deferred<ApiResult<readonly DetectedDraft[]>>();
    mount({ detect: () => answer.promise });
    await upload();
    await waitFor(() => {
      expect(photoImage().src).toMatch(/^blob:/);
    });
    drawFrame();
    await screen.findByText("Erkenne Möbel …");
    expect(chips()).toHaveLength(0);
    answer.resolve({ ok: true, value: FAKE_DETECTED });
    await screen.findByText("Kleiderstange · links");
    expect(chips()).toHaveLength(2);
  });
});
