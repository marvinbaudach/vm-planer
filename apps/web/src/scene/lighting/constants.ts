/**
 * Every light, shadow and post-processing number of the live view. They start
 * from the bench's values (`pipeline/viewer/src/bench/LiveScene.tsx`); a
 * spike-1 finding changes this file and nothing else.
 */

/** The HDRI committed by the scaffold; the file is served from `public/`. */
export const ENVIRONMENT_FILE = "/env/photo_studio_loft_hall_1k.hdr";

/** At most this many lights cast shadows, the daylight key light included. */
export const MAX_SHADOW_LIGHTS = 4;
export const SHADOW_MAP_SIZE = 1024;
export const SHADOW_BIAS = -0.0004;
export const SHADOW_NORMAL_BIAS = 0.02;
/** Spot shadow cameras see no further than a ceiling-to-floor throw plus a margin. */
export const SPOT_SHADOW_NEAR_M = 0.3;
export const SPOT_SHADOW_FAR_M = 8;

/** Physical falloff: intensities are in candela. */
export const LIGHT_DECAY = 2;

/** Spots look at a fixture at this height, in metres (hanging garments, shelves). */
export const SPOT_AIM_HEIGHT_M = 1.3;
/** Half-angle of the cone of an ordinary track spot. */
export const SPOT_ANGLE_DEG = 38;
export const SPOT_PENUMBRA = 0.5;
/** Half-angle of a spot that picks out one hero piece in the evening mood. */
export const HERO_SPOT_ANGLE_DEG = 14;
export const HERO_SPOT_PENUMBRA = 0.6;

/** The key light of the daylight mood: its direction from the room centre, before normalising. */
export const KEY_DIRECTION: readonly [number, number, number] = [0.2, 0.9, 1];
/** How far the key light sits from the room centre, in room sizes. */
export const KEY_DISTANCE_FACTOR = 1.3;
export const KEY_SHADOW_RADIUS = 3;
export const KEY_SHADOW_NEAR_M = 0.5;

/**
 * Where the bounce light comes from, relative to the room centre, before
 * normalising: below, behind and to the right, so it lights the ceiling, the
 * front wall and the right wall, which the key light does not reach.
 */
export const BOUNCE_DIRECTION: readonly [number, number, number] = [
  -0.6, -0.8, -0.5,
];
export const BOUNCE_DISTANCE_M = 10;

/**
 * Effects. The tone-mapping mode is a `ToneMappingMode` value of the
 * `postprocessing` package, named here as a plain string so this file stays free
 * of imports; `Effects.tsx` maps it. Khronos PBR Neutral keeps whites white and
 * garment colours true; "AGX" is one word away.
 */
export const TONE_MAPPING: "NEUTRAL" | "AGX" = "NEUTRAL";
export const EFFECTS_MULTISAMPLING = 4;
export const AO_RADIUS_M = 0.7;
export const AO_DISTANCE_FALLOFF = 1;
export const AO_INTENSITY = 1.5;
export const BLOOM_INTENSITY = 0.12;
export const BLOOM_THRESHOLD = 0.9;

/**
 * The ground is lit by itself (emissive, black albedo) and not by the lights:
 * spots aimed into the open front would otherwise throw pools onto the ground
 * outside. Its colour and the sky's come from the mood (`moods.ts`).
 */
/** Side of the square ground plane, in metres; it reaches past the camera's far plane. */
export const GROUND_SIZE_M = 400;
/** The ground sits this far below the floor, so the two never z-fight. */
export const GROUND_DROP_M = 0.02;

/** The neutral stand-in environment used while the HDRI loads and when it fails. */
export const FALLBACK_ENVIRONMENT_RESOLUTION = 256;
