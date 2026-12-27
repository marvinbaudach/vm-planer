import { MAX_KELVIN, MIN_KELVIN, type Light } from "@vm-planner/wall";

/** The two layers over the sketch: a warm or cool colour multiplied in, and black on top. */
export type Tint = {
  /** `rgb(r, g, b)`, used with `mix-blend-mode: multiply`. */
  readonly color: string;
  readonly colorOpacity: number;
  readonly shadeOpacity: number;
};

const COLOR_OPACITY = 0.35;
const SHADE_AT_MIN_INTENSITY = 0.55;
const PERCENT = 100;

/** Rounds a channel that runs linearly from `from` at 2700 K to `to` at 6500 K. */
const channel = (from: number, to: number, t: number): number =>
  Math.round(from + (to - from) * t);

/** The prototype's formula: `rgb(255 - 60t, 205 + 20t, 150 + 105t)` with `t` from 0 to 1. */
export function tintFor(light: Light): Tint {
  const t = (light.kelvin - MIN_KELVIN) / (MAX_KELVIN - MIN_KELVIN);
  return {
    color: `rgb(${String(channel(255, 195, t))}, ${String(channel(205, 225, t))}, ${String(channel(150, 255, t))})`,
    colorOpacity: COLOR_OPACITY,
    shadeOpacity:
      ((PERCENT - light.intensity) / PERCENT) * SHADE_AT_MIN_INTENSITY,
  };
}
