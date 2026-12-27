import {
  deriveSlots,
  FORMATS,
  rotateY,
  type Fixture,
  type Slot,
} from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { fixtureParts } from "../../src/scene/fixtures/layout.ts";
import type { FixturePart } from "../../src/scene/fixtures/parts.ts";

const TOLERANCE_CM = 0.01;

/** A slot's position in its fixture's local frame (cm). */
function localPosition(slot: Slot, fixture: Fixture) {
  const dx = slot.position.x - fixture.position.x;
  const dz = slot.position.z - fixture.position.z;
  const { x, z } = rotateY(dx, dz, -fixture.rotationY);
  return { x, y: slot.position.y - fixture.position.y, z };
}

function boxTop(part: FixturePart): number {
  if (part.shape.kind !== "box") return Number.NaN;
  return part.positionCm[1] + part.shape.sizeCm[1] / 2;
}

function coversXZ(part: FixturePart, x: number, z: number): boolean {
  if (part.shape.kind !== "box") return false;
  const [sx, , sz] = part.shape.sizeCm;
  return (
    Math.abs(x - part.positionCm[0]) <= sx / 2 + TOLERANCE_CM &&
    Math.abs(z - part.positionCm[2]) <= sz / 2 + TOLERANCE_CM
  );
}

describe("fixture layout agrees with core's slots", () => {
  for (const format of Object.values(FORMATS)) {
    const fixtures = new Map(format.fixtures.map((f) => [f.id, f]));
    for (const slot of deriveSlots(format)) {
      it(`${format.id}: ${slot.id} lies on its fixture's geometry`, () => {
        const fixture = fixtures.get(slot.fixtureId);
        expect(fixture).toBeDefined();
        const local = localPosition(slot, fixture as Fixture);
        const parts = fixtureParts(fixture as Fixture);

        if (slot.kind === "hanging") {
          const bar = parts.find(
            (p) =>
              p.shape.kind === "cylinder" &&
              p.rotation !== undefined &&
              Math.abs(p.positionCm[1] - local.y) < TOLERANCE_CM,
          );
          expect(bar).toBeDefined();
          expect(local.z).toBeCloseTo(0, 6);
          const half =
            (bar?.shape.kind === "cylinder" ? bar.shape.heightCm : 0) / 2;
          expect(Math.abs(local.x)).toBeLessThanOrEqual(half);
        } else if (slot.kind === "folded") {
          const surface = parts.find(
            (p) =>
              Math.abs(boxTop(p) - local.y) < TOLERANCE_CM &&
              coversXZ(p, local.x, local.z),
          );
          expect(surface).toBeDefined();
        } else {
          expect(local.x).toBeCloseTo(0, 6);
          expect(local.y).toBeCloseTo(0, 6);
          expect(local.z).toBeCloseTo(0, 6);
          const lowest = Math.min(...parts.map((p) => p.positionCm[1]));
          expect(lowest).toBeGreaterThanOrEqual(0);
        }
      });
    }
  }

  it("builds every fixture type with parts above the floor", () => {
    const types = new Set<string>();
    for (const format of Object.values(FORMATS)) {
      for (const fixture of format.fixtures) {
        types.add(fixture.type);
        const parts = fixtureParts(fixture);
        expect(parts.length, fixture.id).toBeGreaterThan(0);
        for (const part of parts) {
          expect(part.positionCm[1], fixture.id).toBeGreaterThan(0);
        }
      }
    }
    expect([...types].sort()).toEqual([
      "mannequin",
      "rail",
      "table",
      "wallShelf",
    ]);
  });
});
