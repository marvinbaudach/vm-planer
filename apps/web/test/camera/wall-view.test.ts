import {
  FORMATS,
  fixtureFootprint,
  STORE_FORMAT_IDS,
  type Fixture,
} from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import {
  cameraPose,
  FIELD_OF_VIEW_DEG,
} from "../../src/scene/camera/presets.ts";
import { signPlacement } from "../../src/scene/room/sign-placement.ts";
import { project } from "../helpers/frustum.ts";

/** The canvas shapes of a 1440x900 window (0.86), a 1920x1080 one (1.18) and a wide screen. */
const ASPECTS = [0.86, 1.18, 1.78];
const viewport = (aspect: number) => ({ fovDeg: FIELD_OF_VIEW_DEG, aspect });
/** Heights at which a fixture's floor corners are checked: the foot and the top of a rail's garments. */
const CHECK_HEIGHTS_M = [0.05, 1.6];
/** Shop-in-shop at 0.86: the room is 4 m deep, so the fixtures' outer corners miss the picture by a few per cent. */
const RESIDUAL_NDC = 1.08;

const BACK_WALL = "wall-back";
const backFixtures = (fixtures: readonly Fixture[]) =>
  fixtures.filter((fixture) => fixture.zone === BACK_WALL);

function signCorners(format: (typeof FORMATS)[keyof typeof FORMATS]) {
  const sign = signPlacement(format);
  if (!sign) throw new Error(`${format.id} has no sign`);
  const [x, y, z] = sign.position;
  return [-1, 1].flatMap((sx) =>
    [0, 1].map(
      (sy) =>
        [x + (sx * sign.widthM) / 2, y + sy * sign.capHeightM, z] as const,
    ),
  );
}

function fixtureCorners(fixture: Fixture) {
  const r = fixtureFootprint(fixture);
  return [r.minX, r.maxX].flatMap((x) =>
    [r.minZ, r.maxZ].flatMap((z) =>
      CHECK_HEIGHTS_M.map((y) => [x / 100, y, z / 100] as const),
    ),
  );
}

/** The largest |ndc| of the points, and the smallest depth in front of the camera. */
function reach(
  format: (typeof FORMATS)[keyof typeof FORMATS],
  aspect: number,
  points: readonly (readonly [number, number, number])[],
) {
  const pose = cameraPose(format, BACK_WALL, viewport(aspect));
  const shots = points.map((p) => project(pose, viewport(aspect), p));
  return {
    x: Math.max(...shots.map((s) => Math.abs(s.x))),
    y: Math.max(...shots.map((s) => Math.abs(s.y))),
    depth: Math.min(...shots.map((s) => s.depth)),
  };
}

describe("back wall view", () => {
  it("shows the whole wall sign in every format at every canvas shape", () => {
    for (const id of STORE_FORMAT_IDS) {
      const format = FORMATS[id];
      for (const aspect of ASPECTS) {
        const seen = reach(format, aspect, signCorners(format));
        const label = `${id} @${String(aspect)}`;
        expect(seen.x, label).toBeLessThanOrEqual(1);
        expect(seen.y, label).toBeLessThanOrEqual(1);
        expect(seen.depth, label).toBeGreaterThan(0);
      }
    }
  });

  it("shows the back-wall fixtures of the shop-in-shop too, within a few per cent at the narrowest shape", () => {
    const format = FORMATS["shop-in-shop"];
    const fixtures = backFixtures(format.fixtures);
    expect(fixtures.length).toBeGreaterThan(1);
    for (const aspect of ASPECTS) {
      const seen = reach(format, aspect, fixtures.flatMap(fixtureCorners));
      const label = `@${String(aspect)}`;
      const limit = aspect < 1 ? RESIDUAL_NDC : 1;
      expect(seen.x, label).toBeLessThanOrEqual(limit);
      expect(seen.y, label).toBeLessThanOrEqual(1);
    }
  });

  it("keeps every other fixture out of the sight lines to the sign and the fixtures", () => {
    const format = FORMATS["shop-in-shop"];
    const shown = backFixtures(format.fixtures).flatMap((fixture) => {
      const r = fixtureFootprint(fixture);
      return [r.minX, (r.minX + r.maxX) / 2, r.maxX].map(
        (x) => [x / 100, r.maxZ / 100] as const,
      );
    });
    const signEnds = [signCorners(format)[0], signCorners(format)[3]].flatMap(
      (c) => (c ? [[c[0], c[2]] as const] : []),
    );
    const others = format.fixtures.filter(
      (fixture) => fixture.zone !== BACK_WALL && fixture.type !== "table",
    );
    const steps = 200;
    for (const aspect of ASPECTS) {
      const { position } = cameraPose(format, BACK_WALL, viewport(aspect));
      for (const [px, pz] of [...shown, ...signEnds]) {
        for (let i = 0; i <= steps; i += 1) {
          const t = i / steps;
          const x = (position[0] + (px - position[0]) * t) * 100;
          const z = (position[2] + (pz - position[2]) * t) * 100;
          for (const fixture of others) {
            const r = fixtureFootprint(fixture);
            const inside = x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ;
            expect(
              inside,
              `${fixture.id} @${String(aspect)} towards ${String(px)},${String(pz)}`,
            ).toBe(false);
          }
        }
      }
    }
  });

  it("keeps the camera inside the room and off the fixtures", () => {
    const format = FORMATS["shop-in-shop"];
    for (const aspect of ASPECTS) {
      const { position } = cameraPose(format, BACK_WALL, viewport(aspect));
      expect(Math.abs(position[0])).toBeLessThanOrEqual(
        format.room.widthCm / 200,
      );
      expect(Math.abs(position[2])).toBeLessThanOrEqual(
        format.room.depthCm / 200,
      );
      for (const fixture of format.fixtures) {
        const r = fixtureFootprint(fixture);
        const clear = 30;
        const x = position[0] * 100;
        const z = position[2] * 100;
        const against =
          x > r.minX - clear &&
          x < r.maxX + clear &&
          z > r.minZ - clear &&
          z < r.maxZ + clear;
        expect(against, `${fixture.id} @${String(aspect)}`).toBe(false);
      }
    }
  });
});
