import {
  FORMATS,
  rotateY,
  STORE_FORMAT_IDS,
  type StoreFormat,
} from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import { presetZones } from "../../src/domain/preset-zones.ts";
import {
  cameraPose,
  FIELD_OF_VIEW_DEG,
  maxDistanceM,
  maxPolarAngleFor,
  MAX_POLAR_ANGLE,
  MIN_DISTANCE_M,
} from "../../src/scene/camera/presets.ts";

const VIEWPORTS = [
  { fovDeg: FIELD_OF_VIEW_DEG, aspect: 1.6 },
  { fovDeg: FIELD_OF_VIEW_DEG, aspect: 1 },
];

function insideRoom(format: StoreFormat, x: number, z: number, margin = 0) {
  const halfWidth = format.room.widthCm / 200 - margin;
  const halfDepth = format.room.depthCm / 200 - margin;
  return Math.abs(x) <= halfWidth && Math.abs(z) <= halfDepth;
}

describe("cameraPose", () => {
  it("looks at the middle of the room from the street side, above the floor", () => {
    for (const id of STORE_FORMAT_IDS) {
      const format = FORMATS[id];
      for (const viewport of VIEWPORTS) {
        const { position, target } = cameraPose(format, "overview", viewport);
        expect(insideRoom(format, target[0], target[2])).toBe(true);
        expect(position[2]).toBeGreaterThan(target[2]);
        expect(position[1]).toBeGreaterThan(target[1]);
        const distance = Math.hypot(
          ...position.map((v, i) => v - (target[i] ?? 0)),
        );
        expect(distance).toBeGreaterThan(MIN_DISTANCE_M);
        expect(distance).toBeLessThan(maxDistanceM(format));
      }
    }
  });

  it("has a pose for every preset the top bar offers, in every format", () => {
    for (const id of STORE_FORMAT_IDS) {
      const format = FORMATS[id];
      const zones = presetZones(format);
      expect(zones.length).toBeGreaterThan(0);
      for (const zone of zones) {
        for (const viewport of VIEWPORTS) {
          const { position, target } = cameraPose(format, zone, viewport);
          // Targets the zone's fixtures, which stand inside the room.
          expect(insideRoom(format, target[0], target[2])).toBe(true);
          expect(target[1]).toBeCloseTo(1.2);
          // On the fixtures' front side.
          const fixtures = format.fixtures.filter((f) => f.zone === zone);
          const front = fixtures.reduce(
            (sum, f) => {
              const v = rotateY(0, 1, f.rotationY);
              return { x: sum.x + v.x, z: sum.z + v.z };
            },
            { x: 0, z: 0 },
          );
          const away = [position[0] - target[0], position[2] - target[2]];
          const dot = (away[0] ?? 0) * front.x + (away[1] ?? 0) * front.z;
          if (Math.hypot(front.x, front.z) > fixtures.length * 0.25) {
            expect(dot, `${id} ${zone}`).toBeGreaterThan(0);
          }
          // Interior zones are viewed from inside the room; only the window from the street.
          if (zone !== "window") {
            expect(
              insideRoom(format, position[0], position[2]),
              `${id} ${zone}`,
            ).toBe(true);
          } else {
            expect(position[2]).toBeGreaterThan(format.room.depthCm / 200);
          }
          // Never below the target height, so never below the floor.
          expect(position[1]).toBeGreaterThanOrEqual(target[1]);
          const horizontal = Math.hypot(
            position[0] - target[0],
            position[2] - target[2],
          );
          const polar = Math.atan2(horizontal, position[1] - target[1]);
          expect(polar).toBeLessThanOrEqual(MAX_POLAR_ANGLE);
        }
      }
    }
  });

  it("stays at the same pose for equal input, and frames a narrower view from further away", () => {
    const format = FORMATS.flagship;
    const wide = { fovDeg: FIELD_OF_VIEW_DEG, aspect: 2 };
    const narrow = { fovDeg: FIELD_OF_VIEW_DEG, aspect: 1 };
    expect(cameraPose(format, "overview", wide)).toEqual(
      cameraPose(format, "overview", wide),
    );
    const far = (v: typeof wide) =>
      cameraPose(format, "overview", v).position[2];
    expect(far(narrow)).toBeGreaterThan(far(wide));
  });

  it("falls back to the overview for a zone without fixtures", () => {
    const format = FORMATS["shop-in-shop"];
    const missing = (
      [
        "window",
        "entrance",
        "wall-left",
        "wall-back",
        "wall-right",
        "center",
      ] as const
    ).find((zone) => !presetZones(format).includes(zone));
    if (!missing) return;
    expect(
      cameraPose(format, missing, VIEWPORTS[0] ?? { fovDeg: 45, aspect: 1 }),
    ).toEqual(
      cameraPose(format, "overview", VIEWPORTS[0] ?? { fovDeg: 45, aspect: 1 }),
    );
  });
});

describe("maxPolarAngleFor", () => {
  it("keeps the standard limit for a pose that looks down at its target", () => {
    expect(maxPolarAngleFor({ position: [0, 3, 4], target: [0, 1, 0] })).toBe(
      MAX_POLAR_ANGLE,
    );
  });

  it("allows the pitch of a pose that looks up, and no lower", () => {
    const limit = maxPolarAngleFor({
      position: [0, 1.55, 2],
      target: [0, 1.75, 0],
    });
    expect(limit).toBeGreaterThan(MAX_POLAR_ANGLE);
    expect(limit).toBeCloseTo(Math.atan2(2, -0.2));
    // Still above the floor: the camera cannot orbit below the target by more than its pose.
    expect(limit).toBeLessThan(Math.PI);
  });
});
