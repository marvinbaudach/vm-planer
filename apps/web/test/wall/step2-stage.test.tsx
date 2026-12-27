import {
  EXAMPLE_PROJECT,
  MANNEQUIN_HEAD_SLOT,
  setColumns,
} from "@vm-planner/wall";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exampleOverrides, inMain, mountStep2 } from "./step2-mount.tsx";
import { slotLabel, tagText } from "../../src/wall/step2/labels.ts";
import { PRODUCTS } from "./test-collection.ts";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-test";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const NO_SELECTION =
  "In der Skizze ein Möbel oder einen Platz antippen. Ein Möbel lässt sich an seinem Namen ziehen und an den Griffen in Breite und Höhe ändern.";

/** The pressed buttons of the sketch; the bar's depth buttons are pressed too. */
const pressedInSketch = (): HTMLElement[] =>
  inMain()
    .queryAllByRole("button", { pressed: true })
    .filter((button) => button.closest("[data-fixture],[data-tags]") !== null);

const pressed = (element: HTMLElement): string | null =>
  element.getAttribute("aria-pressed");

const sketchTag = (fixtureId: string): HTMLElement => {
  const tag = document.querySelector<HTMLElement>(
    `[data-fixture-tag="${fixtureId}"] button`,
  );
  if (tag === null) throw new Error(`no tag for ${fixtureId}`);
  return tag;
};

describe("step 2: the sketch", () => {
  it("draws every fixture with its tag and its slots, labelled as the plan says", async () => {
    await mountStep2();
    const main = inMain();
    for (const fixture of EXAMPLE_PROJECT.fixtures) {
      expect(main.getByRole("button", { name: tagText(fixture) })).toBeTruthy();
      fixture.slots.forEach((_, index) => {
        // A mannequin's head is drawn only while a hat is in play, never in the example.
        if (fixture.type === "mannequin" && index === MANNEQUIN_HEAD_SLOT) {
          expect(
            main.queryByRole("button", {
              name: slotLabel(fixture, index, PRODUCTS),
            }),
          ).toBeNull();
          return;
        }
        expect(
          main.getByRole("button", {
            name: slotLabel(fixture, index, PRODUCTS),
          }),
        ).toBeTruthy();
      });
    }
    expect(
      main.getByRole("button", {
        name: "Kleiderstange, Abschnitt 1: Veloursjacke Malbano",
      }),
    ).toBeTruthy();
    expect(
      main.getByRole("button", { name: "Kleiderstange, Abschnitt 4: leer" }),
    ).toBeTruthy();
    expect(
      main.getByRole("button", {
        name: "Regal, Boden 2, Platz 1: Polo-Pullover Lancione",
      }),
    ).toBeTruthy();
    expect(
      main.getByRole("button", {
        name: "Schaufensterpuppe, Unterteil: Hose Kaiton",
      }),
    ).toBeTruthy();
    // Five fixtures, six + four + two + two slots, a cabinet has none.
    expect(document.querySelectorAll("[data-fixture]")).toHaveLength(5);
    expect(
      document.querySelectorAll("[data-fixture] button[data-slot]"),
    ).toHaveLength(14);
  });

  it("draws no body and no piece in the DOM, only slots, handles, the selection frame and tags", async () => {
    const user = userEvent.setup();
    await mountStep2();
    await user.click(
      inMain().getByRole("button", {
        name: "Kleiderstange, Abschnitt 1: Veloursjacke Malbano",
      }),
    );
    for (const fixture of document.querySelectorAll("[data-fixture]")) {
      const stray = Array.from(fixture.children).filter(
        (child) =>
          !child.hasAttribute("data-cell") &&
          !child.hasAttribute("data-handle") &&
          // A table's body is the bare grip to drag it by.
          !child.hasAttribute("data-body") &&
          child.getAttribute("data-testid") !== "selection-frame",
      );
      expect(stray).toHaveLength(0);
    }
    expect(document.querySelector("[data-ware]")).toBeNull();
  });

  it("shows the photo as it is inside the frame: no veil over it, the dim only around it", async () => {
    await mountStep2();
    const layer = document.querySelector('[data-testid="photo-layer"]');
    expect(layer?.querySelector(".bg-paper.opacity-60")).toBeNull();
    expect(document.querySelector('[data-testid="frame-dim"]')).not.toBeNull();
  });

  it("dims everything outside a shaped frame with one even-odd path and outlines the shape", async () => {
    await mountStep2({
      ...exampleOverrides(),
      region: {
        x: 0.2,
        y: 0.1,
        width: 0.5,
        height: 0.6,
        shape: [
          [0.2, 0.1],
          [0.7, 0.1],
          [0.7, 0.7],
          [0.45, 0.4],
          [0.2, 0.7],
        ],
      },
    });
    const path = document.querySelector('[data-testid="frame-dim-path"]');
    expect(path?.getAttribute("fill-rule")).toBe("evenodd");
    const d = path?.getAttribute("d") ?? "";
    // The ground first, then the shape's own points as the hole.
    expect(d).toContain("M0.2 0.1 L0.7 0.1 L0.7 0.7 L0.45 0.4 L0.2 0.7Z");
    expect(d.match(/M/g)).toHaveLength(2);
    // No box-shadow dim for a shape.
    const dim = document.querySelector<HTMLElement>(
      '[data-testid="frame-dim"]',
    );
    expect(dim?.style.boxShadow ?? "").toBe("");
    expect(
      document
        .querySelector('[data-testid="frame-shape"]')
        ?.getAttribute("points"),
    ).toBe("0.2,0.1 0.7,0.1 0.7,0.7 0.45,0.4 0.2,0.7");
  });

  it("keeps the box-shadow dim and draws no shape for a rectangular frame", async () => {
    await mountStep2();
    expect(document.querySelector('[data-testid="frame-dim-path"]')).toBeNull();
    expect(document.querySelector('[data-testid="frame-shape"]')).toBeNull();
    const dim = document.querySelector<HTMLElement>(
      '[data-testid="frame-dim"]',
    );
    expect(dim?.style.boxShadow).not.toBe("");
  });

  it("lays the picture inside the photo's layer, at the frame, and out of the pointer's way", async () => {
    const step2 = await mountStep2();
    const { region } = step2.store.getState().project;
    if (region === null) {
      throw new Error("no frame");
    }
    const picture = document.querySelector<HTMLElement>(
      '[data-testid="sketch-picture"]',
    );
    expect(picture).not.toBeNull();
    expect(picture?.closest('[data-testid="photo-layer"]')).not.toBeNull();
    expect(picture?.getAttribute("aria-hidden")).toBe("true");
    expect(picture?.className).toContain("pointer-events-none");
    expect(parseFloat(picture?.style.left ?? "")).toBeCloseTo(
      region.x * 100,
      3,
    );
    expect(parseFloat(picture?.style.width ?? "")).toBeCloseTo(
      region.width * 100,
      3,
    );
    // Under the interactive sketch and under the light's tint.
    const order = Array.from(
      document.querySelectorAll(
        '[data-testid="sketch-picture"],[data-testid="region"],[data-testid="tint-color"]',
      ),
    ).map((element) => element.getAttribute("data-testid"));
    expect(order).toEqual(["sketch-picture", "region", "tint-color"]);
  });

  it("keeps fixture tags to their names", async () => {
    await mountStep2();
    const main = inMain();
    expect(main.getByText("Kleiderstange")).toBeTruthy();
    expect(main.getByText("Regal")).toBeTruthy();
    expect(main.getByText("Schrank")).toBeTruthy();
    expect(main.getByText("Schaufensterpuppe")).toBeTruthy();
    expect(main.queryByText(/ · vorhanden/)).toBeNull();
  });

  it("dims tags at rest and lifts the one in focus", async () => {
    const user = userEvent.setup();
    await mountStep2();
    const rail = document.querySelector<HTMLElement>(
      '[data-fixture-tag="det-rail"]',
    );
    const shelf = document.querySelector<HTMLElement>(
      '[data-fixture-tag="det-shelf"]',
    );
    if (rail === null || shelf === null) throw new Error("missing fixture tag");
    expect(rail.className).toContain("opacity-70");
    await user.hover(rail.querySelector("button") as HTMLElement);
    expect(rail.className).not.toContain("opacity-70");
    expect(shelf.className).toContain("opacity-45");
  });

  it("names the photo and draws no frame tag in step 2", async () => {
    await mountStep2();
    const main = inMain();
    expect(
      await main.findByRole("img", { name: "Geleertes Foto des Shops" }),
    ).toBeTruthy();
    expect(main.queryByText("Skizze über dem geleerten Foto")).toBeNull();
    expect(main.queryByText("Bereich · geleert")).toBeNull();
  });

  it("selects a fixture by its tag and a slot by its button", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep2();
    const main = inMain();
    const tag = sketchTag("det-rail");
    const slot = main.getByRole("button", {
      name: "Kleiderstange, Abschnitt 2: Anzugsakko Huge",
    });
    expect(pressed(tag)).toBe("false");
    expect(pressed(slot)).toBe("false");

    await user.click(tag);
    expect(pressed(tag)).toBe("true");
    expect(pressed(slot)).toBe("false");
    expect(store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: null,
    });

    await user.click(slot);
    expect(pressed(slot)).toBe("true");
    expect(
      pressed(
        main.getByRole("button", {
          name: "Kleiderstange, Abschnitt 1: Veloursjacke Malbano",
        }),
      ),
    ).toBe("false");
    expect(store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: 1,
    });

    await user.click(sketchTag("det-shelf"));
    expect(pressed(tag)).toBe("false");
    expect(pressed(slot)).toBe("false");
  });

  it("draws a fixture in front above the wall, the selected one above its level", async () => {
    const user = userEvent.setup();
    await mountStep2();
    const z = (id: string): number => {
      const element = document.querySelector<HTMLElement>(
        `[data-fixture="${id}"]`,
      );
      return Number(element?.style.zIndex);
    };
    expect(z("added-mannequin")).toBeGreaterThan(z("det-shelf"));
    await user.click(sketchTag("det-shelf"));
    expect(z("det-shelf")).toBeGreaterThan(z("det-rail"));
    // The selected fixture comes forward even from the wall, so its slots can be reached.
    expect(z("det-shelf")).toBeGreaterThan(z("added-mannequin"));
  });

  it("draws every tag in a layer above the fixtures, so a covered fixture can still be picked", async () => {
    const user = userEvent.setup();
    await mountStep2();
    const tags = document.querySelector("[data-tags]");
    if (!(tags instanceof HTMLElement)) {
      throw new Error("no tag layer");
    }
    const layer = Number(tags.style.zIndex);
    for (const fixture of EXAMPLE_PROJECT.fixtures) {
      const tag = inMain().getByRole("button", { name: tagText(fixture) });
      expect(tags.contains(tag)).toBe(true);
      expect(tag.closest("[data-fixture]")).toBeNull();
      const body = document.querySelector<HTMLElement>(
        `[data-fixture="${fixture.id}"]`,
      );
      expect(layer).toBeGreaterThan(Number(body?.style.zIndex));
    }
    // Even the fixture that is selected stands below the tags.
    const shelfTag = inMain().getByRole("button", {
      name: "Regal",
    });
    await user.click(shelfTag);
    expect(pressed(shelfTag)).toBe("true");
    const shelf = document.querySelector<HTMLElement>(
      '[data-fixture="det-shelf"]',
    );
    expect(layer).toBeGreaterThan(Number(shelf?.style.zIndex));
  });

  it("clears the selection on Escape", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep2();
    const slot = inMain().getByRole("button", {
      name: "Kleiderstange, Abschnitt 2: Anzugsakko Huge",
    });
    await user.click(slot);
    expect(store.getState().selection).not.toBeNull();

    await user.keyboard("{Escape}");

    expect(store.getState().selection).toBeNull();
    expect(inMain().getByText(NO_SELECTION)).toBeTruthy();
    expect(pressedInSketch()).toHaveLength(0);
  });

  it("keeps the selection when Escape ends an input method's composition", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep2();
    await user.click(
      inMain().getByRole("button", {
        name: "Kleiderstange, Abschnitt 2: Anzugsakko Huge",
      }),
    );
    fireEvent.keyDown(window, { key: "Escape", isComposing: true });
    expect(store.getState().selection).not.toBeNull();
  });

  it("moves the focus to the main area when Escape clears the selection from the bar", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep2();
    await user.click(sketchTag("det-rail"));
    const control = inMain().getByRole("button", {
      name: "Nach links schieben",
    });
    act(() => {
      control.focus();
    });
    expect(document.activeElement).toBe(control);

    await user.keyboard("{Escape}");

    expect(store.getState().selection).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("main"));
  });

  it("leaves the focus on a slot when Escape clears the selection from it", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep2();
    const slot = inMain().getByRole("button", {
      name: "Kleiderstange, Abschnitt 2: Anzugsakko Huge",
    });
    await user.click(slot);
    expect(document.activeElement).toBe(slot);

    await user.keyboard("{Escape}");

    expect(store.getState().selection).toBeNull();
    expect(document.activeElement).toBe(slot);
  });

  it("shows no selection once its fixture has left the project", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep2();
    const slot = inMain().getByRole("button", {
      name: "Kleiderstange, Abschnitt 2: Anzugsakko Huge",
    });
    await user.click(slot);
    expect(pressed(slot)).toBe("true");
    expect(inMain().queryByText(NO_SELECTION)).toBeNull();

    // Back to step 1, un-keep the rail, clear again and return: the store keeps the selection.
    await act(async () => {
      const wall = store.getState();
      wall.resetCleared();
      wall.toggleKeep("det-rail", false);
      await wall.clearRegion();
      wall.goToStep(2);
    });

    expect(store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: 1,
    });
    expect(
      inMain().queryByRole("button", { name: /^Kleiderstange/ }),
    ).toBeNull();
    expect(inMain().getByText(NO_SELECTION)).toBeTruthy();
    expect(pressedInSketch()).toHaveLength(0);
  });

  it("guards the fixture-alone fallback of resolveSelection for a state no action produces today", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep2();
    const lastSlot = inMain().getByRole("button", {
      name: "Kleiderstange, Abschnitt 4: leer",
    });
    await user.click(lastSlot);
    expect(pressed(lastSlot)).toBe("true");
    expect(inMain().getByText("Abschnitt 4")).toBeTruthy();

    // No action reaches this: setFixtureColumns resets the selection itself. The state is written
    // past the actions (two columns instead of four, selection kept) to pin the defensive
    // fallback of resolveSelection.
    act(() => {
      const { project } = store.getState();
      store.setState({
        project: {
          ...project,
          fixtures: project.fixtures.map((fixture) =>
            fixture.id === "det-rail"
              ? setColumns(fixture, 2, "left")
              : fixture,
          ),
        },
      });
    });

    expect(store.getState().selection).toEqual({
      fixtureId: "det-rail",
      slotIndex: 3,
    });
    expect(pressed(sketchTag("det-rail"))).toBe("true");
    expect(pressedInSketch()).toHaveLength(1);
    expect(inMain().queryByText("Abschnitt 4")).toBeNull();
    expect(
      inMain().getByRole("button", { name: "Nach links schieben" }),
    ).toBeTruthy();
  });
});
