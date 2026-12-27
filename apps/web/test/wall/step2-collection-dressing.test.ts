import {
  ALL_PRODUCTS,
  createFixture,
  createProject,
  placeProduct,
  type Fixture,
} from "@vm-planner/wall";
import { describe, expect, it, vi } from "vitest";
import {
  clickTarget,
  firstEmptySlot,
  firstFreeSlotFor,
  slotAfterPlacing,
} from "../../src/wall/step2/dressing.ts";
import {
  noticeText,
  overviewRows,
  slotLabel,
  slotName,
} from "../../src/wall/step2/labels.ts";
import { buildArrangement } from "../../src/wall/step3/arrangement.ts";
import { TEST_HAT } from "./test-hat.ts";

// The catalogue knows one hat, in Akris's collection: no brand sells one any more.
vi.mock(
  "../../../../packages/wall/src/collections/index.ts",
  async (importOriginal) => {
    const { withTestHat } = await import("./test-hat.ts");
    return withTestHat(await importOriginal());
  },
);

const mannequin = (id = "m", x = 0.2): Fixture =>
  createFixture({ id, type: "mannequin", origin: "added", x, width: 0.1 });
const rail = (): Fixture =>
  createFixture({ id: "r", type: "rail", origin: "added", x: 0.6, width: 0.3 });

const dressedBody = (id = "m", x = 0.2): Fixture =>
  placeProduct(
    placeProduct(mannequin(id, x), 0, "akris-blouse"),
    1,
    "akris-skirt",
  );
const withHat = (fixture: Fixture): Fixture =>
  placeProduct(fixture, 2, TEST_HAT.id);

describe("a mannequin's head", () => {
  it("is named Kopf, third", () => {
    expect(slotName(mannequin(), 2)).toBe("Kopf");
    expect(slotLabel(mannequin(), 2, ALL_PRODUCTS)).toBe(
      "Schaufensterpuppe, Kopf: leer",
    );
  });

  it("is skipped by firstEmptySlot while empty", () => {
    expect(firstEmptySlot(mannequin())).toBe(0);
    expect(firstEmptySlot(dressedBody())).toBeNull();
    expect(firstEmptySlot(withHat(mannequin()))).toBe(0);
  });

  it("is skipped by slotAfterPlacing: the next place after the legs is not the head", () => {
    const fixtures = [placeProduct(mannequin(), 0, "akris-blouse")];
    expect(
      slotAfterPlacing(
        [placeProduct(fixtures[0] as Fixture, 1, "akris-skirt")],
        { fixtureId: "m", slotIndex: 1 },
        true,
      ),
    ).toEqual({ fixtureId: "m", slotIndex: 1 });
  });

  it("is where a hat's click goes: the first mannequin whose head is free", () => {
    const full = withHat(dressedBody("a", 0.1));
    const free = dressedBody("b", 0.3);
    expect(firstFreeSlotFor([rail(), full, free], TEST_HAT.id)).toEqual({
      fixtureId: "b",
      slotIndex: 2,
    });
    expect(firstFreeSlotFor([rail(), full], TEST_HAT.id)).toBeNull();
    expect(firstFreeSlotFor([rail()], TEST_HAT.id)).toBeNull();
    expect(firstFreeSlotFor([rail(), free], "akris-coat")).toEqual({
      fixtureId: "r",
      slotIndex: 0,
    });
  });
});

describe("clickTarget", () => {
  const selection = (fixtureId: string, slotIndex: number | null) => ({
    fixtureId,
    slotIndex,
  });

  it("sends a hat past a selected slot that does not take it, to the first free head", () => {
    const fixtures = [rail(), mannequin()];
    expect(clickTarget(fixtures, selection("m", 0), TEST_HAT.id)).toEqual({
      fixtureId: "m",
      slotIndex: 2,
    });
    expect(clickTarget(fixtures, selection("r", 1), TEST_HAT.id)).toEqual({
      fixtureId: "m",
      slotIndex: 2,
    });
    expect(clickTarget(fixtures, selection("m", 2), TEST_HAT.id)).toEqual({
      fixtureId: "m",
      slotIndex: 2,
    });
    expect(clickTarget([rail()], selection("r", 1), TEST_HAT.id)).toBeNull();
  });

  it("keeps any other piece on the selected slot, so a refusal can say why", () => {
    const fixtures = [rail(), mannequin()];
    expect(clickTarget(fixtures, selection("m", 1), "akris-coat")).toEqual({
      fixtureId: "m",
      slotIndex: 1,
    });
    expect(clickTarget(fixtures, selection("m", null), "akris-coat")).toEqual({
      fixtureId: "r",
      slotIndex: 0,
    });
    expect(clickTarget(fixtures, null, "akris-coat")).toEqual({
      fixtureId: "r",
      slotIndex: 0,
    });
  });
});

describe("the overview of a mannequin", () => {
  const project = (fixture: Fixture) => ({
    ...createProject("p"),
    fixtures: [fixture],
  });

  it("has no «fehlt noch» row for an empty head", () => {
    const rows = overviewRows(project(dressedBody()), ALL_PRODUCTS);
    expect(rows.map(({ title }) => title)).toEqual([
      "Bluse Paravent-Druck · Angezogen",
      "Bleistiftrock Midi · Angezogen",
    ]);
  });

  it("still says what is missing on the body, and lists a hat on the head", () => {
    const rows = overviewRows(
      project(withHat(placeProduct(mannequin(), 0, "akris-blouse"))),
      ALL_PRODUCTS,
    );
    expect(rows.map(({ title, detail }) => [title, detail])).toEqual([
      ["Bluse Paravent-Druck · Angezogen", "Schaufensterpuppe, Oberteil"],
      ["Schaufensterpuppe · Unterteil fehlt noch", expect.any(String)],
      ["Testhut · Angezogen", "Schaufensterpuppe, Kopf"],
    ]);
  });
});

describe("the notices of the head", () => {
  it("says a hat belongs on a head, and that only a hat goes on it", () => {
    expect(
      noticeText(
        {
          kind: "refused",
          productId: TEST_HAT.id,
          refusal: "hatOffHead",
          at: { fixtureId: "r", slotIndex: 0 },
          flash: 1,
        },
        ALL_PRODUCTS,
      ),
    ).toBe("Testhut gehört auf den Kopf einer Puppe.");
    expect(
      noticeText(
        {
          kind: "refused",
          productId: "akris-coat",
          refusal: "headNotHat",
          at: { fixtureId: "m", slotIndex: 2 },
          flash: 2,
        },
        ALL_PRODUCTS,
      ),
    ).toBe("Auf den Kopf passt nur ein Hut oder eine Mütze.");
  });

  it("says there is no free head for a hat, and keeps «Kein freier Platz» for the rest", () => {
    expect(
      noticeText({ kind: "full", productId: TEST_HAT.id }, ALL_PRODUCTS),
    ).toBe(
      "Kein freier Kopf für Testhut. Eine Puppe hinzufügen oder ihr den Hut abnehmen.",
    );
    expect(
      noticeText({ kind: "full", productId: "akris-coat" }, ALL_PRODUCTS),
    ).toBe(
      "Kein freier Platz für Mantel Zelda. Ein Möbel hinzufügen oder einen Platz leeren.",
    );
  });
});

describe("the render arrangement of a mannequin", () => {
  it("maps slot 2 to head, and keeps top and bottom", () => {
    const arrangement = buildArrangement(
      [withHat(dressedBody())],
      ALL_PRODUCTS,
    );
    expect(
      arrangement[0]?.pieces.map(({ product, position }) => [
        product,
        position,
      ]),
    ).toEqual([
      ["Bluse Paravent-Druck", "top"],
      ["Bleistiftrock Midi", "bottom"],
      ["Testhut", "head"],
    ]);
  });
});
