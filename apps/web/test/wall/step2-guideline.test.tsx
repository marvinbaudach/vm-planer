import { createFixture, type Fixture, type Proposal } from "@vm-planner/wall";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ApiResult } from "../../src/wall/api.ts";
import { deferred } from "./fake-api.ts";
import { inMain, inSidebar, mountStep2 } from "./step2-mount.tsx";
import { EXAMPLE_GUIDELINE } from "./test-collection.ts";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-guideline";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const user = (): ReturnType<typeof userEvent.setup> => userEvent.setup();

const RAIL_REASON = "Der Veloursjacke Malbano führt die Stange an.";

const PROPOSAL: Proposal = {
  placements: [
    {
      fixtureId: "det-rail",
      slotIndex: 0,
      productId: "boss-suede-jacket",
      display: "hanging_front",
      quantity: 3,
      reason: RAIL_REASON,
    },
    {
      fixtureId: "det-rail",
      slotIndex: 1,
      productId: "boss-suit-trousers",
      display: "hanging_side",
      quantity: 3,
      reason: "Der Blazer hängt seitlich daneben.",
    },
  ],
  notes: ["Kein Regal vorhanden.", "Strick liegt auf dem Tisch."],
};

const answer = (): Promise<ApiResult<Proposal>> =>
  Promise.resolve({ ok: true, value: PROPOSAL });

const rail = (): Fixture =>
  createFixture({
    id: "det-rail",
    type: "rail",
    origin: "detected",
    x: 0.1,
    width: 0.3,
  });

const emptyWall = { fixtures: [rail()] };

const arrangeButton = (): HTMLElement =>
  inSidebar().getByRole("button", {
    name: /Nach Vorgabe bestücken|Die KI bestückt/,
  });

describe("the Markenvorgabe block", () => {
  it("is the second block of step 2, after «Marke»", async () => {
    await mountStep2(emptyWall);
    const headings = inSidebar()
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);
    expect(headings.slice(0, 2)).toEqual(["Marke", "Markenvorgabe"]);
  });

  it("holds the sample in a labelled text area behind a details element", async () => {
    await mountStep2(emptyWall);
    expect(inSidebar().getByText("Vorgabe lesen und ändern")).toBeTruthy();
    const text = inSidebar().getByLabelText("Text der Vorgabe");
    expect(text).toBeInstanceOf(HTMLTextAreaElement);
    expect((text as HTMLTextAreaElement).value).toBe(EXAMPLE_GUIDELINE);
    expect((text as HTMLTextAreaElement).maxLength).toBe(2000);
    expect(text.closest("details")).not.toBeNull();
  });

  it("writes an edit to the store and offers Zurücksetzen only for a changed text", async () => {
    const step2 = await mountStep2(emptyWall);
    expect(
      inSidebar().queryByRole("button", { name: "Zurücksetzen" }),
    ).toBeNull();
    await user().type(
      inSidebar().getByLabelText("Text der Vorgabe"),
      " Mehr Luft.",
    );
    expect(step2.store.getState().guideline).toBe(
      `${EXAMPLE_GUIDELINE} Mehr Luft.`,
    );
    await user().click(
      inSidebar().getByRole("button", { name: "Zurücksetzen" }),
    );
    // The example is not stored: the text follows the brand.
    expect(step2.store.getState().guideline).toBeNull();
    const text = inSidebar().getByLabelText("Text der Vorgabe");
    expect((text as HTMLTextAreaElement).value).toBe(EXAMPLE_GUIDELINE);
    expect(
      inSidebar().queryByRole("button", { name: "Zurücksetzen" }),
    ).toBeNull();
  });

  it("stocks an empty wall without asking", async () => {
    const step2 = await mountStep2(emptyWall, { arrange: answer });
    await user().click(arrangeButton());
    await waitFor(() => {
      expect(step2.world.api.arrangeCalls).toHaveLength(1);
    });
    expect(
      inSidebar().queryByRole("group", { name: "Bestückung ersetzen?" }),
    ).toBeNull();
    await waitFor(() => {
      expect(step2.store.getState().notice).toEqual({
        kind: "arranged",
        count: 2,
      });
    });
  });

  it("asks before it replaces a stocking, and Abbrechen keeps it", async () => {
    const step2 = await mountStep2(undefined, { arrange: answer });
    const before = step2.store.getState().project;
    await user().click(arrangeButton());
    const group = inSidebar().getByRole("group", {
      name: "Bestückung ersetzen?",
    });
    expect(
      within(group).getByRole("button", { name: "Ersetzen" }),
    ).toBeTruthy();
    expect(document.activeElement).toBe(
      within(group).getByRole("button", { name: "Abbrechen" }),
    );
    expect(step2.world.api.arrangeCalls).toHaveLength(0);
    await user().click(
      within(group).getByRole("button", { name: "Abbrechen" }),
    );
    expect(
      inSidebar().queryByRole("group", { name: "Bestückung ersetzen?" }),
    ).toBeNull();
    expect(document.activeElement).toBe(arrangeButton());
    expect(step2.world.api.arrangeCalls).toHaveLength(0);
    expect(step2.store.getState().project).toBe(before);
  });

  it("cancels on Escape and gives the focus back", async () => {
    const step2 = await mountStep2(undefined, { arrange: answer });
    await user().click(arrangeButton());
    await user().keyboard("{Escape}");
    expect(
      inSidebar().queryByRole("group", { name: "Bestückung ersetzen?" }),
    ).toBeNull();
    expect(document.activeElement).toBe(arrangeButton());
    expect(step2.world.api.arrangeCalls).toHaveLength(0);
  });

  it("keeps the selection when Escape cancels the prompt", async () => {
    const step2 = await mountStep2(undefined, { arrange: answer });
    await user().click(
      inMain().getByRole("button", {
        name: "Kleiderstange, Abschnitt 2: Anzugsakko Huge",
      }),
    );
    const selection = step2.store.getState().selection;
    expect(selection).not.toBeNull();
    await user().click(arrangeButton());
    expect(
      inSidebar().getByRole("group", { name: "Bestückung ersetzen?" }),
    ).toBeTruthy();
    await user().keyboard("{Escape}");
    expect(
      inSidebar().queryByRole("group", { name: "Bestückung ersetzen?" }),
    ).toBeNull();
    expect(step2.store.getState().selection).toEqual(selection);
  });

  it("replaces the stocking after Ersetzen", async () => {
    const step2 = await mountStep2(undefined, { arrange: answer });
    await user().click(arrangeButton());
    await user().click(inSidebar().getByRole("button", { name: "Ersetzen" }));
    await waitFor(() => {
      expect(step2.store.getState().project.proposal).toEqual(PROPOSAL);
    });
    expect(step2.world.api.arrangeCalls).toHaveLength(1);
    expect(
      inSidebar().queryByRole("group", { name: "Bestückung ersetzen?" }),
    ).toBeNull();
  });

  it("reads «Die KI bestückt die Wand …» and is disabled while it runs", async () => {
    const pending = deferred<ApiResult<Proposal>>();
    const step2 = await mountStep2(emptyWall, {
      arrange: () => pending.promise,
    });
    await user().click(arrangeButton());
    await waitFor(() => {
      expect(arrangeButton().textContent).toBe("Die KI bestückt die Wand …");
    });
    expect((arrangeButton() as HTMLButtonElement).disabled).toBe(true);
    pending.resolve({ ok: true, value: PROPOSAL });
    await waitFor(() => {
      expect(arrangeButton().textContent).toBe("Nach Vorgabe bestücken");
    });
    expect(step2.world.api.arrangeCalls).toHaveLength(1);
  });

  it("is disabled with a hint when no fixture has slots", async () => {
    await mountStep2({
      fixtures: [
        createFixture({
          id: "cab",
          type: "cabinet",
          origin: "detected",
          x: 0,
          width: 0.1,
        }),
      ],
    });
    expect((arrangeButton() as HTMLButtonElement).disabled).toBe(true);
    expect(
      inSidebar().getByText("Erst ein Möbel mit Plätzen hinzufügen."),
    ).toBeTruthy();
  });

  it("has no hint while a fixture has slots", async () => {
    await mountStep2(emptyWall);
    expect((arrangeButton() as HTMLButtonElement).disabled).toBe(false);
    expect(
      inSidebar().queryByText("Erst ein Möbel mit Plätzen hinzufügen."),
    ).toBeNull();
  });

  it("shows the message of a failure and stays usable", async () => {
    const step2 = await mountStep2(emptyWall, {
      arrange: () => Promise.resolve({ ok: false, code: "model_timeout" }),
    });
    await user().click(arrangeButton());
    expect((await inSidebar().findByRole("alert")).textContent).toContain(
      "Der KI-Dienst hat nicht rechtzeitig geantwortet.",
    );
    expect((arrangeButton() as HTMLButtonElement).disabled).toBe(false);
    expect(
      step2.store
        .getState()
        .project.fixtures[0]?.slots.every((s) => s === null),
    ).toBe(true);
  });

  it("lists the notes of the proposal, and none without notes", async () => {
    await mountStep2(emptyWall, { arrange: answer });
    expect(inSidebar().queryByText("Hinweise der KI")).toBeNull();
    await user().click(arrangeButton());
    await inSidebar().findByText("Hinweise der KI");
    const items = within(
      inSidebar().getByRole("region", { name: "Hinweise der KI" }),
    )
      .getAllByRole("listitem")
      .map((item) => item.textContent);
    expect(items).toEqual([
      "Kein Regal vorhanden.",
      "Strick liegt auf dem Tisch.",
    ]);
  });

  it("shows the notes below the collection and above «Möbel hinzufügen»", async () => {
    await mountStep2(emptyWall, { arrange: answer });
    await user().click(arrangeButton());
    const notes = await inSidebar().findByRole("region", {
      name: "Hinweise der KI",
    });
    const follows = (a: Element, b: Element): boolean =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const collection = inSidebar().getByRole("list", {
      name: /^Kollektion/,
    });
    const add = inSidebar().getByRole("group", { name: "Möbel hinzufügen" });
    expect(follows(collection, notes)).toBe(true);
    expect(follows(notes, add)).toBe(true);
  });

  it("shows no notes heading for a proposal without notes", async () => {
    await mountStep2(emptyWall, {
      arrange: () =>
        Promise.resolve({ ok: true, value: { ...PROPOSAL, notes: [] } }),
    });
    await user().click(arrangeButton());
    await waitFor(() => {
      expect(screen.getByText(RAIL_REASON)).toBeTruthy();
    });
    expect(inSidebar().queryByText("Hinweise der KI")).toBeNull();
  });
});

describe("the reasons", () => {
  const stocked = async (): Promise<Awaited<ReturnType<typeof mountStep2>>> => {
    const step2 = await mountStep2(emptyWall, { arrange: answer });
    await user().click(arrangeButton());
    await inSidebar().findByText(RAIL_REASON);
    return step2;
  };

  it("shows the reason as a third line of the overview row", async () => {
    await stocked();
    const row = inSidebar().getByText(RAIL_REASON).closest("button");
    expect(row?.textContent).toContain(
      "Veloursjacke Malbano · Hängend frontal",
    );
    expect(row?.textContent).toContain("Kleiderstange, Abschnitt 1");
  });

  it("shows «Warum hier» as its own row for the selected slot", async () => {
    const step2 = await stocked();
    act(() => {
      step2.store.getState().select({ fixtureId: "det-rail", slotIndex: 0 });
    });
    const row = inMain().getByText("Warum hier").parentElement;
    expect(row?.textContent).toBe(`Warum hier${RAIL_REASON}`);
    expect(inMain().getByRole("status").textContent).toBe("");
    act(() => {
      step2.store.getState().select({ fixtureId: "det-rail", slotIndex: 2 });
    });
    expect(inMain().queryByText("Warum hier")).toBeNull();
  });

  it("keeps the reason beside a notice", async () => {
    const step2 = await stocked();
    // Straight after the answer the notice is «arranged»; selecting through the store keeps it.
    expect(inMain().getByRole("status").textContent).toContain("bestückt");
    act(() => {
      step2.store.setState({
        selection: { fixtureId: "det-rail", slotIndex: 0 },
      });
    });
    expect(inMain().getByRole("status").textContent).toContain("bestückt");
    expect(inMain().getByText("Warum hier").parentElement?.textContent).toBe(
      `Warum hier${RAIL_REASON}`,
    );
  });

  it("goes from the overview and the status line when the slot is changed by hand", async () => {
    const step2 = await stocked();
    act(() => {
      step2.store.getState().select({ fixtureId: "det-rail", slotIndex: 0 });
      step2.store.getState().setDisplay("det-rail", 0, "hanging_side");
    });
    expect(inSidebar().queryByText(RAIL_REASON)).toBeNull();
    expect(inMain().getByRole("status").textContent).toBe("");
    expect(
      inSidebar().getByText("Der Blazer hängt seitlich daneben."),
    ).toBeTruthy();
  });
});
