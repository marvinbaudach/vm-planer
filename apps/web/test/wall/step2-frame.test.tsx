import { act, cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { inMain, mountStep2 } from "./step2-mount.tsx";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-frame";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const frames = (): HTMLElement[] => screen.queryAllByTestId("selection-frame");

const tag = (fixtureId: string): HTMLElement => {
  const found = document.querySelector<HTMLElement>(
    `[data-fixture-tag="${fixtureId}"] button`,
  );
  if (found === null) throw new Error(`no tag for ${fixtureId}`);
  return found;
};

const frameOf = (fixtureId: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(
    `[data-fixture="${fixtureId}"] [data-testid="selection-frame"]`,
  );

describe("step 2: the frame of the selected fixture", () => {
  it("is on the selected fixture only: an accent frame with a dark hairline outside, once", async () => {
    await mountStep2();
    expect(frames()).toHaveLength(0);
    await userEvent.setup().click(tag("det-rail"));
    expect(frames()).toHaveLength(1);
    const frame = frameOf("det-rail");
    expect(frame?.className).toContain("border-2");
    expect(frame?.className).toContain("border-accent");
    expect(frame?.className).toContain(
      "shadow-[0_0_0_1px_var(--color-sketch)]",
    );
    expect(frame?.className).toContain("animate-select-pulse");
    expect(frame?.getAttribute("aria-hidden")).toBe("true");
  });

  it("belongs to the fixture of a selected slot too, and stays put while another slot of it is picked", async () => {
    const step2 = await mountStep2();
    const user = userEvent.setup();
    await user.click(
      inMain().getByRole("button", {
        name: "Kleiderstange, Abschnitt 4: leer",
      }),
    );
    const first = frameOf("det-rail");
    expect(first).not.toBeNull();
    act(() => {
      step2.store.getState().select({ fixtureId: "det-rail", slotIndex: 3 });
    });
    await user.click(
      inMain().getByRole("button", {
        name: "Kleiderstange, Abschnitt 1: Veloursjacke Malbano",
      }),
    );
    // The same element: no second pulse for a fixture that stays the selection.
    expect(frameOf("det-rail")).toBe(first);
  });

  it("moves to the next fixture that becomes the selection and starts again when a fixture is picked again", async () => {
    const step2 = await mountStep2();
    const user = userEvent.setup();
    await user.click(tag("det-rail"));
    const first = frameOf("det-rail");
    await user.click(tag("det-shelf"));
    expect(frameOf("det-rail")).toBeNull();
    expect(frames()).toHaveLength(1);
    act(() => {
      step2.store.getState().select(null);
    });
    expect(frames()).toHaveLength(0);
    await user.click(tag("det-rail"));
    expect(frameOf("det-rail")).not.toBe(first);
  });

  it("pulses on a newly placed fixture", async () => {
    const step2 = await mountStep2({ fixtures: [] });
    act(() => {
      step2.store.getState().startDraft("table");
      step2.store.getState().placeDraft();
    });
    expect(frames()).toHaveLength(1);
  });
});

describe("the pulse in the stylesheet", () => {
  const css = readFileSync(
    resolve(import.meta.dirname, "../../src/wall/styles.css"),
    "utf8",
  );

  it("is a keyframe animation of the box-shadow, defined once", () => {
    expect(css).toContain("--animate-select-pulse: select-pulse");
    expect(css).toMatch(/@keyframes select-pulse\s*\{[^@]*box-shadow/);
  });

  it("is silenced with every other animation by prefers-reduced-motion", () => {
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*animation: none !important/,
    );
  });
});
