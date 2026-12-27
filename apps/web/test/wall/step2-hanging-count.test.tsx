import { createFixture, type Fixture, type Placement } from "@vm-planner/wall";
import { cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { inMain, mountStep2, type Step2 } from "./step2-mount.tsx";

beforeEach(() => {
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.releasePointerCapture = () => undefined;
  URL.createObjectURL = () => "blob:step2-hanging-count";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const hanging = (
  quantity: number,
  display: "hanging_front" | "hanging_side" = "hanging_front",
): Placement => ({ productId: "boss-suede-jacket", display, quantity });

/** A rail with the given sections (it has more sections than these; the rest are empty). */
const rail = (...slots: (Placement | null)[]): Fixture => {
  const base = createFixture({
    id: "r",
    type: "rail",
    origin: "added",
    x: 0.3,
    width: 0.4,
  });
  return {
    ...base,
    slots: base.slots.map((_, index) => slots[index] ?? null),
  };
};

const mount = (...slots: (Placement | null)[]): Promise<Step2> =>
  mountStep2({ detected: [], fixtures: [rail(...slots)] });

const section = (name: RegExp): HTMLElement =>
  inMain().getByRole("button", { name });
const SECTION_1 = /Abschnitt 1:/;
const SECTION_2 = /Abschnitt 2:/;
const railSlots = (step2: Step2): Fixture["slots"] =>
  step2.store.getState().project.fixtures[0]?.slots ?? [];
const onSketch = (name: string): HTMLButtonElement[] =>
  Array.from(
    document.querySelectorAll<HTMLButtonElement>(
      `[data-cell] button[aria-label="${name}"]`,
    ),
  );
const the = (name: string): HTMLButtonElement => {
  const [button] = onSketch(name);
  if (button === undefined) {
    throw new Error(`no ${name} on a section`);
  }
  return button;
};
const counts = (): string[] =>
  Array.from(document.querySelectorAll("[data-stack-count]")).map(
    (element) => element.textContent,
  );

describe("step 2: the count on a hanging section", () => {
  it("shows the number of pieces on every hanging section", async () => {
    await mount(hanging(2), hanging(3, "hanging_side"));
    expect(counts()).toEqual(["×2", "×3"]);
  });

  it("steps from 2 to 6 and back through the store", async () => {
    const user = userEvent.setup();
    const step2 = await mount(hanging(2));
    await user.click(section(SECTION_1));
    for (let quantity = 3; quantity <= 6; quantity += 1) {
      await user.click(the("Ein Teil mehr"));
      expect(railSlots(step2)[0]?.quantity).toBe(quantity);
    }
    expect(counts()).toEqual(["×6"]);
    for (let quantity = 5; quantity >= 2; quantity -= 1) {
      await user.click(the("Ein Teil weniger"));
      expect(railSlots(step2)[0]?.quantity).toBe(quantity);
    }
  });

  it("disables minus at 2 and plus at 6", async () => {
    const user = userEvent.setup();
    await mount(hanging(2), hanging(6, "hanging_side"));
    await user.click(section(SECTION_1));
    expect(the("Ein Teil weniger").disabled).toBe(true);
    expect(the("Ein Teil mehr").disabled).toBe(false);
    await user.click(section(SECTION_2));
    expect(the("Ein Teil mehr").disabled).toBe(true);
    expect(the("Ein Teil weniger").disabled).toBe(false);
  });

  it("reads a hanging section stored with one piece as three", async () => {
    const step2 = await mount(hanging(1));
    expect(railSlots(step2)[0]?.quantity).toBe(3);
    expect(counts()).toEqual(["×3"]);
  });

  it("undoes a step of the badge", async () => {
    const user = userEvent.setup();
    const step2 = await mount(hanging(3));
    await user.click(section(SECTION_1));
    await user.click(the("Ein Teil mehr"));
    expect(railSlots(step2)[0]?.quantity).toBe(4);
    step2.store.getState().undo();
    expect(railSlots(step2)[0]?.quantity).toBe(3);
  });
});
