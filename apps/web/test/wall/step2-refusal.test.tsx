import { createFixture, type Fixture } from "@vm-planner/wall";
import { cleanup, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDataTransfer } from "./data-transfer.ts";
import { inMain, inSidebar, mountStep2, type Step2 } from "./step2-mount.tsx";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-refusal";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const TOP = "Schaufensterpuppe, Oberteil: leer";
const BOTTOM_WITH_TROUSERS = "Schaufensterpuppe, Unterteil: Hose Kaiton";
const BOTTOM = "Schaufensterpuppe, Unterteil: leer";

/** A mannequin in the demo wall: its top empty, its bottom in trousers. */
const mannequin = (bottom: Fixture["slots"][number]): Fixture => ({
  ...createFixture({
    id: "m",
    type: "mannequin",
    origin: "added",
    x: 0.5,
    width: 0.1,
  }),
  slots: [null, bottom, null],
});

const TROUSERS = {
  productId: "boss-trousers",
  display: "worn",
  quantity: 1,
} as const;

const mount = (bottom: Fixture["slots"][number]): Promise<Step2> =>
  mountStep2({ fixtures: [mannequin(bottom)] });

const status = (): HTMLElement => inMain().getByRole("status");

const slots = (step2: Step2): readonly (string | null)[] =>
  step2.store
    .getState()
    .project.fixtures[0]?.slots.map((slot) => slot?.productId ?? null) ?? [];

/** Drags a product card of the collection and drops it on a slot, as a browser does. */
function dropProduct(productName: RegExp, slot: string): void {
  const dataTransfer = createDataTransfer();
  const card = within(
    inSidebar().getByRole("list", { name: "Kollektion · BOSS" }),
  ).getByRole("button", { name: productName });
  fireEvent.dragStart(card, { dataTransfer });
  fireEvent.drop(inMain().getByRole("button", { name: slot }), {
    dataTransfer,
  });
}

describe("step 2: a drop that the slot rule refuses", () => {
  it("says why trousers do not go on Oberteil, and changes nothing", async () => {
    const step2 = await mount(null);
    expect(status().textContent).toBe("");
    dropProduct(/Hose Kaiton/, TOP);
    expect(status().textContent).toBe(
      "Hose Kaiton passt nicht auf den Platz für ein Oberteil.",
    );
    expect(slots(step2)).toEqual([null, null, null]);
  });

  it("shows a refusal in the warning colour, clamped to three lines, other notices not", async () => {
    await mount(null);
    expect(status().className).toContain("line-clamp-3");
    expect(status().className).not.toContain("text-warn");
    dropProduct(/Hose Kaiton/, TOP);
    expect(status().className).toContain("text-warn");
    expect(status().getAttribute("title")).toBe(status().textContent);
  });

  it("says why a top does not go on Unterteil", async () => {
    const step2 = await mount(null);
    dropProduct(/Veloursjacke Malbano/, BOTTOM);
    expect(status().textContent).toBe(
      "Veloursjacke Malbano passt nicht auf den Platz für ein Unterteil.",
    );
    expect(slots(step2)).toEqual([null, null, null]);
  });

  it("says why a garment dragged from one mannequin slot to the other does not fit", async () => {
    const step2 = await mount(TROUSERS);
    const dataTransfer = createDataTransfer();
    const source = inMain().getByRole("button", { name: BOTTOM_WITH_TROUSERS });
    fireEvent.dragStart(source, { dataTransfer });
    fireEvent.drop(inMain().getByRole("button", { name: TOP }), {
      dataTransfer,
    });
    expect(status().textContent).toBe(
      "Hose Kaiton passt nicht auf den Platz für ein Oberteil.",
    );
    expect(slots(step2)).toEqual([null, "boss-trousers", null]);
  });

  it("stays quiet when the slot takes the piece", async () => {
    const step2 = await mount(null);
    dropProduct(/Veloursjacke Malbano/, TOP);
    expect(slots(step2)).toEqual(["boss-suede-jacket", null, null]);
    expect(status().textContent).toBe("");
  });

  it("goes away with the next action", async () => {
    await mount(null);
    dropProduct(/Hose Kaiton/, TOP);
    expect(status().textContent).not.toBe("");
    await userEvent
      .setup()
      .click(inMain().getByRole("button", { name: BOTTOM }));
    expect(status().textContent).toBe("");
  });

  it("goes away with a click on the slot that is already selected", async () => {
    await mount(null);
    const user = userEvent.setup();
    await user.click(inMain().getByRole("button", { name: BOTTOM }));
    dropProduct(/Hose Kaiton/, TOP);
    expect(status().textContent).not.toBe("");
    await user.click(inMain().getByRole("button", { name: BOTTOM }));
    expect(status().textContent).toBe("");
  });
});

const card = (productName: RegExp): HTMLElement =>
  within(
    inSidebar().getByRole("list", { name: "Kollektion · BOSS" }),
  ).getByRole("button", { name: productName });

describe("step 2: an unfitting slot during a drag", () => {
  it("dims the slots that would refuse the piece, and still takes the drop", async () => {
    const step2 = await mount(null);
    const top = inMain().getByRole("button", { name: TOP });
    const bottom = inMain().getByRole("button", { name: BOTTOM });
    expect(top.hasAttribute("data-unfit")).toBe(false);

    const dataTransfer = createDataTransfer();
    fireEvent.dragStart(card(/Hose Kaiton/), { dataTransfer });
    expect(top.hasAttribute("data-unfit")).toBe(true);
    expect(top.className).toContain("opacity-40");
    expect(bottom.hasAttribute("data-unfit")).toBe(false);
    expect(bottom.className).not.toContain("opacity-40");

    // The slot accepts the drag (the event is cancelled), so the drop reaches it.
    expect(fireEvent.dragOver(top, { dataTransfer })).toBe(false);
    fireEvent.drop(top, { dataTransfer });
    expect(status().textContent).toBe(
      "Hose Kaiton passt nicht auf den Platz für ein Oberteil.",
    );
    expect(slots(step2)).toEqual([null, null, null]);

    fireEvent.dragEnd(card(/Hose Kaiton/), { dataTransfer });
    expect(top.hasAttribute("data-unfit")).toBe(false);
  });

  it("dims nothing for a hover, and nothing on a rail", async () => {
    await mount(null);
    await userEvent.setup().hover(card(/Hose Kaiton/));
    expect(document.querySelector("[data-unfit]")).toBeNull();
  });
});

describe("step 2: the refusing slot flashes", () => {
  it("rings the refusing slot, again with every refusal and gone with the notice", async () => {
    await mount(null);
    expect(document.querySelector("[data-refused]")).toBeNull();
    dropProduct(/Hose Kaiton/, TOP);
    const first = document.querySelector("[data-refused]");
    expect(first).not.toBeNull();
    expect(first?.closest("[data-slot]")?.getAttribute("aria-label")).toBe(TOP);
    expect(first?.className).toContain("animate-refuse");

    // The same refusal twice in a row starts the ring again.
    dropProduct(/Hose Kaiton/, TOP);
    const second = document.querySelector("[data-refused]");
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);

    await userEvent
      .setup()
      .click(inMain().getByRole("button", { name: BOTTOM }));
    expect(document.querySelector("[data-refused]")).toBeNull();
  });

  it("rings the slot that refuses a garment dragged between slots", async () => {
    await mount(TROUSERS);
    const dataTransfer = createDataTransfer();
    fireEvent.dragStart(
      inMain().getByRole("button", { name: BOTTOM_WITH_TROUSERS }),
      { dataTransfer },
    );
    fireEvent.drop(inMain().getByRole("button", { name: TOP }), {
      dataTransfer,
    });
    expect(
      document
        .querySelector("[data-refused]")
        ?.closest("[data-slot]")
        ?.getAttribute("aria-label"),
    ).toBe(TOP);
  });
});
