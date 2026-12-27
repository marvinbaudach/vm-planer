import { Color, MathUtils, MeshPhysicalMaterial } from "three";

const ROUGHNESS = 0.9;
const SHEEN = 1;
const SHEEN_ROUGHNESS = 0.8;
/**
 * How far the sheen colour is pulled towards white: a little for dark fabrics,
 * which keeps their hue (navy stays navy, black stays black) yet still catches a
 * rim; more for light ones. Linear luminance up to `SHEEN_LIGHT_LUMINANCE` blends.
 */
const SHEEN_LIGHTEN_DARK = 0.06;
const SHEEN_LIGHTEN_LIGHT = 0.3;
const SHEEN_LIGHT_LUMINANCE = 0.25;
/**
 * Light fabrics are drawn up to 10 % darker than their colour (between these
 * two luminances), so cream beside a white wall keeps an edge.
 */
const LIGHT_ALBEDO_SCALE = 0.9;
const LIGHT_ALBEDO_FROM_LUMINANCE = 0.4;
const LIGHT_ALBEDO_TO_LUMINANCE = 0.75;

/** Relative luminance of a colour in the (linear) working space. */
function luminance({ r, g, b }: Color): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const materials = new Map<string, MeshPhysicalMaterial>();

/**
 * One shared fabric material per colour. Meshes that use it carry
 * `dispose={null}`; there are only as many as the collection has colours.
 */
export function fabricMaterial(hex: string): MeshPhysicalMaterial {
  const cached = materials.get(hex);
  if (cached) return cached;
  const color = new Color(hex);
  const lighten = MathUtils.lerp(
    SHEEN_LIGHTEN_DARK,
    SHEEN_LIGHTEN_LIGHT,
    MathUtils.smoothstep(luminance(color), 0, SHEEN_LIGHT_LUMINANCE),
  );
  const albedo = color
    .clone()
    .multiplyScalar(
      MathUtils.lerp(
        1,
        LIGHT_ALBEDO_SCALE,
        MathUtils.smoothstep(
          luminance(color),
          LIGHT_ALBEDO_FROM_LUMINANCE,
          LIGHT_ALBEDO_TO_LUMINANCE,
        ),
      ),
    );
  const created = new MeshPhysicalMaterial({
    color: albedo,
    roughness: ROUGHNESS,
    sheen: SHEEN,
    sheenRoughness: SHEEN_ROUGHNESS,
    sheenColor: color.clone().lerp(new Color("#ffffff"), lighten),
  });
  materials.set(hex, created);
  return created;
}
