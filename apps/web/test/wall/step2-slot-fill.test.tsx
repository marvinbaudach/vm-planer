import { createFixture } from "@vm-planner/wall";
import { cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exampleOverrides, inMain, mountStep2 } from "./step2-mount.tsx";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-slot-fill";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const mannequin = createFixture({
  id: "m",
  type: "mannequin",
  origin: "added",
  x: 0.2,
  width: 0.1,
});

/** The fill classes that hide whatever the picture paints under the slot. */
const opaqueFills = (slot: HTMLElement): string[] =>
  Array.from(slot.classList).filter(
    (name) => name === "bg-paper" || name === "bg-paper-shade",
  );

describe("step 2: an empty slot lets the picture show through", () => {
  it("keeps a mannequin's figure visible, unselected and selected", async () => {
    const overrides = exampleOverrides();
    await mountStep2({
      ...overrides,
      fixtures: [...(overrides.fixtures ?? []), mannequin],
    });
    const top = inMain().getByRole("button", {
      name: "Schaufensterpuppe, Oberteil: leer",
    });
    expect(top.getAttribute("aria-pressed")).toBe("false");
    expect(opaqueFills(top)).toEqual([]);
    expect(top.className).toContain("border-solid");

    await userEvent.click(top);
    expect(top.getAttribute("aria-pressed")).toBe("true");
    expect(opaqueFills(top)).toEqual([]);
    expect(top.className).toContain("bg-paper-shade/");
  });

  it("does the same for a selected empty slot of a rail", async () => {
    await mountStep2();
    const slot = inMain().getByRole("button", {
      name: "Kleiderstange, Abschnitt 4: leer",
    });
    await userEvent.click(slot);
    expect(slot.getAttribute("aria-pressed")).toBe("true");
    expect(opaqueFills(slot)).toEqual([]);
  });
});
