const HEX_PATTERN = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

const D65_WHITE_Y = 1;
const LAB_EPSILON = 216 / 24389;
const LAB_KAPPA = 24389 / 27;

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** CIELAB L* (D65) of an sRGB hex colour such as `#B08A5E`. */
export function cielabLightness(hex: string): number {
  const match = HEX_PATTERN.exec(hex);
  if (!match) throw new Error(`Not an sRGB hex colour: ${hex}`);
  const [r = 0, g = 0, b = 0] = match
    .slice(1, 4)
    .map((part) => srgbToLinear(parseInt(part, 16)));
  const y = (0.2126 * r + 0.7152 * g + 0.0722 * b) / D65_WHITE_Y;
  return y > LAB_EPSILON ? 116 * Math.cbrt(y) - 16 : LAB_KAPPA * y;
}
