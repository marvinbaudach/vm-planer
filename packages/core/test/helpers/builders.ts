import {
  mannequin,
  rail,
  table,
  wallShelf,
} from "../../src/data/fixture-builders.ts";
import type { Product, Look, Catalog } from "../../src/schemas/catalog.ts";
import type { Fixture, StoreFormat } from "../../src/schemas/format.ts";
import type {
  Rule,
  RuleSet,
  Scope,
  Selector,
} from "../../src/schemas/rules.ts";
import type { SolveResult } from "../../src/schemas/solution.ts";
import type { Category, Presentation, Tag, Zone } from "../../src/vocab.ts";
import { deriveSlots } from "../../src/slots.ts";

export { mannequin, rail, table, wallShelf };

/** A rail at the origin; tests care about zones and slots, not geometry. */
export function railIn(
  id: string,
  zone: Zone,
  opts: { slots?: number; bar?: number } = {},
): Fixture {
  return rail(
    { id, zone, x: 0, z: 0, rotationY: 0 },
    {
      lengthCm: (opts.slots ?? 8) * 25,
      barHeightCm: opts.bar ?? 180,
      spacingCm: 25,
    },
  );
}

export function tableIn(id: string, zone: Zone, slots = 4): Fixture {
  return table(
    { id, zone, x: 0, z: 0, rotationY: 0 },
    { widthCm: 160, depthCm: 80, heightCm: 80, slots },
  );
}

export function shelfIn(id: string, zone: Zone, levels = [40, 125]): Fixture {
  return wallShelf(
    { id, zone, x: 0, z: 0, rotationY: 0 },
    { widthCm: 100, levelHeightsCm: levels, slotsPerLevel: 2 },
  );
}

export function mannequinIn(id: string, zone: Zone): Fixture {
  return mannequin({ id, zone, x: 0, z: 0, rotationY: 0 });
}

export function makeFormat(fixtures: Fixture[]): StoreFormat {
  return {
    id: "store",
    name: "Test",
    room: { widthCm: 1000, depthCm: 1000, heightCm: 300 },
    openings: [],
    openWalls: [],
    fixtures,
    ceilingTrack: { positions: [] },
  };
}

type ProductOpts = {
  category?: Category;
  lightness?: number;
  tags?: Tag[];
  presentations?: Presentation[];
};

export function product(id: string, opts: ProductOpts = {}): Product {
  return {
    id,
    name: id,
    category: opts.category ?? "top",
    color: { hex: "#808080", lightness: opts.lightness ?? 50 },
    tags: opts.tags ?? [],
    presentations: opts.presentations ?? ["hanging"],
    assets: { thumbnailUrl: `assets/products/${id}/thumbnail.webp` },
  };
}

export function look(id: string, productIds: string[] = []): Look {
  return {
    id,
    name: id,
    productIds,
    modelUrl: `assets/looks/${id}.glb`,
  };
}

export function makeCatalog(products: Product[], looks: Look[] = []): Catalog {
  return { version: "test", products, looks };
}

const src = (id: string, start: number) => ({
  text: `Sentence ${id}`,
  start,
  end: start + `Sentence ${id}`.length,
});

/** Rule builders. `start` orders rules in the guideline; ids double as labels. */
export const rules = {
  gradient: (
    id: string,
    start: number,
    direction: "lightToDark" | "darkToLight",
    zones?: Zone[],
  ): Rule => ({
    id,
    source: src(id, start),
    type: "colorGradient",
    scope: zones ? { zones } : {},
    direction,
  }),
  group: (
    id: string,
    start: number,
    order: Category[],
    zones?: Zone[],
  ): Rule => ({
    id,
    source: src(id, start),
    type: "groupByCategory",
    scope: zones ? { zones } : {},
    order,
  }),
  max: (id: string, start: number, max: number, zones?: Zone[]): Rule => ({
    id,
    source: src(id, start),
    type: "maxPerFixture",
    scope: (zones ? { zones } : {}) satisfies Scope,
    max,
  }),
  hero: (id: string, start: number, selector: Selector = {}): Rule => ({
    id,
    source: src(id, start),
    type: "heroAtEyeLevel",
    selector,
  }),
  zone: (id: string, start: number, selector: Selector, zone: Zone): Rule => ({
    id,
    source: src(id, start),
    type: "zonePlacement",
    selector,
    zone,
  }),
  look: (id: string, start: number, lookId: string, zone: Zone): Rule => ({
    id,
    source: src(id, start),
    type: "lookOnMannequin",
    lookId,
    zone,
  }),
};

export const ruleSet = (...list: Rule[]): RuleSet => ({
  rules: list,
  unsupported: [],
});

/** Lookup helpers over a solve result. */
export function placementOf(result: SolveResult, itemId: string) {
  return result.placements.find((p) =>
    p.kind === "product" ? p.productId === itemId : p.lookId === itemId,
  );
}

export function slotOf(
  format: StoreFormat,
  result: SolveResult,
  itemId: string,
) {
  const placement = placementOf(result, itemId);
  return deriveSlots(format).find((s) => s.id === placement?.slotId);
}

export function reasonIds(result: SolveResult, itemId: string): string[] {
  return placementOf(result, itemId)?.reasons.map((r) => r.ruleId) ?? [];
}

export function messages(result: SolveResult, kind?: string): string[] {
  return result.warnings
    .filter((w) => kind === undefined || w.kind === kind)
    .map((w) => w.message);
}

/** Deep copy of plain JSON-like data. */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

/** Deterministic Fisher-Yates shuffle (mulberry32), so failures reproduce. */
export function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let state = seed;
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    const a = out[i];
    const b = out[j];
    if (a !== undefined && b !== undefined) {
      out[i] = b;
      out[j] = a;
    }
  }
  return out;
}
