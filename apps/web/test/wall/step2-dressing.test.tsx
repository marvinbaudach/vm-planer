import { createFixture, placeProduct } from "@vm-planner/wall";
import { cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addByDraft,
  inMain,
  inSidebar,
  mountStep2,
  type Step2,
} from "./step2-mount.tsx";
import { COLLECTION } from "./test-collection.ts";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-dressing";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const DRESS_HINT =
  "Puppe anziehen: Teil aus der Kollektion auf Oberteil oder Unterteil ziehen – oder antippen.";
/** A top, for Oberteil, and a second top; and the trousers, which only Unterteil takes. */
const [FIRST, SECOND] = COLLECTION.filter(
  ({ category }) => category !== "trousers",
);
const TROUSERS = COLLECTION.find(({ category }) => category === "trousers");

const collectionItem = (name: string): HTMLElement =>
  within(
    inSidebar().getByRole("list", { name: "Kollektion · BOSS" }),
  ).getByRole("button", { name: new RegExp(name) });

const slots = (step2: Step2): readonly (string | null)[] =>
  step2.store
    .getState()
    .project.fixtures[0]?.slots.map((slot) => slot?.productId ?? null) ?? [];

const footer = (): HTMLElement => {
  const element = document.querySelector("footer");
  if (element === null) {
    throw new Error("no footer");
  }
  return element;
};

describe("dressing a new mannequin", () => {
  it("fills Oberteil, then Unterteil, with one click each, and says how", async () => {
    if (FIRST === undefined || TROUSERS === undefined) {
      throw new Error("the collection has no top and no trousers");
    }
    const user = userEvent.setup();
    const step2 = await mountStep2({ fixtures: [] });
    await addByDraft(user, "Schaufensterpuppe");
    expect(step2.store.getState().selection?.slotIndex).toBe(0);
    expect(inMain().getByText(DRESS_HINT)).toBeTruthy();
    // The mannequin is an added fixture: «Weiter» is open (the empty setup can be rendered) and
    // says what it is for, and the footer tells that the figure is bare.
    expect(footer().textContent).toContain(
      "1 Schaufensterpuppe ist noch unbekleidet.",
    );
    expect(footer().textContent).toContain("Weiter: Aufbau rendern");
    // The hint's live region stays mounted: only its text goes away.
    const status = within(footer()).getByRole("status");

    await user.click(collectionItem(FIRST.name));
    expect(slots(step2)).toEqual([FIRST.id, null, null]);
    expect(step2.store.getState().selection?.slotIndex).toBe(1);
    expect(inMain().getByText(DRESS_HINT)).toBeTruthy();
    expect(footer().textContent).not.toContain("unbekleidet");
    expect(within(footer()).getByRole("status")).toBe(status);
    expect(status.textContent).toBe("");

    await user.click(collectionItem(TROUSERS.name));
    expect(slots(step2)).toEqual([FIRST.id, TROUSERS.id, null]);
    // Both are filled: nothing moves on.
    expect(step2.store.getState().selection?.slotIndex).toBe(1);
    expect(inMain().queryByText(DRESS_HINT)).toBeNull();
  });

  it("tells about the undressed mannequin once «Weiter» is open", async () => {
    await mountStep2({
      fixtures: [
        placeProduct(
          createFixture({
            id: "r",
            type: "rail",
            origin: "added",
            x: 0.1,
            width: 0.3,
          }),
          0,
          "boss-suede-jacket",
        ),
        createFixture({
          id: "m",
          type: "mannequin",
          origin: "added",
          x: 0.6,
          width: 0.1,
        }),
      ],
    });
    expect(footer().textContent).toContain(
      "1 Schaufensterpuppe ist noch unbekleidet.",
    );
  });

  it("moves on to Oberteil when Unterteil was dressed first", async () => {
    if (TROUSERS === undefined) {
      throw new Error("the collection has no trousers");
    }
    const user = userEvent.setup();
    const step2 = await mountStep2({ fixtures: [] });
    await addByDraft(user, "Schaufensterpuppe");
    await user.click(
      inMain().getByRole("button", {
        name: "Schaufensterpuppe, Unterteil: leer",
      }),
    );
    await user.click(collectionItem(TROUSERS.name));
    expect(slots(step2)).toEqual([null, TROUSERS.id, null]);
    expect(step2.store.getState().selection?.slotIndex).toBe(0);
  });

  it("does not put trousers on Oberteil or a top on Unterteil", async () => {
    if (FIRST === undefined || TROUSERS === undefined) {
      throw new Error("the collection has no top and no trousers");
    }
    const user = userEvent.setup();
    const step2 = await mountStep2({ fixtures: [] });
    await addByDraft(user, "Schaufensterpuppe");
    // Oberteil is selected: trousers change nothing.
    await user.click(collectionItem(TROUSERS.name));
    expect(slots(step2)).toEqual([null, null, null]);
    expect(step2.store.getState().selection?.slotIndex).toBe(0);
    await user.click(
      inMain().getByRole("button", {
        name: "Schaufensterpuppe, Unterteil: leer",
      }),
    );
    await user.click(collectionItem(FIRST.name));
    expect(slots(step2)).toEqual([null, null, null]);
    expect(step2.store.getState().selection?.slotIndex).toBe(1);
  });

  it("keeps the slot selected when a placement replaces a product", async () => {
    if (FIRST === undefined || SECOND === undefined) {
      throw new Error("the collection has fewer than two items");
    }
    const user = userEvent.setup();
    const step2 = await mountStep2({ fixtures: [] });
    await addByDraft(user, "Schaufensterpuppe");
    await user.click(collectionItem(FIRST.name));
    expect(step2.store.getState().selection?.slotIndex).toBe(1);
    // Back on Oberteil, which is filled: the other product replaces it and the selection stays.
    await user.click(
      inMain().getByRole("button", {
        name: new RegExp(`^Schaufensterpuppe, Oberteil: ${FIRST.name}`),
      }),
    );
    expect(step2.store.getState().selection?.slotIndex).toBe(0);
    await user.click(collectionItem(SECOND.name));
    expect(slots(step2)).toEqual([SECOND.id, null, null]);
    expect(step2.store.getState().selection?.slotIndex).toBe(0);
  });

  it("moves the selection on to the next empty slot of a rail", async () => {
    if (FIRST === undefined) {
      throw new Error("empty collection");
    }
    const user = userEvent.setup();
    const step2 = await mountStep2({ fixtures: [] });
    await addByDraft(user, "Kleiderstange");
    await user.click(collectionItem(FIRST.name));
    expect(step2.store.getState().selection?.slotIndex).toBe(1);
  });
});

describe("an existing mannequin", () => {
  const detected = createFixture({
    id: "det",
    type: "mannequin",
    origin: "detected",
    x: 0.1,
    width: 0.1,
  });

  it("is told undressed in its tag and the overview, and one click on either selects its slot", async () => {
    if (FIRST === undefined) {
      throw new Error("empty collection");
    }
    const user = userEvent.setup();
    const step2 = await mountStep2({ fixtures: [detected] });
    await user.click(
      inMain().getByRole("button", {
        name: "Schaufensterpuppe · unbekleidet",
      }),
    );
    expect(step2.store.getState().selection).toEqual({
      fixtureId: "det",
      slotIndex: 0,
    });
    await user.click(collectionItem(FIRST.name));
    expect(slots(step2)).toEqual([FIRST.id, null, null]);

    // The overview lists a mannequin only while it wears nothing.
    expect(
      inSidebar().queryByText("Schaufensterpuppe · noch unbekleidet"),
    ).toBeNull();
  });

  it("lists an undressed mannequin in the overview with a click that selects it", async () => {
    const user = userEvent.setup();
    const step2 = await mountStep2({ fixtures: [detected] });
    await user.click(
      inSidebar().getByRole("button", {
        name: /Schaufensterpuppe · noch unbekleidet/,
      }),
    );
    expect(step2.store.getState().selection).toEqual({
      fixtureId: "det",
      slotIndex: 0,
    });
  });

  it("counts several undressed mannequins in the footer, and stays enabled", async () => {
    const user = userEvent.setup();
    await mountStep2({
      fixtures: [
        detected,
        { ...detected, id: "det2", x: 0.5 },
        placeProduct(
          createFixture({
            id: "rail",
            type: "rail",
            origin: "added",
            x: 0.7,
            width: 0.2,
          }),
          0,
          FIRST?.id ?? "",
        ),
      ],
    });
    expect(footer().textContent).toContain(
      "2 Schaufensterpuppen sind noch unbekleidet.",
    );
    expect(
      within(footer()).getByRole<HTMLButtonElement>("button", {
        name: "Weiter: Rendern",
      }).disabled,
    ).toBe(false);
    await user.click(
      inSidebar().getAllByRole("button", {
        name: /Schaufensterpuppe · noch unbekleidet/,
      })[0] as HTMLElement,
    );
  });
});
