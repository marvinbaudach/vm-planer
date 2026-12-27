import {
  COLLECTIONS,
  collectionById,
  createFixture,
  placeProduct,
  type Fixture,
} from "@vm-planner/wall";
import { act, cleanup, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDataTransfer } from "./data-transfer.ts";
import { addByDraft, inMain, inSidebar, mountStep2 } from "./step2-mount.tsx";
import { TEST_COLLECTION } from "./test-collection.ts";
import { TEST_HAT } from "./test-hat.ts";

// The catalogue knows one hat, in Akris's collection: no brand sells one any more.
vi.mock(
  "../../../../packages/wall/src/collections/index.ts",
  async (importOriginal) => {
    const { withTestHat } = await import("./test-hat.ts");
    return withTestHat(await importOriginal());
  },
);

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-brand";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const brands = (): HTMLElement =>
  inSidebar().getByRole("radiogroup", { name: "Marke" });

const radio = (brand: string): HTMLInputElement =>
  within(brands()).getByRole("radio", { name: brand });

/** The garments' cards, then the accessories' under their heading. */
const cards = (brand: string): string[] =>
  [
    inSidebar().getByRole("list", { name: `Kollektion · ${brand}` }),
    inSidebar().getByRole("list", { name: "Accessoires" }),
  ].flatMap((list) =>
    within(list)
      .getAllByRole("button")
      .map((button) => button.textContent),
  );

describe("the block «Marke»", () => {
  it("is the first block of the sidebar: four radio buttons, BOSS chosen, its style line under them", async () => {
    await mountStep2();
    const headings = inSidebar()
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);
    expect(headings[0]).toBe("Marke");
    const radios = within(brands()).getAllByRole("radio");
    expect(radios.map((r) => r.closest("label")?.textContent)).toEqual(
      COLLECTIONS.map(({ brand }) => brand),
    );
    expect(radio("BOSS").checked).toBe(true);
    expect(radio("Akris").checked).toBe(false);
    expect(radio("BOSS").nextElementSibling?.className).toContain(
      "peer-checked:bg-accent",
    );
    expect(inSidebar().getByText(TEST_COLLECTION.style)).toBeTruthy();
  });

  it("shows each brand's products under «Kollektion · <Marke>» when it is chosen", async () => {
    const user = userEvent.setup();
    const step2 = await mountStep2();
    for (const { id, brand, products } of COLLECTIONS) {
      await user.click(radio(brand));
      expect(step2.store.getState().project.collectionId ?? "boss").toBe(id);
      expect(radio(brand).checked).toBe(true);
      expect(cards(brand)).toHaveLength(products.length);
      expect(cards(brand)[0]).toContain(products[0]?.name);
      expect(inSidebar().getByText(collectionById(id).style)).toBeTruthy();
    }
  });

  it("uses each product photo as the enlarged tile ground", async () => {
    const product = TEST_COLLECTION.products[0];
    if (product === undefined) throw new Error("no first collection product");
    await mountStep2();
    const firstCard = within(
      inSidebar().getByRole("list", {
        name: `Kollektion · ${TEST_COLLECTION.brand}`,
      }),
    ).getAllByRole("button")[0];
    const frame = firstCard?.firstElementChild as HTMLElement | null;
    expect(frame?.style.backgroundImage).toBe(`url("${product.imageUrl}")`);
    expect(frame?.style.backgroundSize).toBe("4000% 4000%");
    expect(frame?.style.backgroundPosition).toBe("0px 0px");
  });

  it("empties the places, says so, and one «Rückgängig» brings the brand and the pieces back", async () => {
    const user = userEvent.setup();
    const step2 = await mountStep2();
    await user.click(radio("Akris"));
    expect(inMain().getByRole("status").textContent).toBe(
      "Neue Marke: 8 Plätze geleert. «Rückgängig» holt die Bestückung zurück.",
    );
    await user.click(inMain().getByRole("button", { name: /Rückgängig/ }));
    expect(radio("BOSS").checked).toBe(true);
    expect(
      step2.store
        .getState()
        .project.fixtures.flatMap((f) => f.slots)
        .filter((slot) => slot !== null),
    ).toHaveLength(8);
  });

  it("is inert while the AI stocks the wall", async () => {
    const step2 = await mountStep2();
    expect(radio("Akris").closest("[inert]")).toBeNull();
    act(() => {
      step2.store.setState({ arrangeActivity: { status: "running" } });
    });
    expect(radio("Akris").closest("[inert]")).not.toBeNull();
  });
});

describe("a hat in the collection", () => {
  it("is refused on a rail with its sentence", async () => {
    const user = userEvent.setup();
    await mountStep2();
    await user.click(radio("Akris"));
    const dataTransfer = createDataTransfer();
    const card = within(
      inSidebar().getByRole("list", { name: "Kollektion · Akris" }),
    ).getByRole("button", { name: /Testhut/ });
    fireEvent.dragStart(card, { dataTransfer });
    fireEvent.drop(
      inMain().getByRole("button", {
        name: "Kleiderstange, Abschnitt 1: leer",
      }),
      { dataTransfer },
    );
    expect(inMain().getByRole("status").textContent).toBe(
      "Testhut gehört auf den Kopf einer Puppe.",
    );
  });

  it("goes to a free head with a click, and says there is none when no mannequin has one", async () => {
    const user = userEvent.setup();
    const step2 = await mountStep2();
    await user.click(radio("Akris"));
    const hat = (): HTMLElement =>
      within(
        inSidebar().getByRole("list", { name: "Kollektion · Akris" }),
      ).getByRole("button", { name: /Testhut/ });
    await user.click(hat());
    const mannequin = step2.store
      .getState()
      .project.fixtures.find(({ type }) => type === "mannequin");
    expect(mannequin?.slots[2]?.productId).toBe(TEST_HAT.id);
    expect(
      inMain().getByRole("button", {
        name: "Schaufensterpuppe, Kopf: Testhut",
      }),
    ).toBeTruthy();
    // The click moved the selection on to a free slot: a hat still looks for a head.
    await user.click(hat());
    expect(inMain().getByRole("status").textContent).toBe(
      "Kein freier Kopf für Testhut. Eine Puppe hinzufügen oder ihr den Hut abnehmen.",
    );
  });
});

it("goes to the head of a mannequin that was just added, whose Oberteil is selected", async () => {
  const user = userEvent.setup();
  const step2 = await mountStep2({ fixtures: [] });
  await user.click(radio("Akris"));
  await addByDraft(user, "Schaufensterpuppe");
  expect(step2.store.getState().selection?.slotIndex).toBe(0);
  await user.click(
    within(
      inSidebar().getByRole("list", { name: "Kollektion · Akris" }),
    ).getByRole("button", { name: /Testhut/ }),
  );
  expect(
    step2.store
      .getState()
      .project.fixtures[0]?.slots.map((slot) => slot?.productId ?? null),
  ).toEqual([null, null, TEST_HAT.id]);
});

describe("a piece of another brand that is already placed", () => {
  /** A rail with BOSS's coat and Akris's dress and a mannequin with Akris's hat, under Ralph Lauren. */
  const placed = (): Fixture[] => {
    const rail = createFixture({
      id: "rail",
      type: "rail",
      origin: "added",
      x: 0.1,
      width: 0.3,
    });
    const mannequin = createFixture({
      id: "mannequin",
      type: "mannequin",
      origin: "added",
      x: 0.6,
      width: 0.1,
    });
    return [
      {
        ...rail,
        slots: rail.slots.map((slot, index) =>
          index === 0
            ? {
                productId: "boss-suede-jacket",
                display: "hanging_front",
                quantity: 3,
              }
            : index === 1
              ? {
                  productId: "akris-dress",
                  display: "hanging_front",
                  quantity: 3,
                }
              : slot,
        ),
      },
      {
        ...mannequin,
        slots: mannequin.slots.map((slot, index) =>
          index === 2
            ? { productId: TEST_HAT.id, display: "worn", quantity: 1 }
            : slot,
        ),
      },
    ];
  };

  it("is still named in the overview and on its slot, while the cards offer the active brand only", async () => {
    const user = userEvent.setup();
    await mountStep2({ fixtures: placed(), collectionId: "ralphlauren" });
    const overview = within(
      inSidebar().getByRole("list", { name: "Übersicht" }),
    );
    expect(
      overview.getByText("Veloursjacke Malbano · Hängend frontal (3)"),
    ).toBeTruthy();
    expect(overview.getByText(/^Testhut · /)).toBeTruthy();
    expect(
      inMain().getByRole("button", {
        name: "Schaufensterpuppe, Kopf: Testhut",
      }),
    ).toBeTruthy();
    expect(
      inMain().getByRole("button", {
        name: "Kleiderstange, Abschnitt 1: Veloursjacke Malbano",
      }),
    ).toBeTruthy();
    expect(
      inMain().getByRole("button", {
        name: "Kleiderstange, Abschnitt 2: Midikleid Double-Face",
      }),
    ).toBeTruthy();
    await user.click(
      inMain().getByRole("button", {
        name: "Kleiderstange, Abschnitt 2: Midikleid Double-Face",
      }),
    );
    expect(
      inMain().getAllByText(/Midikleid Double-Face/).length,
    ).toBeGreaterThan(0);
    expect(cards("Ralph Lauren")).toHaveLength(10);
    expect(cards("Ralph Lauren").join(" ")).not.toMatch(
      /Icon Coat|Midikleid|Testhut/,
    );
  });
});

it("drops the ghost of a hovered card whose brand an undo takes away", async () => {
  const user = userEvent.setup();
  await mountStep2({
    fixtures: [
      createFixture({
        id: "rail",
        type: "rail",
        origin: "added",
        x: 0.1,
        width: 0.3,
      }),
    ],
  });
  await user.click(radio("Akris"));
  await user.hover(
    within(
      inSidebar().getByRole("list", { name: "Kollektion · Akris" }),
    ).getByRole("button", { name: /Mantel Zelda/ }),
  );
  expect(document.querySelectorAll('[data-ware="ghost"]')).toHaveLength(1);
  await user.keyboard("{Control>}z{/Control}");
  expect(radio("BOSS").checked).toBe(true);
  expect(document.querySelectorAll('[data-ware="ghost"]')).toHaveLength(0);
});

describe("a mannequin's head with the real rules", () => {
  const mannequin = (id: string, x: number): Fixture =>
    createFixture({ id, type: "mannequin", origin: "added", x, width: 0.1 });

  const headCell = (id: string): Element | null =>
    document.querySelector(`[data-fixture="${id}"] [data-cell="2"]`);

  const card = (brand: string, name: RegExp): HTMLElement =>
    within(
      inSidebar().getByRole("list", { name: `Kollektion · ${brand}` }),
    ).getByRole("button", { name });

  it("is offered while the hat is held and not while a coat is", async () => {
    const user = userEvent.setup();
    await mountStep2({
      fixtures: [mannequin("m", 0.4)],
      collectionId: "akris",
    });
    expect(headCell("m")).toBeNull();
    await user.hover(card("Akris", /Testhut/));
    expect(headCell("m")).not.toBeNull();
    await user.unhover(card("Akris", /Testhut/));
    expect(headCell("m")).toBeNull();
    await user.hover(card("Akris", /Mantel Zelda/));
    expect(headCell("m")).toBeNull();
  });

  it("gets the hat from a click on its card at the first free head, and then shows «Kopf»", async () => {
    const user = userEvent.setup();
    const step2 = await mountStep2({
      fixtures: [
        placeProduct(mannequin("first", 0.1), 2, TEST_HAT.id),
        mannequin("second", 0.4),
        mannequin("third", 0.7),
      ],
      collectionId: "akris",
    });
    await user.click(card("Akris", /Testhut/));
    const heads = step2.store
      .getState()
      .project.fixtures.map(({ slots }) => slots[2]?.productId ?? null);
    expect(heads).toEqual([TEST_HAT.id, TEST_HAT.id, null]);
    // Off the card, the head stays only because it holds the hat.
    await user.unhover(card("Akris", /Testhut/));
    expect(
      headCell("second")
        ?.querySelector("[data-slot]")
        ?.getAttribute("aria-label"),
    ).toBe("Schaufensterpuppe, Kopf: Testhut");
  });

  it("is never there with BOSS and nothing on the head", async () => {
    const user = userEvent.setup();
    await mountStep2({ fixtures: [mannequin("m", 0.4)] });
    for (const bossCard of within(
      inSidebar().getByRole("list", {
        name: `Kollektion · ${TEST_COLLECTION.brand}`,
      }),
    ).getAllByRole("button")) {
      await user.hover(bossCard);
      expect(headCell("m")).toBeNull();
    }
    await user.click(
      inMain().getByRole("button", { name: /Schaufensterpuppe, Oberteil/ }),
    );
    expect(headCell("m")).toBeNull();
  });
});
