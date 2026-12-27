import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ALL_PRODUCTS,
  COLLECTION,
  COLLECTIONS,
  COLLECTION_BRAND,
  CollectionIdSchema,
  DEFAULT_COLLECTION_ID,
  DEFAULT_FIGURE,
  EXAMPLE_GUIDELINE,
  MAX_FABRIC_LOOK_CHARS,
  MAX_STANDARD_CHARS,
  foldsTrousers,
  MAX_WALL_GUIDELINE_CHARS,
  ProductSchema,
  collectionById,
  collectionOf,
  isAccessory,
  productById,
  standardsOf,
} from "../src/index.ts";
import { emptyProject } from "./builders.ts";

const NAMES: Readonly<Record<string, readonly string[]>> = {
  boss: [
    "Anzugsakko Huge",
    "Anzughose Huge",
    "Hemd Hank",
    "Polo Pallas",
    "Polo-Pullover Lancione",
    "Jeans Delaware",
    "Hose Kaiton",
    "Veloursjacke Malbano",
    "Sneaker Baltimore",
    "Gürtel Carmello",
  ],
  maxmara: [
    "Icon Coat 101801",
    "Trenchcoat Doppelwolle",
    "Doppelreihiger Blazer",
    "Drapiertes Jerseykleid",
    "Rollkragenpullover",
    "Hose mit Aufschlag",
    "Bleistiftrock Wolle",
    "Hemdbluse Popeline",
    "Tasche Whitney",
    "Loafer Softymoc",
  ],
  ralphlauren: [
    "Navy Blazer",
    "Wildlederjacke Bayport",
    "Zopfmusterpullover",
    "Piqué-Poloshirt",
    "Woll-Kaschmir-Pullover",
    "Chino Bedford",
    "Vorgewaschene Chino",
    "Polo Coat Kamelhaar",
    "Pennyloafer Alston",
    "Ledergürtel mit Messingschnalle",
  ],
  akris: [
    "Mantel Zelda",
    "Zweireiher Hannah",
    "Blouson Harina",
    "Midikleid Double-Face",
    "Bundfaltenhose Fabri",
    "Bleistiftrock Midi",
    "Bluse Paravent-Druck",
    "Top Seiden-Georgette",
    "Tasche Ai Medium",
    "Gürtel mit Trapezschnalle",
  ],
};

/** The two accessories of each brand, as the plan's table names them. */
const ACCESSORY_IDS: Readonly<Record<string, readonly string[]>> = {
  boss: ["boss-trainers", "boss-belt"],
  maxmara: ["maxmara-whitney", "maxmara-loafers"],
  ralphlauren: ["ralphlauren-loafers", "ralphlauren-belt"],
  akris: ["akris-ai-bag", "akris-belt"],
};

/** The names a guideline puts in its lines, written out here. */
const USED: Readonly<Record<string, readonly string[]>> = {
  // The four real brands name all eight garments in their guideline; the accessories have their own line.
  boss: (NAMES["boss"] ?? []).slice(0, 8),
  maxmara: (NAMES["maxmara"] ?? []).slice(0, 8),
  ralphlauren: (NAMES["ralphlauren"] ?? []).slice(0, 8),
  akris: (NAMES["akris"] ?? []).slice(0, 8),
};

/** Every product's category as listed here; the slot rules read nothing else. */
const CATEGORIES: Readonly<Record<string, string>> = {
  "boss-suit-jacket": "blazer",
  "boss-suit-trousers": "trousers",
  "boss-shirt": "shirt",
  "boss-polo": "top",
  "boss-knit-polo": "knit",
  "boss-jeans": "trousers",
  "boss-trousers": "trousers",
  "boss-suede-jacket": "jacket",
  "maxmara-icon-coat": "coat",
  "maxmara-trench": "coat",
  "maxmara-blazer": "blazer",
  "maxmara-dress": "dress",
  "maxmara-knit": "knit",
  "maxmara-trousers": "trousers",
  "maxmara-skirt": "skirt",
  "maxmara-blouse": "blouse",
  "ralphlauren-blazer": "blazer",
  "ralphlauren-suede-jacket": "jacket",
  "ralphlauren-cable-knit": "knit",
  "ralphlauren-polo": "top",
  "ralphlauren-crew-knit": "knit",
  "ralphlauren-bedford-chino": "trousers",
  "ralphlauren-prewashed-chino": "trousers",
  "ralphlauren-coat": "coat",
  "akris-coat": "coat",
  "akris-blazer": "blazer",
  "akris-jacket": "jacket",
  "akris-dress": "dress",
  "akris-trousers": "trousers",
  "akris-skirt": "skirt",
  "akris-blouse": "blouse",
  "akris-top": "top",
  "boss-trainers": "shoes",
  "boss-belt": "belt",
  "maxmara-whitney": "bag",
  "maxmara-loafers": "shoes",
  "ralphlauren-loafers": "shoes",
  "ralphlauren-belt": "belt",
  "akris-ai-bag": "bag",
  "akris-belt": "belt",
};

describe("COLLECTIONS", () => {
  it("has the planned wordmark for each brand", () => {
    const expected: Readonly<
      Record<string, readonly [number, string, string | undefined]>
    > = {
      boss: [3.5701, "#111111", undefined],
      maxmara: [5.4629, "#111111", undefined],
      ralphlauren: [14.0402, "#ffffff", "#14213d"],
      akris: [6.6436, "#111111", undefined],
    };
    for (const collection of COLLECTIONS) {
      expect(collection.wordmark.imageUrl).toBe(
        `/wall/brand/${collection.id}.svg`,
      );
      expect(collection.wordmark.aspect).toBeGreaterThan(0);
      expect(collection.wordmark.aspect).toBe(expected[collection.id]?.[0]);
      expect(collection.wordmark.ink).toBe(expected[collection.id]?.[1]);
      expect(collection.wordmark.plate).toBe(expected[collection.id]?.[2]);
      if (collection.wordmark.plate !== undefined) {
        expect(collection.wordmark.plate).toMatch(/^#[0-9a-f]{6}$/);
      }
      expect(collection.wordmark.ink).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
  it("records each wordmark's aspect as the width over the height of its file's viewBox", () => {
    for (const { id, wordmark } of COLLECTIONS) {
      const file = new URL(
        `../../../apps/web/public${wordmark.imageUrl}`,
        import.meta.url,
      );
      const box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(
        readFileSync(file, "utf8"),
      );
      expect(box, id).not.toBeNull();
      expect(Number(box?.[1]) / Number(box?.[2]), id).toBeCloseTo(
        wordmark.aspect,
        3,
      );
    }
  });

  it("lists the four collections of the vocabulary in their order", () => {
    expect(COLLECTIONS.map(({ id }) => id)).toEqual(CollectionIdSchema.options);
    expect(DEFAULT_COLLECTION_ID).toBe("boss");
    expect(COLLECTIONS.map(({ brand }) => brand)).toEqual([
      "BOSS",
      "Max Mara",
      "Ralph Lauren",
      "Akris",
    ]);
    expect(COLLECTIONS.map(({ style }) => style)).toEqual([
      "Frühjahr · Herren",
      "Resort · Damen",
      "Klassiker · Herren",
      "Frühjahr · Damen",
    ]);
  });

  it("holds ten products each, eight garments and two accessories, with unique ids and names across all of them", () => {
    for (const { id, products } of COLLECTIONS) {
      expect(products, id).toHaveLength(10);
      expect(
        products.filter(({ category }) => !isAccessory(category)),
        id,
      ).toHaveLength(8);
      expect(
        products
          .filter(({ category }) => isAccessory(category))
          .map((product) => product.id),
        id,
      ).toEqual(ACCESSORY_IDS[id]);
      // The list shows the garments first, the accessories after them.
      expect(
        products.slice(8).every(({ category }) => isAccessory(category)),
        id,
      ).toBe(true);
    }
    expect(ALL_PRODUCTS).toHaveLength(40);
    expect(new Set(ALL_PRODUCTS.map(({ id }) => id)).size).toBe(40);
    // The render looks a piece's category up by its name in the request's collection, and a
    // product placed on a wall by its name in the catalogue: names are unique across all.
    expect(new Set(ALL_PRODUCTS.map(({ name }) => name)).size).toBe(40);
  });

  it("ends every example guideline with a line for the two accessories, on tables and shelves only", () => {
    for (const { id, guideline } of COLLECTIONS) {
      const lines = guideline.split("\n");
      const line = lines[lines.length - 1] ?? "";
      expect(line, id).toMatch(/^Accessoires: /);
      expect(line, id).toContain("nie an der Stange oder an der Puppe");
      expect(line, id).toContain("einzeln");
    }
    const lineOf = (id: string): string =>
      collectionById(id as "boss")
        .guideline.split("\n")
        .pop() ?? "";
    expect(lineOf("boss")).toContain("Sneaker Baltimore");
    expect(lineOf("boss")).toContain("Gürtel Carmello");
    expect(lineOf("maxmara")).toContain("Tasche Whitney");
    expect(lineOf("maxmara")).toContain("Loafer Softymoc");
    expect(lineOf("ralphlauren")).toContain("Pennyloafer Alston");
    expect(lineOf("ralphlauren")).toContain("Ledergürtel mit Messingschnalle");
    expect(lineOf("akris")).toContain("Tasche Ai");
    expect(lineOf("akris")).toContain("Gürtel mit Trapezschnalle");
  });

  it("gives every product the category of the table", () => {
    expect(
      Object.fromEntries(ALL_PRODUCTS.map((p) => [p.id, p.category])),
    ).toEqual(CATEGORIES);
  });

  it("names the products of each collection as the table says", () => {
    for (const { id, products } of COLLECTIONS) {
      expect(products.map(({ name }) => name)).toEqual(NAMES[id]);
    }
  });

  it("prefixes every product's id with its collection and points it at its photo", () => {
    for (const { id, products } of COLLECTIONS) {
      for (const product of products) {
        expect(product.id.startsWith(`${id}-`)).toBe(true);
        expect(product.imageUrl).toBe(`/wall/collection/${product.id}.webp`);
      }
    }
  });

  it("parses every product, with a fabricLook within its limit", () => {
    for (const product of ALL_PRODUCTS) {
      expect(ProductSchema.safeParse(product).success).toBe(true);
      expect(product.fabricLook?.length ?? 0).toBeGreaterThan(0);
      expect(product.fabricLook?.length ?? 0).toBeLessThanOrEqual(
        MAX_FABRIC_LOOK_CHARS,
      );
    }
  });

  it("has no hat among the products of any brand", () => {
    const hats = COLLECTIONS.map(({ id, products }) => [
      id,
      products.filter(({ category }) => category === "hat").length,
    ]);
    expect(hats).toEqual([
      ["boss", 0],
      ["maxmara", 0],
      ["ralphlauren", 0],
      ["akris", 0],
    ]);
  });

  it("asks every example guideline for a filled wall: the brand's share to reach, no empty fixture, repeats allowed", () => {
    const share: Readonly<Record<string, string>> = {
      maxmara: "etwa die Hälfte",
      ralphlauren: "etwa drei Viertel",
      akris: "etwa die Hälfte",
    };
    for (const { id, guideline } of COLLECTIONS) {
      expect(guideline, id).toContain(
        `${share[id] ?? "etwa zwei Drittel"} der Plätze belegen`,
      );
      expect(guideline, id).toContain("kein Möbel bleibt leer");
      expect(guideline, id).toContain("dürfen sich wiederholen");
      expect(guideline, id).toContain(
        "Jeder Regalboden und der Tisch tragen Ware",
      );
      expect(guideline, id).not.toContain("Höchstens");
    }
  });

  it("counts the share on tables and shelves only, and hangs every rail full in threes", () => {
    const sentence =
      "Jedes Teil hängt dreifach, keine Stange bleibt halb leer.";
    for (const { id, guideline } of COLLECTIONS) {
      expect(guideline, id).toMatch(
        /Menge: [^\n]*(Auf Tisch und Regal|auf Tisch und Regal)/,
      );
      expect(guideline.split(sentence), id).toHaveLength(2);
      const rails = guideline
        .split("\n")
        .find((line) => line.startsWith("Stangen:"));
      expect(rails, id).toContain(sentence);
      expect(guideline, id).not.toContain("mit Abstand");
      expect(guideline, id).not.toContain("und allein");
      expect(guideline, id).not.toContain("Viel Luft um jedes Teil");
    }
  });

  it("keeps every example guideline within the limit and on its own products", () => {
    for (const { id, guideline } of COLLECTIONS) {
      expect(guideline.length).toBeLessThanOrEqual(MAX_WALL_GUIDELINE_CHARS);
      for (const name of USED[id] ?? []) {
        expect(NAMES[id]).toContain(name);
        expect(guideline).toContain(name);
      }
      for (const other of COLLECTIONS) {
        if (other.id === id) {
          continue;
        }
        for (const { name } of other.products) {
          // A name may be a word inside another collection's text (Chino, Mantel); only whole names of a longer kind count.
          if (!NAMES[id]?.some((own) => own.includes(name))) {
            expect(guideline).not.toContain(name);
          }
        }
      }
    }
  });
});

describe("lookups", () => {
  it("finds a collection and a product by id", () => {
    expect(collectionById("maxmara").brand).toBe("Max Mara");
    expect(productById("maxmara-icon-coat")?.name).toBe("Icon Coat 101801");
    expect(productById("boss-jeans")?.name).toBe("Jeans Delaware");
    expect(productById("coat")).toBeUndefined();
    expect(productById("nope")).toBeUndefined();
  });

  it("reads a project without a collection as BOSS", () => {
    expect(collectionOf(emptyProject({ collectionId: undefined })).id).toBe(
      "boss",
    );
    expect(collectionOf(emptyProject({ collectionId: "akris" })).id).toBe(
      "akris",
    );
  });

  it("keeps BOSS's aliases for the tests", () => {
    expect(COLLECTION).toBe(collectionById("boss").products);
    expect(COLLECTION_BRAND).toBe("BOSS");
    expect(EXAMPLE_GUIDELINE).toBe(collectionById("boss").guideline);
  });
});

describe("the figure of a brand's mannequins", () => {
  it("is a man's for BOSS and Ralph Lauren, a woman's for Max Mara and Akris", () => {
    expect(
      Object.fromEntries(COLLECTIONS.map(({ id, figure }) => [id, figure])),
    ).toEqual({
      boss: "man",
      maxmara: "woman",
      ralphlauren: "man",
      akris: "woman",
    });
  });

  it("agrees with the mannequin the brand's standards describe", () => {
    for (const { figure, standards } of COLLECTIONS) {
      expect(standards?.mannequin).toContain(
        figure === "man" ? "mannequin of a man" : "mannequin of a woman",
      );
    }
  });
});

describe("the brand standards", () => {
  const real = COLLECTIONS;

  it("each have a mannequin, shoes and a way of hanging trousers, within the cap", () => {
    for (const { id, standards } of real) {
      expect(standards, id).toBeDefined();
      for (const sentence of [
        standards?.mannequin,
        standards?.mannequinShoes,
        standards?.trousersHanging,
      ]) {
        expect(sentence, id).toBeDefined();
        expect(sentence?.length ?? 0, id).toBeGreaterThan(0);
        expect(sentence?.length ?? 0, id).toBeLessThanOrEqual(
          MAX_STANDARD_CHARS,
        );
      }
    }
  });

  it("are found by id", () => {
    for (const { id, standards } of COLLECTIONS) {
      expect(standardsOf(id)).toBe(standards);
    }
  });

  it("put Ralph Lauren's wordmark on a plate and BOSS's, Max Mara's and Akris's on none", () => {
    expect(real.map(({ wordmark }) => wordmark.plate)).toEqual([
      undefined,
      undefined,
      "#14213d",
      undefined,
    ]);
  });

  it("name hangers and a half-length fold only for BOSS", () => {
    expect(
      real.map(({ standards }) => standards?.hangers !== undefined),
    ).toEqual([true, false, false, false]);
    expect(
      real.map(({ standards }) => standards?.trousersFolded === true),
    ).toEqual([true, false, false, false]);
    expect(standardsOf("boss")?.hangers?.length ?? 0).toBeLessThanOrEqual(
      MAX_STANDARD_CHARS,
    );
  });

  it("know from a product's id whether its brand folds trousers", () => {
    expect(foldsTrousers("boss-suit-trousers")).toBe(true);
    expect(foldsTrousers("maxmara-trousers")).toBe(false);
    expect(foldsTrousers("no-such-product")).toBe(false);
  });

  it("say that trousers fall at a slant only for BOSS", () => {
    expect(standardsOf("boss")?.trousersHanging).toBe(
      "folded once over the bar of its slim black hanger (no clips), hanging at half length, legs together, slanting",
    );
    expect(standardsOf("boss")?.trousersHanging).toContain(
      (standardsOf("boss")?.hangers ?? "missing").replace(/s$/, ""),
    );
    expect(standardsOf("boss")?.mannequinShoes).toBe(
      "plain white leather low-top trainers",
    );
    expect(standardsOf("maxmara")?.trousersHanging).toBe(
      "hung at full length from a clip hanger at the waistband",
    );
  });

  it("have a photo and a #rrggbb swatch for every product", () => {
    for (const { products } of real) {
      for (const product of products) {
        const file = new URL(
          `../../../apps/web/public${product.imageUrl}`,
          import.meta.url,
        );
        expect(existsSync(file), product.id).toBe(true);
        expect(product.swatch, product.id).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });
});

describe("standardsOf", () => {
  it("is undefined for no id and an unknown id, else the brand's own", () => {
    expect(standardsOf(undefined)).toBeUndefined();
    expect(standardsOf("nobody")).toBeUndefined();
    for (const collection of COLLECTIONS) {
      expect(standardsOf(collection.id)).toBe(collection.standards);
    }
  });
});

describe("DEFAULT_FIGURE", () => {
  it("is the figure of the default brand", () => {
    expect(DEFAULT_FIGURE).toBe(collectionById(DEFAULT_COLLECTION_ID).figure);
  });
});
