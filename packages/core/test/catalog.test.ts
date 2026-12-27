import { describe, expect, it } from "vitest";
import { cielabLightness } from "../src/color.ts";
import { catalog, CATALOG_VERSION } from "../src/data/catalog.ts";
import {
  compactCatalog,
  matchSelector,
  normalizeGuideline,
} from "../src/helpers.ts";
import { CatalogSchema, ProductSchema } from "../src/schemas/catalog.ts";
import { CATEGORIES } from "../src/vocab.ts";
import { product } from "./helpers/builders.ts";

describe("catalog integrity", () => {
  it("parses with the schema unchanged and has the planned version", () => {
    expect(CatalogSchema.parse(catalog)).toEqual(catalog);
    expect(catalog.version).toBe("2026-11-20.1");
    expect(CATALOG_VERSION).toBe(catalog.version);
  });

  it("has 10 products and 3 looks with unique ids", () => {
    expect(catalog.products).toHaveLength(10);
    expect(catalog.looks).toHaveLength(3);
    const ids = [...catalog.products, ...catalog.looks].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("stores lightness rounded to 0.1 and matching the hex colour", () => {
    for (const p of catalog.products) {
      expect(p.color.lightness, p.id).toBe(
        Math.round(p.color.lightness * 10) / 10,
      );
      expect(
        Math.abs(p.color.lightness - cielabLightness(p.color.hex)),
        p.id,
      ).toBeLessThanOrEqual(0.05);
    }
  });

  it("has looks that reference existing products", () => {
    const ids = new Set(catalog.products.map((p) => p.id));
    for (const l of catalog.looks) {
      expect(l.productIds.length).toBeGreaterThan(0);
      for (const id of l.productIds)
        expect(ids.has(id), `${l.id} -> ${id}`).toBe(true);
    }
  });

  it("uses a category vocabulary of exactly five names", () => {
    expect([...CATEGORIES]).toEqual([
      "outerwear",
      "knit",
      "top",
      "trousers",
      "dress",
    ]);
    for (const p of catalog.products) expect(CATEGORIES).toContain(p.category);
  });

  it("has assets for every presentation, as relative placeholder URLs", () => {
    for (const p of catalog.products) {
      expect(Boolean(p.assets.hanging), p.id).toBe(
        p.presentations.includes("hanging"),
      );
      expect(Boolean(p.assets.folded), p.id).toBe(
        p.presentations.includes("folded"),
      );
      expect(p.assets.thumbnailUrl).toBe(
        `assets/products/${p.id}/thumbnail.webp`,
      );
      expect(p.assets.hanging?.kind).toBe("template");
    }
    for (const l of catalog.looks)
      expect(l.modelUrl).toBe(`assets/looks/${l.id}.glb`);
  });

  it("matches the planned palette and tags", () => {
    const byId = Object.fromEntries(catalog.products.map((p) => [p.id, p]));
    expect(byId["coat-camel"]?.tags).toEqual(["hero"]);
    expect(byId["knit-cream"]?.presentations).toEqual(["folded", "hanging"]);
    expect(byId["trousers-navy"]?.presentations).toEqual(["hanging", "folded"]);
    expect(
      catalog.products.filter((p) => p.tags.includes("hero")),
    ).toHaveLength(3);
  });
});

describe("matchSelector", () => {
  const coat = product("coat", {
    category: "outerwear",
    tags: ["hero", "new"],
  });

  it("selects everything for an omitted or empty selector", () => {
    expect(matchSelector(coat, {})).toBe(true);
    expect(
      matchSelector(coat, { productIds: [], categories: [], tags: [] }),
    ).toBe(true);
  });

  it("is OR within a field", () => {
    expect(matchSelector(coat, { categories: ["knit", "outerwear"] })).toBe(
      true,
    );
    expect(matchSelector(coat, { tags: ["core", "new"] })).toBe(true);
    expect(matchSelector(coat, { productIds: ["x", "coat"] })).toBe(true);
  });

  it("is AND across fields", () => {
    expect(
      matchSelector(coat, { categories: ["outerwear"], tags: ["hero"] }),
    ).toBe(true);
    expect(
      matchSelector(coat, { categories: ["outerwear"], tags: ["core"] }),
    ).toBe(false);
    expect(matchSelector(coat, { categories: ["knit"], tags: ["hero"] })).toBe(
      false,
    );
    expect(matchSelector(coat, { productIds: ["other"], tags: ["hero"] })).toBe(
      false,
    );
  });
});

describe("normalizeGuideline", () => {
  it("trims and collapses whitespace runs to one space", () => {
    expect(normalizeGuideline("  a \t b\n\n c  ")).toBe("a b c");
    expect(normalizeGuideline("already clean")).toBe("already clean");
  });
});

describe("compactCatalog", () => {
  it("keeps what the model needs and drops asset URLs", () => {
    const compact = compactCatalog(catalog);
    expect(compact.version).toBe(catalog.version);
    expect(compact.products).toHaveLength(10);
    expect(compact.products[0]).toEqual({
      id: "coat-camel",
      name: "Camel Wool Coat",
      category: "outerwear",
      color: { hex: "#B08A5E", lightness: 60.1 },
      tags: ["hero"],
      presentations: ["hanging"],
    });
    expect(compact.looks[0]).toEqual({
      id: "look-city",
      name: "City",
      productIds: ["coat-camel", "knit-cream", "trousers-navy"],
    });
    expect(JSON.stringify(compact)).not.toContain("assets/");
  });

  it("copies arrays instead of sharing them", () => {
    const compact = compactCatalog(catalog);
    expect(compact.products[0]?.tags).not.toBe(catalog.products[0]?.tags);
  });
});

describe("ProductSchema consistency", () => {
  const valid = {
    id: "p",
    name: "P",
    category: "top",
    color: { hex: "#808080", lightness: 50 },
    tags: ["hero"],
    presentations: ["hanging", "folded"],
    assets: {
      hanging: { kind: "template", templateId: "hanging-top" },
      folded: { templateId: "folded-stack" },
      thumbnailUrl: "t.webp",
    },
  };
  const messages = (input: unknown): string[] => {
    const result = ProductSchema.safeParse(input);
    return result.success ? [] : result.error.issues.map((i) => i.message);
  };

  it("accepts a product whose presentations all have assets", () => {
    expect(messages(valid)).toEqual([]);
  });

  it("rejects a presentation without its asset", () => {
    const assets = {
      hanging: valid.assets.hanging,
      thumbnailUrl: valid.assets.thumbnailUrl,
    };
    expect(messages({ ...valid, assets })).toEqual([
      'Presentation "folded" has no folded asset.',
    ]);
  });

  it("rejects duplicate presentations and duplicate tags", () => {
    expect(
      messages({ ...valid, presentations: ["hanging", "hanging"] }),
    ).toEqual(['Presentation "hanging" is listed twice.']);
    expect(messages({ ...valid, tags: ["hero", "hero"] })).toEqual([
      'Tag "hero" is listed twice.',
    ]);
  });
});
