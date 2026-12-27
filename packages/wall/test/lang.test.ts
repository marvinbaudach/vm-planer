import { describe, expect, it } from "vitest";
import {
  ALL_PRODUCTS,
  COLLECTIONS,
  LangSchema,
  MAX_WALL_GUIDELINE_CHARS,
  collectionById,
  collectionText,
  productById,
  productText,
} from "../src/index.ts";
import type { Product } from "../src/index.ts";

const GERMAN_LETTERS = /[äöüÄÖÜß«»]/;

describe("LangSchema", () => {
  it("knows German and English only", () => {
    expect(LangSchema.parse("de")).toBe("de");
    expect(LangSchema.parse("en")).toBe("en");
    expect(LangSchema.safeParse("fr").success).toBe(false);
  });
});

describe("productText", () => {
  const shirt = productById("boss-shirt");

  it("answers the German fields in German", () => {
    expect(shirt).toBeDefined();
    expect(productText(shirt as Product, "de")).toEqual({
      name: "Hemd Hank",
      colorName: "Natur",
      fabric: "Italienische Baumwolle",
    });
  });

  it("answers the English text in English", () => {
    expect(productText(shirt as Product, "en")).toEqual({
      name: "Hank shirt",
      colorName: "Natural",
      fabric: "Italian cotton",
    });
  });

  it("falls back to the German fields for a product without English", () => {
    const plain: Product = {
      id: "x",
      name: "Hemd",
      category: "shirt",
      colorName: "Weiss",
      imageUrl: "/x.png",
      swatch: "#ffffff",
    };
    expect(productText(plain, "en")).toEqual({
      name: "Hemd",
      colorName: "Weiss",
    });
  });
});

describe("collectionText", () => {
  it("answers the German style and guideline in German", () => {
    const boss = collectionById("boss");
    expect(collectionText(boss, "de")).toEqual({
      style: boss.style,
      guideline: boss.guideline,
    });
    expect(collectionText(boss, "de").style).toBe("Frühjahr · Herren");
  });

  it("answers the English style and guideline in English", () => {
    const boss = collectionById("boss");
    expect(collectionText(boss, "en").style).toBe("Spring · Men");
    expect(collectionText(boss, "en").guideline).toBe(boss.en.guideline);
    expect(collectionText(boss, "en").guideline).toMatch(
      /^Brand guideline BOSS/,
    );
  });
});

describe("the brands' English text", () => {
  it.each(COLLECTIONS.map((collection) => [collection.id, collection]))(
    "%s: the English guideline is within the limit and names its products",
    (_id, collection) => {
      const { guideline } = collectionText(collection, "en");
      expect(guideline.length).toBeLessThanOrEqual(MAX_WALL_GUIDELINE_CHARS);
      expect(guideline).not.toMatch(GERMAN_LETTERS);
      for (const product of collection.products) {
        const name = productText(product, "en").name;
        const short = name.split(" ")[0] ?? name;
        expect(guideline, `${collection.id}: ${name}`).toContain(short);
      }
    },
  );

  it("gives all forty products an English name, colour and fabric", () => {
    expect(ALL_PRODUCTS).toHaveLength(40);
    for (const product of ALL_PRODUCTS) {
      expect(product.en, product.id).toBeDefined();
      expect(product.en?.fabric, product.id).toBeDefined();
    }
  });

  it("keeps English names unique within a brand and free of German letters", () => {
    for (const collection of COLLECTIONS) {
      const names = collection.products.map(
        (product) => productText(product, "en").name,
      );
      expect(new Set(names).size).toBe(names.length);
      for (const product of collection.products) {
        const text = productText(product, "en");
        expect(
          [text.name, text.colorName, text.fabric ?? ""].join(" "),
          product.id,
        ).not.toMatch(/[äöüÄÖÜß«»]/);
      }
      expect(collection.en.style).not.toMatch(GERMAN_LETTERS);
    }
  });
});
