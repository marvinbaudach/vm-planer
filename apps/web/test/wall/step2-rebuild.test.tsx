import {
  EXAMPLE_PROJECT,
  adoptDetected,
  createProject,
  type DetectedFixture,
  type Fixture,
} from "@vm-planner/wall";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDataTransfer } from "./data-transfer.ts";
import { inMain, inSidebar, mountStep2 } from "./step2-mount.tsx";

const MOST_ACTIONS = 28;
const REGION_PX = 500;

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-rebuild";
  URL.revokeObjectURL = () => undefined;
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.releasePointerCapture = () => undefined;
});

afterEach(cleanup);

/** What the fake detection answers for any photo (a rail and a shelf), both kept. */
const FAKE_DETECTED: readonly DetectedFixture[] = [
  { id: "det-rail", type: "rail", x: 0.08, width: 0.4, keep: true },
  { id: "det-shelf", type: "shelf", x: 0.56, width: 0.3, keep: true },
];

const START = adoptDetected({
  ...createProject("rebuild"),
  detected: [...FAKE_DETECTED],
});

const SEVEN_LINES = [
  "Veloursjacke Malbano · Hängend frontal (3)Kleiderstange, Abschnitt 1",
  "Anzugsakko Huge · Hängend frontal (3)Kleiderstange, Abschnitt 2",
  "Anzughose Huge · Hängend seitlich (3)Kleiderstange, Abschnitt 3",
  "Polo-Pullover Lancione · Gefaltet gestapelt (3)Regal, Boden 2, Platz 1",
  "Hemd Hank · Gefaltet gestapelt (3)Regal, Boden 2, Platz 2",
  "Polo Pallas · AngezogenSchaufensterpuppe, Oberteil",
  "Hose Kaiton · AngezogenSchaufensterpuppe, Unterteil",
];

/** The parts of a fixture that the example layout fixes (not its position or width). */
const shape = ({
  type,
  origin,
  depth,
  columns,
  slots,
}: Fixture): Omit<Fixture, "id" | "x" | "width" | "rows"> => ({
  type,
  origin,
  depth,
  columns,
  slots,
});

const exampleOf = (type: Fixture["type"]): Fixture => {
  const found = EXAMPLE_PROJECT.fixtures.find((f) => f.type === type);
  if (found === undefined) {
    throw new Error(`no ${type} in the example`);
  }
  return found;
};

describe("step 2: rebuilding the example layout", () => {
  it("reaches the prototype's layout in few actions, by click, drop and drag", async () => {
    const step2 = await mountStep2({
      detected: [...FAKE_DETECTED],
      fixtures: START.fixtures,
    });
    const user = userEvent.setup();
    let actions = 0;

    const click = async (element: HTMLElement): Promise<void> => {
      actions += 1;
      await user.click(element);
    };
    const product = (name: string): HTMLElement =>
      within(
        inSidebar().getByRole("list", { name: "Kollektion · BOSS" }),
      ).getByRole("button", { name: new RegExp(name) });
    const slot = (label: string): HTMLElement =>
      inMain().getByRole("button", { name: label });
    const bar = (name: string): HTMLElement =>
      inMain().getByRole("button", { name });
    const drop = (name: string, label: string): void => {
      actions += 1;
      const dataTransfer = createDataTransfer();
      fireEvent.dragStart(product(name), { dataTransfer });
      fireEvent.dragOver(slot(label), { dataTransfer });
      fireEvent.drop(slot(label), { dataTransfer });
    };

    const next = screen.getByRole<HTMLButtonElement>("button", {
      name: "Weiter: Rendern",
    });
    expect(next.disabled).toBe(true);

    // The mannequin: added, its top by click, its bottom by drop, in front of the shelf.
    await click(inSidebar().getByRole("button", { name: "Schaufensterpuppe" }));
    await click(inSidebar().getByRole("button", { name: "Hier absetzen" }));
    await click(product("Polo Pallas"));
    drop("Hose Kaiton", "Schaufensterpuppe, Unterteil: leer");
    // The selection has moved on to the rail; back to the mannequin.
    await click(slot("Schaufensterpuppe, Unterteil: Hose Kaiton"));
    await click(bar("Davor im Raum"));
    const box = screen.getByTestId("region");
    box.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: REGION_PX,
      bottom: REGION_PX,
      width: REGION_PX,
      height: REGION_PX,
      toJSON: () => ({}),
    });
    actions += 1;
    const pointer = (x: number) => ({
      clientX: x,
      clientY: 100,
      button: 0,
      buttons: 1,
      pointerId: 1,
    });
    // The rail and the shelf cover 0.08 to 0.48 and 0.56 to 0.86, so the new mannequin stands
    // after the shelf at 0.86; 100 px of a 500 px region to the left puts it at 0.66.
    fireEvent.pointerDown(bar("Schaufensterpuppe"), pointer(230));
    fireEvent.pointerMove(box, pointer(130));
    fireEvent.pointerUp(box, pointer(130));

    // The rail: three sections, the third seen from the side.
    await click(slot("Kleiderstange, Abschnitt 1: leer"));
    await click(product("Veloursjacke Malbano"));
    await click(slot("Kleiderstange, Abschnitt 2: leer"));
    await click(product("Anzugsakko Huge"));
    drop("Anzughose Huge", "Kleiderstange, Abschnitt 3: leer");
    await click(slot("Kleiderstange, Abschnitt 3: Anzughose Huge"));
    await click(bar("Hängend seitlich"));

    // The shelf: the pullover is dropped as a stack; the shirt joins it as a stack.
    await click(slot("Regal, Boden 2, Platz 1: leer"));
    await click(product("Polo-Pullover Lancione"));
    await click(slot("Regal, Boden 2, Platz 1: Polo-Pullover Lancione"));
    await click(bar("Gefaltet gestapelt"));
    drop("Hemd Hank", "Regal, Boden 2, Platz 2: leer");

    expect(actions).toBeLessThanOrEqual(MOST_ACTIONS);

    const { fixtures } = step2.store.getState().project;
    const built = (type: Fixture["type"]): Fixture => {
      const found = fixtures.find((f) => f.type === type);
      if (found === undefined) {
        throw new Error(`no ${type} built`);
      }
      return found;
    };
    for (const type of ["rail", "shelf", "mannequin"] as const) {
      const example = exampleOf(type);
      if (type === "shelf") {
        const slots = example.slots.map((slot) =>
          slot?.productId === "boss-shirt"
            ? { ...slot, display: "folded_stack" as const, quantity: 3 }
            : slot,
        );
        expect(shape(built(type))).toEqual(shape({ ...example, slots }));
      } else {
        expect(shape(built(type))).toEqual(shape(example));
      }
    }
    expect(built("mannequin").x).toBeCloseTo(0.66);

    const overview = within(
      inSidebar().getByRole("list", { name: "Übersicht" }),
    ).getAllByRole("button");
    expect(overview.map((row) => row.textContent)).toEqual(SEVEN_LINES);
    expect(next.disabled).toBe(false);
  });
});
