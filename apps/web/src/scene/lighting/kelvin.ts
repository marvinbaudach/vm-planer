const MIN_KELVIN = 1000;
const MAX_KELVIN = 40000;
const BYTE = 255;

function clampByte(value: number): number {
  return Math.min(BYTE, Math.max(0, value));
}

/**
 * Colour of a black body at `kelvin` as sRGB in 0..1 (Tanner Helland's
 * approximation, good for 1000-40000 K). Warm light has more red than blue.
 */
export function kelvinToRgb(kelvin: number): {
  r: number;
  g: number;
  b: number;
} {
  const t = Math.min(MAX_KELVIN, Math.max(MIN_KELVIN, kelvin)) / 100;
  const r = t <= 66 ? BYTE : 329.698727446 * (t - 60) ** -0.1332047592;
  const g =
    t <= 66
      ? 99.4708025861 * Math.log(t) - 161.1195681661
      : 288.1221695283 * (t - 60) ** -0.0755148492;
  const b =
    t >= 66
      ? BYTE
      : t <= 19
        ? 0
        : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return {
    r: clampByte(r) / BYTE,
    g: clampByte(g) / BYTE,
    b: clampByte(b) / BYTE,
  };
}

/** `kelvinToRgb` as a "#rrggbb" string, which three.js reads as sRGB. */
export function kelvinToHex(kelvin: number): string {
  const { r, g, b } = kelvinToRgb(kelvin);
  return `#${[r, g, b]
    .map((channel) =>
      Math.round(channel * BYTE)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
