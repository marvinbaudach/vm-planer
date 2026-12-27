import type { StoreFormat } from "@vm-planner/core";
import type { Mood } from "../../state/app-state.ts";
import type { PlacedItem } from "../../state/derive.ts";
import { cmToM, vec3ToMeters, type Tuple3 } from "../units.ts";
import {
  HERO_SPOT_ANGLE_DEG,
  HERO_SPOT_PENUMBRA,
  MAX_SHADOW_LIGHTS,
  SPOT_AIM_HEIGHT_M,
  SPOT_ANGLE_DEG,
  SPOT_PENUMBRA,
} from "./constants.ts";
import { kelvinToHex } from "./kelvin.ts";
import { moodLighting } from "./moods.ts";

export type SpotPlan = {
  /** Index in `format.ceilingTrack.positions`; the stable key of the light. */
  index: number;
  /** Metres. */
  position: Tuple3;
  target: Tuple3;
  intensityCd: number;
  color: string;
  angleRad: number;
  penumbra: number;
  castShadow: boolean;
};

function horizontalDistance(a: Tuple3, b: Tuple3): number {
  return Math.hypot(a[0] - b[0], a[2] - b[2]);
}

/** The index of the point nearest to `from`; the lower index wins a tie. */
function nearestIndex(
  from: Tuple3,
  points: readonly Tuple3[],
  skip: ReadonlySet<number> = new Set(),
): number {
  let best = -1;
  let bestDistance = Infinity;
  points.forEach((point, index) => {
    if (skip.has(index)) return;
    const distance = horizontalDistance(from, point);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

/** Where a hero piece is: the slot's point at the slot's reference height, in metres. */
export function heroAimPoint(item: PlacedItem): Tuple3 {
  const { position, referenceHeightCm } = item.slot;
  return [cmToM(position.x), cmToM(referenceHeightCm), cmToM(position.z)];
}

/**
 * Evening: walks the hero aim points in order; each takes the nearest spot not
 * yet taken, a tie going to the lower index. Returns spot index -> aim point.
 */
export function assignHeroSpots(
  spots: readonly Tuple3[],
  aims: readonly Tuple3[],
): ReadonlyMap<number, Tuple3> {
  const taken = new Map<number, Tuple3>();
  for (const aim of aims) {
    const index = nearestIndex(aim, spots, new Set(taken.keys()));
    if (index < 0) break;
    taken.set(index, aim);
  }
  return taken;
}

/** `count` indices spread evenly over `indices`, in their given order. */
function spread(indices: readonly number[], count: number): number[] {
  if (count >= indices.length) return [...indices];
  return Array.from({ length: count }, (_, i) => {
    const picked = indices[Math.floor((i * indices.length) / count)];
    return picked ?? 0;
  });
}

/**
 * Where each ceiling-track spot of `format` looks when it is not a hero spot:
 * the nearest fixture, at `SPOT_AIM_HEIGHT_M`. Index for index with the track.
 */
export function trackAimPoints(format: StoreFormat): Tuple3[] {
  const spots = format.ceilingTrack.positions.map(vec3ToMeters);
  const fixtureAims = fixtureAimPoints(format);
  return spots.map(
    (position) =>
      fixtureAims[nearestIndex(position, fixtureAims)] ?? [
        position[0],
        SPOT_AIM_HEIGHT_M,
        position[2],
      ],
  );
}

function fixtureAimPoints(format: StoreFormat): Tuple3[] {
  return format.fixtures.map((fixture): Tuple3 => {
    const [x, , z] = vec3ToMeters(fixture.position);
    return [x, SPOT_AIM_HEIGHT_M, z];
  });
}

/**
 * The ceiling-track spots of `format` for a mood: where each one points, how
 * bright and which of them cast shadows (never more than `MAX_SHADOW_LIGHTS`,
 * the daylight key light counted in). Deterministic for equal input.
 */
export function planSpots(
  format: StoreFormat,
  heroTargets: readonly PlacedItem[],
  mood: Mood,
): SpotPlan[] {
  const lighting = moodLighting(mood);
  const spots = format.ceilingTrack.positions.map(vec3ToMeters);
  const aims = trackAimPoints(format);
  const heroes = lighting.hero
    ? assignHeroSpots(spots, heroTargets.map(heroAimPoint))
    : new Map<number, Tuple3>();

  // Heroes first, in the order they were assigned; the rest share what is left.
  const budget = MAX_SHADOW_LIGHTS - (lighting.key ? 1 : 0);
  const shadowCandidates = lighting.hero
    ? [...heroes.keys()]
    : lighting.spots.castShadows
      ? spots.map((_, index) => index)
      : [];
  const casters = new Set(spread(shadowCandidates, Math.max(0, budget)));

  return spots.map((position, index): SpotPlan => {
    const hero = heroes.get(index);
    const target: Tuple3 = hero ??
      aims[index] ?? [position[0], SPOT_AIM_HEIGHT_M, position[2]];
    const isHero = hero !== undefined && lighting.hero !== null;
    return {
      index,
      position,
      target,
      intensityCd: isHero
        ? (lighting.hero?.intensityCd ?? 0)
        : lighting.spots.intensityCd,
      color: kelvinToHex(lighting.spots.kelvin),
      angleRad:
        ((isHero ? HERO_SPOT_ANGLE_DEG : SPOT_ANGLE_DEG) * Math.PI) / 180,
      penumbra: isHero ? HERO_SPOT_PENUMBRA : SPOT_PENUMBRA,
      castShadow: casters.has(index),
    };
  });
}
