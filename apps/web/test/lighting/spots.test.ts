import { FORMATS, STORE_FORMAT_IDS } from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { MOODS } from "../../src/state/app-state.ts";
import { MAX_SHADOW_LIGHTS } from "../../src/scene/lighting/constants.ts";
import { kelvinToHex } from "../../src/scene/lighting/kelvin.ts";
import { keyLightPlacement } from "../../src/scene/lighting/key-light.ts";
import { moodLighting } from "../../src/scene/lighting/moods.ts";
import {
  assignHeroSpots,
  heroAimPoint,
  planSpots,
} from "../../src/scene/lighting/spots.ts";
import { derive, type PlacedItem } from "../../src/state/derive.ts";
import { appReducer, createInitialState } from "../../src/state/app-state.ts";
import { vec3ToMeters } from "../../src/scene/units.ts";

function viewFor(formatId: (typeof STORE_FORMAT_IDS)[number]) {
  return derive(
    appReducer(createInitialState(), { type: "setFormat", formatId }),
  );
}

describe("assignHeroSpots", () => {
  const spots = [
    [0, 4, 0],
    [5, 4, 0],
    [10, 4, 0],
  ] as const;

  it("gives each aim the nearest spot that is still free", () => {
    const taken = assignHeroSpots(spots, [
      [4, 1.4, 0],
      [3, 1.4, 0],
    ]);
    // The first aim takes spot 1; the second would too, so it takes the next nearest, spot 0.
    expect([...taken.keys()]).toEqual([1, 0]);
  });

  it("breaks a distance tie by the lower spot index", () => {
    const taken = assignHeroSpots(spots, [[2.5, 1.4, 0]]);
    expect([...taken.keys()]).toEqual([0]);
  });

  it("serves only as many aims as there are spots", () => {
    const taken = assignHeroSpots(spots, [
      [0, 1, 0],
      [5, 1, 0],
      [10, 1, 0],
      [7, 1, 0],
    ]);
    expect(taken.size).toBe(3);
  });
});

describe("heroAimPoint", () => {
  it("aims at the slot's reference height, not at its position's y", () => {
    const view = viewFor("flagship");
    const item = view.heroTargets[0];
    expect(item).toBeDefined();
    const [x, y, z] = heroAimPoint(item as PlacedItem);
    expect(x).toBeCloseTo((item as PlacedItem).slot.position.x / 100);
    expect(y).toBeCloseTo((item as PlacedItem).slot.referenceHeightCm / 100);
    expect(z).toBeCloseTo((item as PlacedItem).slot.position.z / 100);
  });
});

describe("planSpots", () => {
  it("has one plan per ceiling-track position, at that position in metres", () => {
    for (const id of STORE_FORMAT_IDS) {
      const view = viewFor(id);
      const plans = planSpots(view.format, view.heroTargets, "boutique");
      expect(plans.map((p) => p.position)).toEqual(
        view.format.ceilingTrack.positions.map(vec3ToMeters),
      );
    }
  });

  it("is deterministic", () => {
    const view = viewFor("flagship");
    for (const mood of MOODS) {
      expect(planSpots(view.format, view.heroTargets, mood)).toEqual(
        planSpots(view.format, view.heroTargets, mood),
      );
    }
  });

  it("never lets more than the cap cast shadows, the key light included", () => {
    for (const id of STORE_FORMAT_IDS) {
      const view = viewFor(id);
      for (const mood of MOODS) {
        const casting = planSpots(view.format, view.heroTargets, mood).filter(
          (p) => p.castShadow,
        ).length;
        const total = casting + (moodLighting(mood).key ? 1 : 0);
        expect(total).toBeLessThanOrEqual(MAX_SHADOW_LIGHTS);
      }
    }
  });

  it("lights every spot alike in boutique warm, with a warm colour", () => {
    const view = viewFor("flagship");
    const plans = planSpots(view.format, view.heroTargets, "boutique");
    expect(new Set(plans.map((p) => p.intensityCd)).size).toBe(1);
    expect(plans.some((p) => p.castShadow)).toBe(true);
    expect(plans[0]?.color).toBe(
      kelvinToHex(moodLighting("boutique").spots.kelvin),
    );
  });

  it("dims the spots in daylight and leaves the shadows to the key light", () => {
    const view = viewFor("flagship");
    const plans = planSpots(view.format, view.heroTargets, "daylight");
    const boutique = planSpots(view.format, view.heroTargets, "boutique");
    expect(plans.every((p) => !p.castShadow)).toBe(true);
    expect(plans[0]?.intensityCd).toBeLessThan(boutique[0]?.intensityCd ?? 0);
    expect(moodLighting("daylight").key).not.toBeNull();
  });

  it("aims one bright, narrow spot at each hero target in the evening", () => {
    const view = viewFor("flagship");
    expect(view.heroTargets.length).toBeGreaterThan(0);
    const plans = planSpots(view.format, view.heroTargets, "evening");
    const bright = plans.filter(
      (p) => p.intensityCd === moodLighting("evening").hero?.intensityCd,
    );
    expect(bright).toHaveLength(
      Math.min(view.heroTargets.length, plans.length),
    );
    const aims = new Set(view.heroTargets.map((t) => heroAimPoint(t).join()));
    for (const plan of bright) {
      expect(aims.has(plan.target.join())).toBe(true);
      expect(plan.castShadow).toBe(true);
    }
    const others = plans.filter((p) => !bright.includes(p));
    for (const plan of others) {
      expect(plan.intensityCd).toBeLessThan(bright[0]?.intensityCd ?? 0);
      expect(plan.angleRad).toBeGreaterThan(bright[0]?.angleRad ?? 0);
    }
  });

  it("points every spot downwards at fixture height, not at the origin", () => {
    for (const id of STORE_FORMAT_IDS) {
      const view = viewFor(id);
      for (const plan of planSpots(view.format, view.heroTargets, "boutique")) {
        expect(plan.target[1]).toBeLessThan(plan.position[1]);
        expect(plan.target[1]).toBeGreaterThan(0);
      }
    }
  });
});

describe("keyLightPlacement", () => {
  it("stands on the street side, above the room, with a frustum covering the floor", () => {
    for (const id of STORE_FORMAT_IDS) {
      const { room } = FORMATS[id];
      const placement = keyLightPlacement(room);
      expect(placement.position[2]).toBeGreaterThan(0);
      expect(placement.position[1]).toBeGreaterThan(room.heightCm / 100);
      expect(placement.shadowExtent * 2).toBeGreaterThanOrEqual(
        Math.max(room.widthCm, room.depthCm) / 100,
      );
      expect(placement.far).toBeGreaterThan(Math.hypot(...placement.position));
    }
  });
});
