import {
  catalog,
  FORMATS,
  TEMPLATE_IDS,
  type TemplateId,
} from "@vm-planner/core";
import { Box3 } from "three";
import { describe, expect, it } from "vitest";
import { dressingFor } from "../../src/scene/garments/dressing.ts";
import { fabricMaterial } from "../../src/scene/garments/fabric.ts";
import {
  HANGER_GEOMETRY,
  HANGER_MATERIAL,
  HANGER_WIDTH_M,
  HOOK_RADIUS_M,
} from "../../src/scene/garments/hanger.ts";
import {
  SHOULDER_DROP_M,
  templateGeometry,
} from "../../src/scene/garments/templates.ts";
import { RAIL_BAR_RADIUS_CM } from "../../src/scene/fixtures/dimensions.ts";
import { MANNEQUIN_SHOULDER_HEIGHT_CM } from "../../src/scene/fixtures/dimensions.ts";

function boxOf(id: TemplateId): Box3 {
  const geometry = templateGeometry(id);
  geometry.computeBoundingBox();
  return geometry.boundingBox as Box3;
}

const HANGING = TEMPLATE_IDS.filter((id) => id !== "folded-stack");

/** Metres of free hang below a bar: the floor, or the next rail of a double hang. */
function smallestFreeHang(): number {
  const clearances: number[] = [];
  for (const format of Object.values(FORMATS)) {
    const stacks = new Map<string, number[]>();
    for (const fixture of format.fixtures) {
      if (fixture.type !== "rail") continue;
      const key = `${String(fixture.position.x)},${String(fixture.position.z)}`;
      stacks.set(key, [...(stacks.get(key) ?? []), fixture.params.barHeightCm]);
    }
    for (const bars of stacks.values()) {
      const sorted = [...bars].sort((a, b) => a - b);
      sorted.forEach((bar, i) => {
        clearances.push(bar - (sorted[i - 1] ?? 0));
      });
    }
  }
  return Math.min(...clearances) / 100;
}
const BEVEL_TOLERANCE_M = 0.02;

describe("template geometry", () => {
  it("builds every template once and shares it", () => {
    for (const id of TEMPLATE_IDS) {
      expect(templateGeometry(id)).toBe(templateGeometry(id));
    }
  });

  it("hangs every hanging template below the bar, clear of the floor and of a rail below", () => {
    for (const id of HANGING) {
      const box = boxOf(id);
      expect(box.max.y, id).toBeLessThanOrEqual(0);
      expect(box.max.y, id).toBeGreaterThan(
        -SHOULDER_DROP_M - BEVEL_TOLERANCE_M,
      );
      expect(-box.min.y, id).toBeLessThan(smallestFreeHang());
      expect(-box.min.y, id).toBeGreaterThan(0.5);
    }
  });

  it("centres hanging templates on the hook point and keeps them flat", () => {
    for (const id of HANGING) {
      const box = boxOf(id);
      expect(box.min.x + box.max.x, id).toBeCloseTo(0, 6);
      expect(box.min.z + box.max.z, id).toBeCloseTo(0, 6);
      expect(box.max.z - box.min.z, id).toBeLessThan(0.1);
    }
  });

  it("sizes each category plausibly", () => {
    const width = (id: TemplateId) => boxOf(id).max.x - boxOf(id).min.x;
    const height = (id: TemplateId) => boxOf(id).max.y - boxOf(id).min.y;
    expect(height("hanging-jacket")).toBeGreaterThan(height("hanging-top"));
    expect(height("hanging-dress")).toBeGreaterThan(height("hanging-jacket"));
    expect(width("hanging-jacket")).toBeGreaterThan(width("hanging-top"));
    expect(width("hanging-trousers")).toBeLessThan(width("hanging-top"));
  });

  it("stands the folded stack on y = 0 and keeps it inside a 40 cm slot", () => {
    const box = boxOf("folded-stack");
    expect(box.min.y).toBeCloseTo(0, 6);
    expect(box.max.y).toBeGreaterThan(0.08);
    expect(box.max.y).toBeLessThan(0.2);
    expect(box.max.x - box.min.x).toBeLessThan(0.4);
    expect(box.max.z - box.min.z).toBeLessThan(0.4);
  });
});

describe("fabric material", () => {
  it("is shared per colour and rough with sheen", () => {
    const a = fabricMaterial("#B08A5E");
    expect(fabricMaterial("#B08A5E")).toBe(a);
    expect(fabricMaterial("#1C1C1E")).not.toBe(a);
    expect(a.roughness).toBeCloseTo(0.9, 6);
    expect(a.sheen).toBeGreaterThan(0);
    expect(a.color.getHexString()).toBe(
      fabricMaterial("#B08A5E").color.getHexString(),
    );
  });
});

describe("dark fabric", () => {
  it("keeps its hue in the sheen and stays darker than a light fabric's", () => {
    const navy = fabricMaterial("#1F2940").sheenColor;
    const black = fabricMaterial("#18181A").sheenColor;
    const cream = fabricMaterial("#F1EBDD").sheenColor;
    expect(navy.b).toBeGreaterThan(navy.r);
    expect(navy.b).toBeGreaterThan(black.b);
    expect(black.r + black.g + black.b).toBeLessThan(0.3);
    expect(cream.r + cream.g + cream.b).toBeGreaterThan(2);
  });
});

describe("dressing on the mannequin", () => {
  it("keeps every garment of every look between the floor and the head", () => {
    for (const look of catalog.looks) {
      for (const productId of look.productIds) {
        const product = catalog.products.find((p) => p.id === productId);
        expect(product, productId).toBeDefined();
        if (!product) continue;
        const templateId = product.assets.hanging?.templateId;
        expect(templateId, productId).toBeDefined();
        if (!templateId) continue;
        const { position, scale } = dressingFor(product.category);
        const box = boxOf(templateId);
        const top = position[1] + box.max.y * scale[1];
        const bottom = position[1] + box.min.y * scale[1];
        expect(bottom, productId).toBeGreaterThan(0);
        expect(top, productId).toBeLessThan(
          MANNEQUIN_SHOULDER_HEIGHT_CM / 100 + 0.1,
        );
      }
    }
  });

  it("puts the shoulder line of tops and outerwear on the figure's shoulders", () => {
    for (const category of ["outerwear", "knit", "top", "dress"] as const) {
      const { position, scale } = dressingFor(category);
      const shoulderLine = position[1] - SHOULDER_DROP_M * scale[1];
      expect(shoulderLine, category).toBeCloseTo(
        MANNEQUIN_SHOULDER_HEIGHT_CM / 100,
        6,
      );
    }
  });
});

describe("hanger", () => {
  const box = (): Box3 => {
    HANGER_GEOMETRY.computeBoundingBox();
    return HANGER_GEOMETRY.boundingBox as Box3;
  };

  it("hooks over the bar: the hook rises above the bar's centre line, clear of the bar", () => {
    const { max, min } = box();
    const barRadiusM = RAIL_BAR_RADIUS_CM / 100;
    expect(HOOK_RADIUS_M).toBeGreaterThan(barRadiusM);
    expect(max.y).toBeGreaterThan(barRadiusM);
    expect(max.y).toBeLessThan(HOOK_RADIUS_M + 0.01);
    // The hook straddles the bar's centre line across the bar (the bar runs along z).
    expect(min.x).toBeLessThan(-barRadiusM);
    expect(max.x).toBeGreaterThan(barRadiusM);
    expect(min.z).toBeLessThan(0);
    expect(max.z).toBeGreaterThan(0);
  });

  it("carries the garment below the hook: shoulders as wide as a coat hanger, level with the shoulder line", () => {
    const { max, min } = box();
    expect(max.x - min.x).toBeCloseTo(HANGER_WIDTH_M, 2);
    expect(min.x + max.x).toBeCloseTo(0, 2);
    expect(min.y).toBeLessThan(-SHOULDER_DROP_M);
    expect(min.y).toBeGreaterThan(-SHOULDER_DROP_M - 0.05);
  });

  it("is slim and black", () => {
    const { max, min } = box();
    expect(max.z - min.z).toBeLessThan(0.04);
    const { r, g, b } = HANGER_MATERIAL.color;
    expect(Math.max(r, g, b)).toBeLessThan(0.05);
  });
});
