import { FORMATS, fixtureSize, type Fixture } from "@vm-planner/core";
import { Box3, Euler, Mesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  RAIL_FOOT_WIDTH_CM,
  SHELF_LINE_PROTRUSION_CM,
  SHELF_PANEL_OVERHANG_CM,
  SHELF_PANEL_THICKNESS_CM,
  TABLE_BODY_INSET_CM,
  TABLE_TOP_THICKNESS_CM,
} from "../../src/scene/fixtures/dimensions.ts";
import { fixtureParts } from "../../src/scene/fixtures/layout.ts";
import type { FixturePart } from "../../src/scene/fixtures/parts.ts";
import {
  PART_MATERIALS,
  partGeometry,
} from "../../src/scene/fixtures/resources.ts";
import { cmToM } from "../../src/scene/units.ts";

const TOLERANCE_CM = 0.01;
const CM_PER_M = 100;
/** The tallest a mannequin may stand: a figure of about 1.9 m. */
const MAX_MANNEQUIN_HEIGHT_CM = 200;

/** A part's bounding box in the fixture's frame, in cm. */
function boundsOf(part: FixturePart): Box3 {
  const mesh = new Mesh(partGeometry(part.shape));
  const [x, y, z] = part.positionCm;
  mesh.position.set(cmToM(x), cmToM(y), cmToM(z));
  if (part.rotation) mesh.rotation.copy(new Euler(...part.rotation));
  if (part.scale) mesh.scale.set(...part.scale);
  mesh.updateMatrixWorld(true);
  const box = new Box3().setFromObject(mesh);
  return new Box3(
    box.min.clone().multiplyScalar(CM_PER_M),
    box.max.clone().multiplyScalar(CM_PER_M),
  );
}

function unionOf(parts: readonly FixturePart[]): Box3 {
  return parts.reduce((union, part) => union.union(boundsOf(part)), new Box3());
}

function allFixtures(type: Fixture["type"]): Fixture[] {
  return Object.values(FORMATS).flatMap((format) =>
    format.fixtures.filter((fixture) => fixture.type === type),
  );
}

describe("restyled fixture parts", () => {
  it("keep every fixture inside the footprint core reserves for it", () => {
    for (const format of Object.values(FORMATS)) {
      for (const fixture of format.fixtures) {
        const { widthCm, depthCm } = fixtureSize(fixture);
        const box = unionOf(fixtureParts(fixture));
        // A niche's side panels stand outside its width, a rail's feet reach half a foot past its
        // uprights, and a niche's light line stands in front of its depth.
        const sideCm =
          fixture.type === "wallShelf"
            ? SHELF_PANEL_THICKNESS_CM
            : fixture.type === "rail"
              ? RAIL_FOOT_WIDTH_CM / 2
              : 0;
        const frontCm =
          fixture.type === "wallShelf" ? SHELF_LINE_PROTRUSION_CM : 0;
        const where = `${format.id}/${fixture.id}`;
        expect(box.min.x, where).toBeGreaterThanOrEqual(
          -widthCm / 2 - sideCm - TOLERANCE_CM,
        );
        expect(box.max.x, where).toBeLessThanOrEqual(
          widthCm / 2 + sideCm + TOLERANCE_CM,
        );
        expect(box.min.z, where).toBeGreaterThanOrEqual(
          -depthCm / 2 - TOLERANCE_CM,
        );
        expect(box.max.z, where).toBeLessThanOrEqual(
          depthCm / 2 + frontCm + TOLERANCE_CM,
        );
        expect(box.min.y, where).toBeGreaterThanOrEqual(-TOLERANCE_CM);
      }
    }
  });

  it("make a table a solid island: its body meets its top, inset on every side", () => {
    for (const fixture of allFixtures("table")) {
      if (fixture.type !== "table") continue;
      const { widthCm, depthCm, heightCm } = fixture.params;
      const parts = fixtureParts(fixture);
      expect(parts).toHaveLength(2);
      const [top, body] = parts.map(boundsOf);
      expect(top?.max.y).toBeCloseTo(heightCm);
      expect(top?.min.y).toBeCloseTo(heightCm - TABLE_TOP_THICKNESS_CM);
      expect(body?.min.y).toBeCloseTo(0);
      expect(body?.max.y).toBeCloseTo(top?.min.y ?? Number.NaN);
      expect(body?.getSize(new Vector3()).x).toBeCloseTo(
        widthCm - 2 * TABLE_BODY_INSET_CM,
      );
      expect(body?.getSize(new Vector3()).z).toBeCloseTo(
        depthCm - 2 * TABLE_BODY_INSET_CM,
      );
    }
  });

  it("make a wall shelf a niche: glow behind the boards, light lines in front of the panels", () => {
    for (const fixture of allFixtures("wallShelf")) {
      if (fixture.type !== "wallShelf") continue;
      const parts = fixtureParts(fixture);
      const glow = parts.filter((part) => part.material === "glow");
      const boards = parts.filter((part) => part.material === "board");
      const lines = parts.filter((part) => part.material === "line");
      expect(glow).toHaveLength(1);
      expect(lines).toHaveLength(3);
      const glowBox = boundsOf(glow[0] as FixturePart);
      for (const board of boards) {
        // Boards stand in front of the glow, not through it.
        expect(boundsOf(board).max.z).toBeGreaterThan(glowBox.max.z);
      }
      const top = Math.max(...fixture.params.levelHeightsCm);
      expect(glowBox.max.y).toBeCloseTo(top + SHELF_PANEL_OVERHANG_CM);
      for (const line of lines) {
        expect(boundsOf(line).max.z).toBeGreaterThan(
          fixtureSize(fixture).depthCm / 2,
        );
      }
    }
  });

  it("keep a rail slim and its bar where the slots expect it", () => {
    for (const fixture of allFixtures("rail")) {
      if (fixture.type !== "rail") continue;
      const box = unionOf(fixtureParts(fixture));
      expect(box.max.y).toBeCloseTo(fixture.params.barHeightCm + 1.2, 1);
      expect(box.getSize(new Vector3()).z).toBeLessThanOrEqual(
        fixtureSize(fixture).depthCm,
      );
    }
  });

  it("keep a mannequin a standing figure on a base", () => {
    const [fixture] = allFixtures("mannequin");
    if (!fixture) throw new Error("no mannequin in the formats");
    const box = unionOf(fixtureParts(fixture));
    expect(box.min.y).toBeCloseTo(0);
    expect(box.max.y).toBeLessThan(MAX_MANNEQUIN_HEIGHT_CM);
    expect(box.max.y).toBeGreaterThan(MAX_MANNEQUIN_HEIGHT_CM * 0.8);
  });

  it("use only materials that exist", () => {
    for (const format of Object.values(FORMATS)) {
      for (const fixture of format.fixtures) {
        for (const part of fixtureParts(fixture)) {
          expect(PART_MATERIALS[part.material]).toBeDefined();
        }
      }
    }
  });
});
