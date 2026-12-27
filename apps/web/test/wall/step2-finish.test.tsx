import { createFixture, type Fixture } from "@vm-planner/wall";
import { act, cleanup, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addByDraft,
  inMain,
  inSidebar,
  mountStep2,
  type Step2,
} from "./step2-mount.tsx";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-finish";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const user = (): ReturnType<typeof userEvent.setup> => userEvent.setup();

const added = (type: "rail" | "mannequin"): Fixture =>
  createFixture({ id: "added-1", type, origin: "added", x: 0.3, width: 0.3 });

const detected = (): Fixture =>
  createFixture({
    id: "det-1",
    type: "rail",
    origin: "detected",
    x: 0.3,
    width: 0.3,
  });

const radio = (
  scope: ReturnType<typeof inMain>,
  name: string,
): HTMLInputElement => scope.getByRole<HTMLInputElement>("radio", { name });

const selectFixture = (step2: Step2, id: string): void => {
  act(() => {
    step2.store.getState().select({ fixtureId: id, slotIndex: null });
  });
};

const fixtureOf = (step2: Step2, id: string): Fixture | undefined =>
  step2.store.getState().project.fixtures.find((f) => f.id === id);

describe("the colour in the draft's settings", () => {
  it("offers «Farbe» for a rail and puts the chosen finish on the placed fixture", async () => {
    const step2 = await mountStep2({ fixtures: [] });
    await user().click(
      inSidebar().getByRole("button", { name: "Kleiderstange" }),
    );
    const group = inSidebar().getByRole("radiogroup", { name: "Farbe" });
    const choices = within(group).getAllByRole("radio");
    expect(choices.map((c) => c.getAttribute("aria-label"))).toEqual([
      "Ohne Angabe",
      "Schwarz",
      "Weiss",
      "Eiche",
      "Messing",
      "Chrom",
    ]);
    expect(radio(inSidebar(), "Ohne Angabe").checked).toBe(true);
    await user().click(radio(inSidebar(), "Messing"));
    expect(step2.store.getState().draft).toMatchObject({ finish: "brass" });
    expect(radio(inSidebar(), "Messing").checked).toBe(true);
    await user().click(
      inSidebar().getByRole("button", { name: "Hier absetzen" }),
    );
    expect(step2.store.getState().project.fixtures[0]).toMatchObject({
      origin: "added",
      finish: "brass",
    });
  });

  it("takes the finish away with «Ohne Angabe»", async () => {
    const step2 = await mountStep2({ fixtures: [] });
    await user().click(inSidebar().getByRole("button", { name: "Tisch" }));
    await user().click(radio(inSidebar(), "Eiche"));
    await user().click(radio(inSidebar(), "Ohne Angabe"));
    expect(step2.store.getState().draft).not.toHaveProperty("finish");
  });

  it("is not there for a mannequin, and the finish does not follow the switch to one", async () => {
    const step2 = await mountStep2({ fixtures: [] });
    await user().click(inSidebar().getByRole("button", { name: "Regal" }));
    await user().click(radio(inSidebar(), "Chrom"));
    await user().click(
      inSidebar().getByRole("button", { name: "Schaufensterpuppe" }),
    );
    expect(inSidebar().queryByRole("radiogroup", { name: "Farbe" })).toBeNull();
    expect(step2.store.getState().draft).not.toHaveProperty("finish");
  });

  it("adds a fixture with no finish by default", async () => {
    const step2 = await mountStep2({ fixtures: [] });
    await addByDraft(user(), "Tisch");
    expect(step2.store.getState().project.fixtures[0]).not.toHaveProperty(
      "finish",
    );
  });
});

describe("the colour in the bar", () => {
  it("sets, changes and takes away the finish of an added rail, selection kept", async () => {
    const step2 = await mountStep2({ fixtures: [added("rail")] });
    selectFixture(step2, "added-1");
    await user().click(radio(inMain(), "Messing"));
    expect(fixtureOf(step2, "added-1")?.finish).toBe("brass");
    await user().click(radio(inMain(), "Eiche"));
    expect(fixtureOf(step2, "added-1")?.finish).toBe("oak");
    await user().click(radio(inMain(), "Ohne Angabe"));
    expect(fixtureOf(step2, "added-1")).not.toHaveProperty("finish");
    expect(step2.store.getState().selection?.fixtureId).toBe("added-1");
  });

  it("has no «Farbe» for a fixture from the photo or an added mannequin", async () => {
    selectFixture(await mountStep2({ fixtures: [detected()] }), "det-1");
    expect(inMain().queryByRole("radiogroup", { name: "Farbe" })).toBeNull();
    cleanup();
    selectFixture(
      await mountStep2({ fixtures: [added("mannequin")] }),
      "added-1",
    );
    expect(inMain().queryByRole("radiogroup", { name: "Farbe" })).toBeNull();
  });

  it("takes the colour back and again with Ctrl+Z and Ctrl+Shift+Z while its radio has the focus", async () => {
    const step2 = await mountStep2({ fixtures: [added("rail")] });
    selectFixture(step2, "added-1");
    await user().click(radio(inMain(), "Messing"));
    expect(document.activeElement).toBe(radio(inMain(), "Messing"));
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "z",
      ctrlKey: true,
    });
    expect(fixtureOf(step2, "added-1")).not.toHaveProperty("finish");
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Z",
      ctrlKey: true,
      shiftKey: true,
    });
    expect(fixtureOf(step2, "added-1")?.finish).toBe("brass");
  });

  it("leaves the arrows to the focused radio, so the fixture does not move", async () => {
    const step2 = await mountStep2({ fixtures: [added("rail")] });
    selectFixture(step2, "added-1");
    await user().click(radio(inMain(), "Messing"));
    const x = fixtureOf(step2, "added-1")?.x;
    fireEvent.keyDown(radio(inMain(), "Messing"), { key: "ArrowRight" });
    fireEvent.keyDown(radio(inMain(), "Messing"), { key: "Delete" });
    expect(fixtureOf(step2, "added-1")?.x).toBe(x);
    expect(fixtureOf(step2, "added-1")).toBeDefined();
  });
});
