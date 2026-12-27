import {
  DisplaySchema,
  EXAMPLE_PROJECT,
  createFixture,
  type Fixture,
  type Proposal,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import {
  displayName,
  fixtureName,
  noticeText,
  overviewRows,
  slotLabel,
  slotName,
  tagText,
} from "../../src/wall/step2/labels.ts";
import { COLLECTION, PRODUCTS } from "./test-collection.ts";

const fixtureOf = (id: string): Fixture => {
  const found = EXAMPLE_PROJECT.fixtures.find((fixture) => fixture.id === id);
  if (found === undefined) {
    throw new Error(`no fixture ${id}`);
  }
  return found;
};

describe("names", () => {
  it("names every fixture type and display in German", () => {
    expect(fixtureName(fixtureOf("det-rail"))).toBe("Kleiderstange");
    expect(fixtureName(fixtureOf("det-shelf"))).toBe("Regal");
    expect(fixtureName(fixtureOf("added-mannequin"))).toBe("Schaufensterpuppe");
    expect(fixtureName(fixtureOf("det-cabinet"))).toBe("Schrank");
    expect(
      fixtureName(
        createFixture({
          id: "t",
          type: "table",
          origin: "added",
          x: 0,
          width: 0.3,
        }),
      ),
    ).toBe("Tisch");
    expect(
      Object.fromEntries(
        DisplaySchema.options.map((display) => [display, displayName(display)]),
      ),
    ).toEqual({
      hanging_front: "Hängend frontal",
      hanging_side: "Hängend seitlich",
      folded_single: "Gefaltet einzeln",
      folded_stack: "Gefaltet gestapelt",
      flat: "Liegend ausgebreitet",
      worn: "Angezogen",
      standing: "Einzeln",
    });
  });

  it("says an accessory belongs on a table or a shelf", () => {
    const bag = {
      id: "test-bag",
      name: "Testtasche",
      category: "bag" as const,
      colorName: "Camel",
      imageUrl: "/x.webp",
      swatch: "#b98a54",
    };
    expect(
      noticeText(
        {
          kind: "refused",
          productId: bag.id,
          refusal: "accessoryOffSurface",
          at: { fixtureId: "r", slotIndex: 0 },
          flash: 1,
        },
        [bag],
      ),
    ).toBe("Testtasche gehört auf einen Tisch oder ins Regal.");
  });

  it("keeps only the name in a detected fixture's tag", () => {
    expect(tagText(fixtureOf("det-rail"))).toBe("Kleiderstange");
    expect(tagText(fixtureOf("added-mannequin"))).toBe("Schaufensterpuppe");
  });
});

describe("slotName", () => {
  it("counts the sections of a rail from 1", () => {
    const rail = fixtureOf("det-rail");
    expect([0, 1, 2, 3].map((i) => slotName(rail, i))).toEqual([
      "Abschnitt 1",
      "Abschnitt 2",
      "Abschnitt 3",
      "Abschnitt 4",
    ]);
  });

  it("names a shelf slot by row and column", () => {
    const shelf = fixtureOf("det-shelf");
    expect(slotName(shelf, 0)).toBe("Boden 1, Platz 1");
    expect(slotName(shelf, 2)).toBe("Boden 2, Platz 1");
    expect(slotName(shelf, 3)).toBe("Boden 2, Platz 2");
    expect(slotName(shelf, 5)).toBe("Boden 3, Platz 2");
  });

  it("names the places of a table and the parts of a mannequin", () => {
    const table = createFixture({
      id: "t",
      type: "table",
      origin: "added",
      x: 0,
      width: 0.3,
    });
    expect(slotName(table, 2)).toBe("Platz 3");
    const mannequin = fixtureOf("added-mannequin");
    expect(slotName(mannequin, 0)).toBe("Oberteil");
    expect(slotName(mannequin, 1)).toBe("Unterteil");
  });
});

describe("slotLabel", () => {
  it("names the product or says the slot is empty", () => {
    const rail = fixtureOf("det-rail");
    expect(slotLabel(rail, 0, COLLECTION)).toBe(
      "Kleiderstange, Abschnitt 1: Veloursjacke Malbano",
    );
    expect(slotLabel(rail, 3, COLLECTION)).toBe(
      "Kleiderstange, Abschnitt 4: leer",
    );
  });
});

describe("overviewRows", () => {
  it("lists the example layout's eight placements in order", () => {
    const rows = overviewRows(EXAMPLE_PROJECT, PRODUCTS);
    expect(rows.map(({ title, detail }) => [title, detail])).toEqual([
      [
        "Veloursjacke Malbano · Hängend frontal (3)",
        "Kleiderstange, Abschnitt 1",
      ],
      ["Anzugsakko Huge · Hängend frontal (3)", "Kleiderstange, Abschnitt 2"],
      ["Anzughose Huge · Hängend seitlich (3)", "Kleiderstange, Abschnitt 3"],
      [
        "Polo-Pullover Lancione · Gefaltet gestapelt (3)",
        "Regal, Boden 2, Platz 1",
      ],
      ["Hemd Hank · Gefaltet einzeln", "Regal, Boden 2, Platz 2"],
      ["Polo Pallas · Angezogen", "Schaufensterpuppe, Oberteil"],
      ["Hose Kaiton · Angezogen", "Schaufensterpuppe, Unterteil"],
      ["Sneaker Baltimore · Einzeln", "Tisch, Platz 1"],
    ]);
    expect(rows[3]).toMatchObject({ fixtureId: "det-shelf", slotIndex: 2 });
  });

  it("puts the number of a hanging group in brackets", () => {
    const project = {
      ...EXAMPLE_PROJECT,
      fixtures: EXAMPLE_PROJECT.fixtures.map((fixture) =>
        fixture.id === "det-rail"
          ? {
              ...fixture,
              slots: fixture.slots.map((slot) =>
                slot === null ? null : { ...slot, quantity: 3 },
              ),
            }
          : fixture,
      ),
    };
    const rows = overviewRows(project, COLLECTION);
    expect(rows[0]?.title).toBe("Veloursjacke Malbano · Hängend frontal (3)");
    expect(rows[2]?.title).toBe("Anzughose Huge · Hängend seitlich (3)");
    expect(rows[4]?.title).toBe("Hemd Hank · Gefaltet einzeln");
  });

  it("is empty when nothing is placed", () => {
    expect(
      overviewRows({ ...EXAMPLE_PROJECT, fixtures: [] }, COLLECTION),
    ).toEqual([]);
  });
});

describe("noticeText", () => {
  it("says it once per adjusted garment", () => {
    expect(
      noticeText(
        {
          kind: "adjusted",
          garments: [
            { productId: "boss-suit-trousers", display: "folded_single" },
          ],
        },
        COLLECTION,
      ),
    ).toBe("Anzughose Huge: Darstellung angepasst auf Gefaltet einzeln.");
    expect(
      noticeText(
        {
          kind: "adjusted",
          garments: [
            { productId: "boss-suit-trousers", display: "folded_single" },
            { productId: "boss-knit-polo", display: "hanging_front" },
          ],
        },
        COLLECTION,
      ),
    ).toBe(
      "Anzughose Huge: Darstellung angepasst auf Gefaltet einzeln. Polo-Pullover Lancione: Darstellung angepasst auf Hängend frontal.",
    );
  });
});

describe("the arranged notice", () => {
  it("counts the places, one in the singular", () => {
    expect(noticeText({ kind: "arranged", count: 5 }, COLLECTION)).toBe(
      "Die Wand ist nach der Vorgabe bestückt: 5 Plätze.",
    );
    expect(noticeText({ kind: "arranged", count: 1 }, COLLECTION)).toBe(
      "Die Wand ist nach der Vorgabe bestückt: 1 Platz.",
    );
  });
});

describe("the stack notices", () => {
  it("names the pieces of a merged stack, and the rest that stayed behind", () => {
    const merged = {
      kind: "merged",
      productId: "boss-knit-polo",
      quantity: 5,
      rest: 0,
    };
    const name =
      COLLECTION.find(({ id }) => id === "boss-knit-polo")?.name ?? "";
    expect(noticeText({ ...merged, kind: "merged" }, COLLECTION)).toBe(
      `Stapel zusammengelegt: 5 Teile ${name}.`,
    );
    expect(noticeText({ ...merged, kind: "merged", rest: 2 }, COLLECTION)).toBe(
      `Stapel zusammengelegt: 5 Teile ${name}. 2 bleiben am alten Platz.`,
    );
  });

  it("says that a stack is full", () => {
    expect(noticeText({ kind: "stackFull" }, COLLECTION)).toBe(
      "Hier passt nichts dazu: Ein Stapel hat mindestens 2 und höchstens 6 Teile.",
    );
  });
});

describe("overviewRows with reasons", () => {
  const proposal: Proposal = {
    placements: [
      {
        fixtureId: "det-rail",
        slotIndex: 0,
        productId: "boss-suede-jacket",
        display: "hanging_front",
        quantity: 3,
        reason: "Der Veloursjacke Malbano führt die Stange an.",
      },
    ],
    notes: [],
  };

  it("adds the reason while the slot holds what was proposed", () => {
    const rows = overviewRows({ ...EXAMPLE_PROJECT, proposal }, COLLECTION);
    expect(rows[0]?.reason).toBe(
      "Der Veloursjacke Malbano führt die Stange an.",
    );
    expect(rows[1]?.reason).toBeUndefined();
  });

  it("has no reason without a proposal", () => {
    expect(
      overviewRows(EXAMPLE_PROJECT, COLLECTION).some(
        (row) => row.reason !== undefined,
      ),
    ).toBe(false);
  });
});
