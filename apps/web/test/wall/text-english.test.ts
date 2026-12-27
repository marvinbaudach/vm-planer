import {
  DisplaySchema,
  EXAMPLE_PROJECT,
  createFixture,
  type Fixture,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { blockedReason } from "../../src/wall/blocked.ts";
import { finishName, fixtureTypeName } from "../../src/wall/fixture-names.ts";
import {
  checkErrorMessage,
  clearErrorMessage,
  errorMessage,
  renderErrorMessage,
  videoErrorMessage,
} from "../../src/wall/messages.ts";
import { stepInfo, steps } from "../../src/wall/steps.ts";
import {
  displayName,
  fixtureName,
  noticeText,
  overviewRows,
  slotLabel,
  slotName,
  tagText,
} from "../../src/wall/step2/labels.ts";
import { inEnglish } from "./english.ts";
import { germanIn } from "./no-german.ts";
import { COLLECTION, PRODUCTS } from "./test-collection.ts";

inEnglish();

const fixtureOf = (id: string): Fixture => {
  const found = EXAMPLE_PROJECT.fixtures.find((fixture) => fixture.id === id);
  if (found === undefined) {
    throw new Error(`no fixture ${id}`);
  }
  return found;
};

/** The texts as a one-element tree, so `germanIn` reads them as it reads a page. */
const asPage = (texts: readonly string[]): HTMLElement => {
  const root = document.createElement("div");
  for (const text of texts) {
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    root.append(paragraph);
  }
  return root;
};

describe("the shared names in English", () => {
  it("names the fixture types, finishes and displays", () => {
    expect(
      (["rail", "mannequin", "table", "shelf", "cabinet"] as const).map(
        fixtureTypeName,
      ),
    ).toEqual(["Rail", "Mannequin", "Table", "Shelf", "Cabinet"]);
    expect(
      (["black", "white", "oak", "brass", "chrome"] as const).map(finishName),
    ).toEqual(["Black", "White", "Oak", "Brass", "Chrome"]);
    expect(
      Object.fromEntries(
        DisplaySchema.options.map((display) => [display, displayName(display)]),
      ),
    ).toEqual({
      hanging_front: "Hanging, front",
      hanging_side: "Hanging, side",
      folded_single: "Folded, single",
      folded_stack: "Folded, stacked",
      flat: "Laid flat",
      worn: "Worn",
      standing: "Standing",
    });
  });

  it("has the three steps with their labels", () => {
    expect(steps().map(({ label }) => label)).toEqual([
      "Prepare the photo",
      "Layout",
      "Render",
    ]);
    expect(stepInfo(2).stageEmpty).toBe(
      "No photo yet. The layout is built over the cleared photo.",
    );
    expect(stepInfo(3).stageEmpty).toBe("No render yet.");
  });

  it("says why the next step is shut", () => {
    const project = { ...EXAMPLE_PROJECT, photoUrl: null };
    expect(blockedReason(project, 1)).toBe("Choose a photo first.");
  });
});

describe("the layout labels in English", () => {
  it("names fixtures, slots and tags", () => {
    expect(fixtureName(fixtureOf("det-rail"))).toBe("Rail");
    expect(tagText(fixtureOf("det-rail"))).toBe("Rail");
    const rail = fixtureOf("det-rail");
    expect(slotName(rail, 0)).toBe("Section 1");
    const shelf = fixtureOf("det-shelf");
    expect(slotName(shelf, 3)).toBe("Level 2, position 2");
    const mannequin = fixtureOf("added-mannequin");
    expect([0, 1, 2].map((index) => slotName(mannequin, index))).toEqual([
      "Top",
      "Bottom",
      "Head",
    ]);
    const table = createFixture({
      id: "t",
      type: "table",
      origin: "added",
      x: 0,
      width: 0.3,
    });
    expect(slotName(table, 2)).toBe("Position 3");
  });

  it("names a product in English and says a slot is empty", () => {
    const rail = fixtureOf("det-rail");
    expect(slotLabel(rail, 0, COLLECTION)).toBe(
      "Rail, Section 1: Malbano suede jacket",
    );
    expect(slotLabel(rail, 3, COLLECTION)).toBe("Rail, Section 4: empty");
  });

  it("lists the example layout's placements in English", () => {
    const rows = overviewRows(EXAMPLE_PROJECT, PRODUCTS);
    expect(rows.map(({ title, detail }) => [title, detail])).toEqual([
      ["Malbano suede jacket · Hanging, front (3)", "Rail, Section 1"],
      ["Huge suit jacket · Hanging, front (3)", "Rail, Section 2"],
      ["Huge suit trousers · Hanging, side (3)", "Rail, Section 3"],
      [
        "Lancione polo sweater · Folded, stacked (3)",
        "Shelf, Level 2, position 1",
      ],
      ["Hank shirt · Folded, single", "Shelf, Level 2, position 2"],
      ["Pallas polo shirt · Worn", "Mannequin, Top"],
      ["Kaiton trousers · Worn", "Mannequin, Bottom"],
      ["Baltimore trainers · Standing", "Table, Position 1"],
    ]);
  });

  it("says every notice in English", () => {
    const at = { fixtureId: "r", slotIndex: 0 };
    const notices = [
      noticeText({ kind: "arranged", count: 1 }, COLLECTION),
      noticeText({ kind: "arranged", count: 4 }, COLLECTION),
      noticeText({ kind: "collection", count: 3 }, COLLECTION),
      noticeText({ kind: "full", productId: "boss-shirt" }, COLLECTION),
      noticeText({ kind: "stackFull" }, COLLECTION),
      noticeText(
        { kind: "merged", productId: "boss-shirt", quantity: 4, rest: 1 },
        COLLECTION,
      ),
      noticeText(
        {
          kind: "refused",
          productId: "boss-shirt",
          refusal: "bottomOnTop",
          at,
          flash: 1,
        },
        COLLECTION,
      ),
      noticeText(
        { kind: "replaced", added: "boss-shirt", removed: "boss-polo" },
        COLLECTION,
      ),
      noticeText(
        {
          kind: "adjusted",
          garments: [{ productId: "boss-shirt", display: "folded_single" }],
        },
        COLLECTION,
      ),
      noticeText(
        {
          kind: "fixtureGone",
          productIds: ["boss-shirt", "boss-polo", "boss-jeans"],
          cause: "unkept",
        },
        COLLECTION,
      ),
      noticeText(
        { kind: "fixtureGone", productIds: ["boss-shirt"], cause: "frame" },
        COLLECTION,
      ),
    ];
    expect(notices).toEqual([
      "The wall is stocked by the guideline: 1 position.",
      "The wall is stocked by the guideline: 4 positions.",
      "New brand: 3 positions cleared. “Undo” brings the stocking back.",
      "No free position for Hank shirt. Add a fixture or clear a position.",
      "Nothing fits here: a stack has at least 2 and at most 6 pieces.",
      "Stack merged: 4 pieces of Hank shirt. 1 stay in the old position.",
      "Hank shirt does not fit the position for a top.",
      "Hank shirt replaces Pallas polo shirt.",
      "Hank shirt: display adjusted to Folded, single.",
      "Hank shirt, Pallas polo shirt and Delaware jeans were removed because the fixture is set to “Remove”.",
      "Hank shirt was removed because the frame was changed.",
    ]);
    expect(germanIn(asPage(notices))).toEqual([]);
  });
});

describe("the error lines in English", () => {
  it("says the text of every code the page raises", () => {
    const lines = [
      "photo_too_large",
      "unsupported_photo",
      "unauthorized",
      "content_rejected",
      "model_failed",
      "model_timeout",
      "not_configured",
      "network",
      "storage",
      "read",
      "sample_unavailable",
      "sample_damaged",
      "internal",
    ].map((code) => errorMessage(code as Parameters<typeof errorMessage>[0]));
    expect(lines[0]).toBe(
      "The photo is too large. 20 MB and 25 megapixels at most.",
    );
    expect(lines.at(-1)).toBe("That did not work.");
    expect(germanIn(asPage(lines))).toEqual([]);
  });

  it("names the wait of a rate limit", () => {
    expect(errorMessage("rate_limited", 540)).toBe(
      "Too many requests. Please try again in 9 minutes.",
    );
    expect(errorMessage("rate_limited", 5)).toBe(
      "Too many requests. Please try again in 1 minute.",
    );
    expect(errorMessage("rate_limited", 3 * 3600)).toBe(
      "Too many requests. Please try again in about 3 hours.",
    );
  });

  it("keeps its own sentences for clearing, rendering, the video and the check", () => {
    const lines = [
      clearErrorMessage("not_configured"),
      renderErrorMessage("not_configured"),
      renderErrorMessage("content_rejected"),
      renderErrorMessage("read"),
      videoErrorMessage("not_configured"),
      videoErrorMessage("content_rejected"),
      videoErrorMessage("storage"),
      checkErrorMessage("rate_limited"),
      checkErrorMessage("not_configured"),
      checkErrorMessage("storage"),
      checkErrorMessage("read"),
    ];
    expect(lines[0]).toBe("Clearing is not set up on this server yet.");
    expect(lines[7]).toBe("Too many checks. Please try again later.");
    expect(new Set(lines.slice(0, 4)).size).toBe(4);
    expect(germanIn(asPage(lines))).toEqual([]);
    expect(clearErrorMessage("network")).toBe(errorMessage("network"));
  });
});
