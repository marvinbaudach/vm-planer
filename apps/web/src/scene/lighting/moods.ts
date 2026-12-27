import type { Mood } from "../../state/app-state.ts";

/** What a mood does to the room's lights; `spots.ts` and `Lights.tsx` read nothing else. */
export type MoodLighting = {
  environmentIntensity: number;
  /** The fill that stands in for the bounce of white walls: sky colour above, ground colour below. */
  hemisphere: { sky: string; ground: string; intensity: number };
  /** The light sky behind the store and the ground plane around it (sRGB hex); the ground glows by itself. */
  backdrop: { sky: string; ground: string };
  /** The ceiling-track spots; in the evening these are the ones that do not serve a hero piece. */
  spots: {
    kelvin: number;
    intensityCd: number;
    castShadows: boolean;
  };
  /** Evening only: each hero target gets the nearest free spot, brighter and narrower. */
  hero: { intensityCd: number } | null;
  /** The daylight key light, a directional light from the front of the store. */
  key: { kelvin: number; intensity: number } | null;
  /** Light that stands in for what the floor and the front glazing bounce onto ceiling and front wall; no shadows. */
  bounce: { color: string; intensity: number } | null;
};

const WARM_KELVIN = 3800;
const BOUTIQUE_SPOT_KELVIN = 3600;
const SPOT_DAYLIGHT_KELVIN = 6000;
const KEY_DAYLIGHT_KELVIN = 6300;

const MOOD_LIGHTING: Readonly<Record<Mood, MoodLighting>> = {
  boutique: {
    environmentIntensity: 0.22,
    hemisphere: { sky: "#fff4e6", ground: "#e6dccf", intensity: 1.2 },
    backdrop: { sky: "#e6dfd6", ground: "#e9e2d9" },
    spots: { kelvin: BOUTIQUE_SPOT_KELVIN, intensityCd: 40, castShadows: true },
    hero: null,
    key: null,
    bounce: { color: "#ffeed9", intensity: 2 },
  },
  daylight: {
    environmentIntensity: 0.3,
    hemisphere: { sky: "#ffffff", ground: "#e6e6e3", intensity: 1.3 },
    backdrop: { sky: "#e8ecef", ground: "#ecebe8" },
    spots: {
      kelvin: SPOT_DAYLIGHT_KELVIN,
      intensityCd: 15,
      castShadows: false,
    },
    hero: null,
    key: { kelvin: KEY_DAYLIGHT_KELVIN, intensity: 2.6 },
    bounce: { color: "#ffffff", intensity: 3 },
  },
  evening: {
    environmentIntensity: 0.05,
    hemisphere: { sky: "#bdb9b4", ground: "#847e76", intensity: 0.55 },
    backdrop: { sky: "#3a3d45", ground: "#3e4048" },
    spots: { kelvin: WARM_KELVIN, intensityCd: 38, castShadows: false },
    hero: { intensityCd: 320 },
    key: null,
    bounce: null,
  },
};

export function moodLighting(mood: Mood): MoodLighting {
  return MOOD_LIGHTING[mood];
}
