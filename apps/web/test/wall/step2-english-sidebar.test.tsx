import {
  collectionById,
  collectionText,
  createFixture,
  type Fixture,
  type Proposal,
} from "@vm-planner/wall";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ApiResult } from "../../src/wall/api.ts";
import { inEnglish } from "./english.ts";
import { germanIn } from "./no-german.ts";
import { deferred } from "./fake-api.ts";
import { inMain, inSidebar, mountStep2 } from "./step2-mount.tsx";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-english-sidebar";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

inEnglish();

const user = (): ReturnType<typeof userEvent.setup> => userEvent.setup();

const BOSS = collectionById("boss");
const BOSS_EN = collectionText(BOSS, "en");

const rail = (): Fixture =>
  createFixture({
    id: "det-rail",
    type: "rail",
    origin: "detected",
    x: 0.1,
    width: 0.3,
  });

/** The AI's answer in English, as a page in English receives it. */
const PROPOSAL: Proposal = {
  placements: [
    {
      fixtureId: "det-rail",
      slotIndex: 0,
      productId: "boss-suede-jacket",
      display: "hanging_front",
      quantity: 3,
      reason: "The suede jacket leads the rail, as the guideline asks.",
    },
    {
      fixtureId: "det-rail",
      slotIndex: 1,
      productId: "boss-suit-trousers",
      display: "hanging_side",
      quantity: 3,
      reason: "Experience: the trousers hang beside the jacket.",
    },
  ],
  notes: ["No shelf at this wall.", "The knitwear lies on the table."],
};

const answer = (): Promise<ApiResult<Proposal>> =>
  Promise.resolve({ ok: true, value: PROPOSAL });

const arrangeButton = (): HTMLElement =>
  inSidebar().getByRole("button", {
    name: /Stock by guideline|The AI is stocking/,
  });

describe("the sidebar of step 2 in English", () => {
  it("has no German anywhere in the sidebar, the stage or the bar", async () => {
    await mountStep2();
    expect(germanIn(screen.getByRole("complementary"))).toEqual([]);
    expect(germanIn(screen.getByRole("main"))).toEqual([]);
  });

  it("names the blocks in the order of the page", async () => {
    await mountStep2();
    const headings = inSidebar()
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);
    expect(headings.slice(0, 3)).toEqual([
      "Brand",
      "Brand guideline",
      "Collection · BOSS",
    ]);
    expect(headings.slice(3, 5)).toEqual(["Add fixtures", expect.any(String)]);
    expect(headings[4]).toMatch(/^Light/);
    expect(headings.slice(5)).toEqual(["Wordmark", "Overview"]);
    expect(
      inSidebar().getByRole("button", { name: "Reset the layout" }),
    ).toBeTruthy();
  });

  it("says the brand's style line in English", async () => {
    await mountStep2();
    expect(inSidebar().getByText(BOSS_EN.style)).toBeTruthy();
    expect(BOSS_EN.style).not.toBe(BOSS.style);
  });

  it("shows the collection with English names, colours and fabrics", async () => {
    await mountStep2();
    const list = inSidebar().getByRole("list", {
      name: "Collection · BOSS",
    });
    const first = BOSS.products[0];
    expect(first?.en).toBeDefined();
    const tile = within(list).getAllByRole("button")[0];
    for (const part of [
      first?.en?.name,
      first?.en?.colorName,
      first?.en?.fabric,
    ]) {
      expect(tile?.textContent).toContain(part);
    }
    expect(first?.en?.name).not.toBe(first?.name);
    expect(inSidebar().getByRole("list", { name: "Accessories" })).toBeTruthy();
    expect(
      inSidebar().getByText(
        "Click a piece: it goes to the next free position. Or drag it to a position in the sketch.",
      ),
    ).toBeTruthy();
  });

  it("says the hint for a selected position", async () => {
    await mountStep2();
    await user().click(
      inMain().getByRole("button", { name: /^Rail, Section 2:/ }),
    );
    expect(
      inSidebar().getByText("Click to put the piece on the chosen position."),
    ).toBeTruthy();
  });

  it("switches the brand and keeps the English product names", async () => {
    await mountStep2();
    await user().click(inSidebar().getByRole("radio", { name: "Max Mara" }));
    expect(
      inSidebar().getByRole("list", { name: "Collection · Max Mara" }),
    ).toBeTruthy();
    expect(germanIn(screen.getByRole("complementary"))).toEqual([]);
  });
});

describe("the guideline block in English", () => {
  it("shows the brand's English example in the text area", async () => {
    await mountStep2({ fixtures: [rail()] });
    expect(inSidebar().getByText("Read and change the guideline")).toBeTruthy();
    const text = inSidebar().getByLabelText("Guideline text");
    expect((text as HTMLTextAreaElement).value).toBe(BOSS_EN.guideline);
  });

  it("resets an edited text to the example of the page's language", async () => {
    const step2 = await mountStep2({ fixtures: [rail()] });
    await user().type(
      inSidebar().getByLabelText("Guideline text"),
      " More air.",
    );
    expect(step2.store.getState().guideline).toBe(
      `${BOSS_EN.guideline} More air.`,
    );
    await user().click(inSidebar().getByRole("button", { name: "Reset" }));
    expect(step2.store.getState().guideline).toBeNull();
    expect(
      inSidebar().getByLabelText<HTMLTextAreaElement>("Guideline text").value,
    ).toBe(BOSS_EN.guideline);
  });

  it("asks before it replaces a stocking, in English", async () => {
    const step2 = await mountStep2(undefined, { arrange: answer });
    await user().click(arrangeButton());
    const group = inSidebar().getByRole("group", {
      name: "Replace the stocking?",
    });
    expect(within(group).getByRole("button", { name: "Replace" })).toBeTruthy();
    expect(within(group).getByText("Replace the stocking?")).toBeTruthy();
    expect(germanIn(group)).toEqual([]);
    await user().click(within(group).getByRole("button", { name: "Cancel" }));
    expect(step2.world.api.arrangeCalls).toHaveLength(0);
  });

  it("asks for a fixture first when the wall has no positions", async () => {
    await mountStep2({ fixtures: [] });
    expect(
      inSidebar().getByText("Add a fixture with positions first."),
    ).toBeTruthy();
  });

  it("says «The AI is stocking the wall …» on the button and over the stage while it runs", async () => {
    const pending = deferred<ApiResult<Proposal>>();
    await mountStep2(
      { fixtures: [rail()] },
      { arrange: () => pending.promise },
    );
    await user().click(arrangeButton());
    await waitFor(() => {
      expect(arrangeButton().textContent).toBe("The AI is stocking the wall …");
    });
    const veil = screen.getByTestId("arrange-veil");
    expect(
      within(veil).getByText("The AI is stocking the wall …"),
    ).toBeTruthy();
    expect(within(veil).getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(germanIn(veil)).toEqual([]);
    pending.resolve({ ok: true, value: PROPOSAL });
  });
});

describe("the overview and the notes in English", () => {
  it("lists the placements with the AI's reasons and notes", async () => {
    const step2 = await mountStep2({ fixtures: [rail()] }, { arrange: answer });
    expect(inSidebar().getByText("Nothing placed yet.")).toBeTruthy();
    await user().click(arrangeButton());
    await waitFor(() => {
      expect(step2.store.getState().project.proposal).toEqual(PROPOSAL);
    });
    expect(
      inSidebar().getByRole("heading", { name: "Notes from the AI" }),
    ).toBeTruthy();
    for (const note of PROPOSAL.notes) {
      expect(inSidebar().getByText(note)).toBeTruthy();
    }
    const overview = inSidebar().getByRole("list", { name: "Overview" });
    const rows = within(overview).getAllByRole("button");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("Malbano suede jacket");
    expect(rows[0]?.textContent).toContain("Hanging, front (3)");
    expect(rows[0]?.textContent).toContain("Rail, Section 1");
    expect(rows[0]?.textContent).toContain(PROPOSAL.placements[0]?.reason);
    expect(germanIn(screen.getByRole("complementary"))).toEqual([]);
  });
});

describe("the other blocks in English", () => {
  it("adds a fixture by a draft with English settings", async () => {
    await mountStep2({ fixtures: [] });
    const add = inSidebar().getByRole("group", { name: "Add fixtures" });
    expect(within(add).getByRole("button", { name: "Shelf" })).toBeTruthy();
    await user().click(within(add).getByRole("button", { name: "Rail" }));
    const draft = inSidebar().getByRole("group", { name: "New fixture" });
    expect(within(draft).getByText("Positions side by side")).toBeTruthy();
    expect(within(draft).getByText("Depth")).toBeTruthy();
    expect(
      within(draft).getByRole("button", { name: "On the wall" }),
    ).toBeTruthy();
    expect(
      within(draft).getByRole("button", { name: "In front" }),
    ).toBeTruthy();
    expect(within(draft).getByText("Colour")).toBeTruthy();
    expect(
      within(draft).getByRole("radio", { name: "Not specified" }),
    ).toBeTruthy();
    expect(within(draft).getByRole("slider", { name: "Height" })).toBeTruthy();
    expect(
      within(draft).getByText(
        "Click in the sketch where the fixture should stand.",
      ),
    ).toBeTruthy();
    expect(
      within(draft).getByRole("button", { name: "Place here" }),
    ).toBeTruthy();
    expect(within(draft).getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(
      inMain().getByText(
        "New fixture: click in the sketch where it should stand. Esc cancels.",
      ),
    ).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
  });

  it("names the light controls and the wordmark in English", async () => {
    await mountStep2();
    await user().click(inSidebar().getByRole("button", { name: /^Light/ }));
    expect(
      inSidebar().getByRole("slider", { name: "Light colour" }),
    ).toBeTruthy();
    expect(
      inSidebar().getByRole("slider", { name: "Light intensity" }),
    ).toBeTruthy();
    await user().click(
      inSidebar().getByRole("checkbox", { name: "Show the brand's wordmark" }),
    );
    expect(inSidebar().getByRole("slider", { name: "Size" })).toBeTruthy();
    expect(
      inSidebar().getByText(
        "The AI does not paint it: it is set in exactly after rendering.",
      ),
    ).toBeTruthy();
    const sign = inMain().getByRole("button", { name: "Wordmark “BOSS”" });
    expect(sign.getAttribute("aria-describedby")).toBe("sign-hint");
    expect(document.getElementById("sign-hint")?.textContent).toBe(
      "Drag or arrow keys: move. Plus and minus: size. Delete: hide.",
    );
    expect(germanIn(document.body)).toEqual([]);
  });

  it("describes the cleared photo in English", async () => {
    await mountStep2();
    expect(
      await screen.findByAltText("Cleared photo of the shop"),
    ).toBeTruthy();
  });
});
