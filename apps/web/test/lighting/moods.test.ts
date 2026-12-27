import { describe, expect, it } from "vitest";
import { moodLighting } from "../../src/scene/lighting/moods.ts";
import { MOODS } from "../../src/state/app-state.ts";

describe("moodLighting", () => {
  it("is brightest in daylight, dimmer in boutique warm, dimmest in the evening", () => {
    const [boutique, daylight, evening] = [
      moodLighting("boutique"),
      moodLighting("daylight"),
      moodLighting("evening"),
    ];
    expect(daylight.environmentIntensity).toBeGreaterThan(
      boutique.environmentIntensity,
    );
    expect(boutique.environmentIntensity).toBeGreaterThan(
      evening.environmentIntensity,
    );
    expect(daylight.hemisphere.intensity).toBeGreaterThan(
      boutique.hemisphere.intensity,
    );
    expect(boutique.hemisphere.intensity).toBeGreaterThan(
      evening.hemisphere.intensity,
    );
  });

  it("keeps the evening dark and its hero spots far brighter than the other spots", () => {
    const { environmentIntensity, spots, hero } = moodLighting("evening");
    expect(environmentIntensity).toBeLessThan(0.2);
    expect(hero?.intensityCd).toBeGreaterThan(spots.intensityCd * 5);
  });

  it("gives only the daylight mood a key light", () => {
    expect(
      MOODS.filter((mood) => moodLighting(mood).key !== null),
    ).toStrictEqual(["daylight"]);
  });

  it("makes the boutique spots warmer than the daylight ones", () => {
    expect(moodLighting("boutique").spots.kelvin).toBeLessThan(
      moodLighting("daylight").spots.kelvin,
    );
  });
});
