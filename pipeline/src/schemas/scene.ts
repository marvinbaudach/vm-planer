import { z } from "zod";

const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);
const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/**
 * Scene of spike 1, shared by the browser bench (three.js) and the Blender script.
 *
 * Frame: metres, Y up, camera looks towards -Z (three.js convention). The Blender script
 * converts: (x, y, z) -> (x, -z, y). Paths are relative to `viewer/public`.
 */
export const SceneSchema = z.object({
  camera: z.object({
    position: Vec3Schema,
    target: Vec3Schema,
    /** Vertical field of view in degrees. */
    fovDeg: z.number().gt(0).lt(180),
  }),
  floor: z.object({
    widthM: z.number().positive(),
    depthM: z.number().positive(),
    color: HexColorSchema,
  }),
  /** Back wall: a plane at `z`, standing on the floor, centred on x = 0. */
  wall: z.object({
    z: z.number(),
    widthM: z.number().positive(),
    heightM: z.number().positive(),
    color: HexColorSchema,
  }),
  rail: z.object({
    z: z.number(),
    /** Height of the bar's centre line above the floor. */
    heightM: z.number().positive(),
    lengthM: z.number().positive(),
    radiusM: z.number().positive(),
    /** Distance from a garment's hook point (its origin) up to the bar's centre line. */
    hookRiseM: z.number().positive(),
  }),
  garments: z
    .array(
      z.object({
        url: z.string().min(1),
        /** Slot position along the rail (x in metres). */
        x: z.number(),
      }),
    )
    .min(1),
  spot: z.object({
    position: Vec3Schema,
    target: Vec3Schema,
    /** Half-angle of the cone in degrees (three.js `SpotLight.angle`). Blender's spot_size is twice this. */
    angleDeg: z.number().gt(0).lt(90),
    /**
     * 0..1, three.js `SpotLight.penumbra`: full intensity inside `angleDeg * (1 - penumbra)`, a
     * smoothstep in cos(angle) from there to `angleDeg`. This is not Blender's spot_blend,
     * see `blenderSpotBlend`.
     */
    penumbra: z.number().min(0).max(1),
    /** Radius of the light's emitting disc in metres (soft shadows). Blender's shadow_soft_size. */
    radiusM: z.number().min(0),
    /** Blender power in watts. The three.js intensity derives from it, see `spotIntensityCd`. */
    powerW: z.number().positive(),
    color: HexColorSchema,
  }),
  hdri: z.object({ file: z.string().min(1), intensity: z.number().min(0) }),
  render: z.object({
    resolution: z.enum(["720p", "1080p"]),
    timeBudgetS: z.number().positive(),
    sampleTarget: z.number().int().positive(),
  }),
});

export type Scene = z.infer<typeof SceneSchema>;

export const RESOLUTIONS = {
  "720p": [1280, 720],
  "1080p": [1920, 1080],
} as const satisfies Record<
  Scene["render"]["resolution"],
  readonly [number, number]
>;

/**
 * Documented approximation: Blender spots are point lights masked by a cone, so a spot of P watts
 * has the radiant intensity P / (4 pi) W/sr. three.js reads its light intensity as candela, taken
 * here as 1 cd = 1 W/sr. The multiplier absorbs everything this ignores (HDRI scale, exposure,
 * tone mapping) and is tuned by the bench's slider; the value used goes into the results table.
 */
export function spotIntensityCd(powerW: number, multiplier: number): number {
  return (powerW / (4 * Math.PI)) * multiplier;
}

const DEG = Math.PI / 180;

/** Half-angle of the cone where the full intensity ends, in radians (three.js definition). */
export function spotInnerAngleRad(angleDeg: number, penumbra: number): number {
  return angleDeg * DEG * (1 - penumbra);
}

/**
 * Blender's `spot_blend` for the same cone. Blender's falloff is a smoothstep in cos(angle)
 * between cos(half) and cos(half) + blend * (1 - cos(half)), so the inner angle is
 * acos(cos(half) + blend * (1 - cos(half))). Solving for blend with the inner angle of
 * `spotInnerAngleRad` makes both renderers' smoothstep start at the same angle. (three.js
 * smooths between cos(half) and cos(inner), the same curve in cos space.)
 * `blender/spike1.py` implements the same formula.
 */
export function blenderSpotBlend(angleDeg: number, penumbra: number): number {
  const cosHalf = Math.cos(angleDeg * DEG);
  const cosInner = Math.cos(spotInnerAngleRad(angleDeg, penumbra));
  return (cosInner - cosHalf) / (1 - cosHalf);
}
