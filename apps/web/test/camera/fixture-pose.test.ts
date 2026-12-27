import {
  deriveSlots,
  fixtureSize,
  FORMATS,
  rotateY,
  STORE_FORMAT_IDS,
  type Fixture,
  type StoreFormat,
} from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import {
  EYE_HEIGHT_M,
  fixturePose,
  ITEM_HALF_HEIGHT_M,
  MAX_STANDOFF_M,
  MIN_STANDOFF_M,
} from "../../src/scene/camera/fixture-pose.ts";
import {
  cameraPose,
  FIELD_OF_VIEW_DEG,
  maxPolarAngleFor,
  MIN_DISTANCE_M,
} from "../../src/scene/camera/presets.ts";

const VIEWPORTS = [
  { fovDeg: FIELD_OF_VIEW_DEG, aspect: 2.2 },
  { fovDeg: FIELD_OF_VIEW_DEG, aspect: 1.6 },
  { fovDeg: FIELD_OF_VIEW_DEG, aspect: 1 },
  { fovDeg: FIELD_OF_VIEW_DEG, aspect: 0.6 },
];
const EPSILON = 1e-9;

const every: { format: StoreFormat; fixture: Fixture }[] =
  STORE_FORMAT_IDS.flatMap((id) =>
    FORMATS[id].fixtures.map((fixture) => ({ format: FORMATS[id], fixture })),
  );

/**
 * How far the camera stands from the target along the fixture's front
 * direction. A window fixture's camera may also stand beside that line (to
 * clear a mullion); its distance is the part along the line.
 */
function alongFront(
  fixture: Fixture,
  position: readonly number[],
  target: readonly number[],
): number {
  const front = rotateY(0, 1, fixture.rotationY);
  return (
    ((position[0] ?? 0) - (target[0] ?? 0)) * front.x +
    ((position[2] ?? 0) - (target[2] ?? 0)) * front.z
  );
}

function pose(format: StoreFormat, fixture: Fixture, aspect = 1.6) {
  const result = fixturePose(format, fixture.id, {
    fovDeg: FIELD_OF_VIEW_DEG,
    aspect,
  });
  if (!result) throw new Error(`no pose for ${fixture.id}`);
  return result;
}

describe("fixturePose", () => {
  it("has a pose for every fixture of every format", () => {
    expect(every.length).toBeGreaterThan(20);
    for (const { format, fixture } of every) {
      for (const viewport of VIEWPORTS) {
        expect(
          fixturePose(format, fixture.id, viewport),
          `${format.id} ${fixture.id}`,
        ).not.toBeNull();
      }
    }
  });

  it("has none for an unknown fixture, and the camera falls back to the overview", () => {
    const format = FORMATS.flagship;
    const viewport = VIEWPORTS[1] ?? { fovDeg: FIELD_OF_VIEW_DEG, aspect: 1 };
    expect(fixturePose(format, "no-such-fixture", viewport)).toBeNull();
    expect(
      cameraPose(
        format,
        { kind: "fixture", fixtureId: "no-such-fixture" },
        viewport,
      ),
    ).toEqual(cameraPose(format, "overview", viewport));
  });

  it("stands at eye height and looks at the fixture's centre at its mean reference height", () => {
    for (const { format, fixture } of every) {
      const { position, target } = pose(format, fixture);
      expect(position[1], fixture.id).toBe(EYE_HEIGHT_M);
      expect(target[0]).toBeCloseTo(fixture.position.x / 100);
      expect(target[2]).toBeCloseTo(fixture.position.z / 100);
      const heights = deriveSlots(format)
        .filter((slot) => slot.fixtureId === fixture.id)
        .map((slot) => slot.referenceHeightCm);
      const mean = heights.reduce((sum, h) => sum + h, 0) / heights.length;
      expect(target[1], fixture.id).toBeCloseTo(mean / 100);
    }
  });

  it("stands in front of the fixture, on the line along its front direction", () => {
    for (const { format, fixture } of every) {
      const { position, target } = pose(format, fixture);
      const front = rotateY(0, 1, fixture.rotationY);
      const dx = position[0] - target[0];
      const dz = position[2] - target[2];
      expect(dx * front.x + dz * front.z, fixture.id).toBeGreaterThan(0);
      // On the line: no sideways offset, except a window camera in the street
      // (it may step aside for a mullion: see window-view.test.ts).
      if (fixture.zone === "window") continue;
      expect(Math.abs(dx * front.z - dz * front.x), fixture.id).toBeLessThan(
        1e-6,
      );
    }
  });

  it("keeps interior cameras inside the room, and the window's outside, in every viewport", () => {
    for (const { format, fixture } of every) {
      for (const aspect of VIEWPORTS.map((v) => v.aspect)) {
        const { position } = pose(format, fixture, aspect);
        const halfWidth = format.room.widthCm / 200;
        const halfDepth = format.room.depthCm / 200;
        if (fixture.zone === "window") {
          expect(position[2], `${format.id} ${fixture.id}`).toBeGreaterThan(
            halfDepth,
          );
        } else {
          expect(
            Math.abs(position[0]),
            `${format.id} ${fixture.id}`,
          ).toBeLessThan(halfWidth);
          expect(
            Math.abs(position[2]),
            `${format.id} ${fixture.id}`,
          ).toBeLessThan(halfDepth);
        }
      }
    }
  });

  it("stands between the distance bounds from the front face, and further back for a wider fixture", () => {
    for (const { format, fixture } of every) {
      for (const aspect of VIEWPORTS.map((v) => v.aspect)) {
        const { position, target } = pose(format, fixture, aspect);
        const { depthCm } = fixtureSize(fixture);
        const standoff = alongFront(fixture, position, target) - depthCm / 200;
        const label = `${format.id} ${fixture.id} @${String(aspect)}`;
        expect(standoff, label).toBeGreaterThanOrEqual(
          MIN_STANDOFF_M - EPSILON,
        );
        expect(standoff, label).toBeLessThanOrEqual(MAX_STANDOFF_M + EPSILON);
      }
    }
    // A narrow viewport needs more distance for the same width.
    const { format, fixture } = every.find(
      (e) => e.format.id === "flagship" && e.fixture.id === "back-rail-1",
    ) ?? { format: FORMATS.flagship, fixture: FORMATS.flagship.fixtures[0] };
    if (!fixture) throw new Error("flagship has fixtures");
    const away = (aspect: number): number => {
      const { position, target } = pose(format, fixture, aspect);
      return Math.hypot(position[0] - target[0], position[2] - target[2]);
    };
    expect(away(1)).toBeGreaterThan(away(2.2));
  });

  it("stands back as far as allowed for tall fixtures and the mannequin, not closer than for a low one", () => {
    const standoffOf = (formatId: "flagship", fixtureId: string): number => {
      const format = FORMATS[formatId];
      const fixture = format.fixtures.find((f) => f.id === fixtureId);
      if (!fixture) throw new Error(`no fixture ${fixtureId}`);
      const { position, target } = pose(format, fixture, 2.2);
      return (
        alongFront(fixture, position, target) -
        fixtureSize(fixture).depthCm / 200
      );
    };
    // Levels 40 to 165 cm: the width alone would stand too close.
    expect(standoffOf("flagship", "back-shelf")).toBeCloseTo(MAX_STANDOFF_M);
    // A dressed mannequin stands on the floor and is as tall as a person.
    expect(standoffOf("flagship", "entrance-mq")).toBeCloseTo(MAX_STANDOFF_M);
    expect(standoffOf("flagship", "window-mq-1")).toBeCloseTo(MAX_STANDOFF_M);
    // A low plinth keeps the closest view.
    expect(standoffOf("flagship", "window-plinth")).toBeLessThan(
      MIN_STANDOFF_M + 0.1,
    );
  });

  it("keeps the vertical extent of the pieces in view whenever the standoff is not capped", () => {
    for (const { format, fixture } of every) {
      for (const aspect of VIEWPORTS.map((v) => v.aspect)) {
        const { position, target } = pose(format, fixture, aspect);
        const { depthCm } = fixtureSize(fixture);
        const distance = alongFront(fixture, position, target) - depthCm / 200;
        // Capped by the limit, or slid back by a wall (0.4 m margin): not the fit's doing.
        const atWall =
          fixture.zone !== "window" &&
          (Math.abs(position[0]) >= format.room.widthCm / 200 - 0.4 - EPSILON ||
            Math.abs(position[2]) >= format.room.depthCm / 200 - 0.4 - EPSILON);
        if (distance >= MAX_STANDOFF_M - EPSILON || atWall) continue;
        const slots = deriveSlots(format).filter(
          (slot) => slot.fixtureId === fixture.id,
        );
        const lookAngle = Math.atan2(target[1] - position[1], distance);
        for (const slot of slots) {
          const centre = slot.referenceHeightCm / 100;
          const bottom =
            slot.kind === "mannequin" ? 0 : centre - ITEM_HALF_HEIGHT_M;
          for (const y of [bottom, centre + ITEM_HALF_HEIGHT_M]) {
            const angle = Math.atan2(y - position[1], distance);
            expect(
              Math.abs(angle - lookAngle),
              `${format.id} ${fixture.id} @${String(aspect)} y=${String(y)}`,
            ).toBeLessThan((FIELD_OF_VIEW_DEG / 2) * (Math.PI / 180));
          }
        }
      }
    }
  });

  it("never looks at the camera from below the orbit limit the rig applies", () => {
    for (const { format, fixture } of every) {
      const result = pose(format, fixture);
      const horizontal = Math.hypot(
        result.position[0] - result.target[0],
        result.position[2] - result.target[2],
      );
      const polar = Math.atan2(
        horizontal,
        result.position[1] - result.target[1],
      );
      expect(polar, fixture.id).toBeLessThanOrEqual(maxPolarAngleFor(result));
      // The camera is above the floor, and the orbit distance is a legal one.
      expect(result.position[1]).toBeGreaterThan(0);
      expect(
        Math.hypot(horizontal, result.position[1] - result.target[1]),
      ).toBeGreaterThan(MIN_DISTANCE_M);
    }
  });

  it("is what cameraPose returns for the fixture variant", () => {
    const { format, fixture } = every[0] ?? {
      format: FORMATS.flagship,
      fixture: FORMATS.flagship.fixtures[0],
    };
    if (!fixture) throw new Error("flagship has fixtures");
    const viewport = VIEWPORTS[1] ?? { fovDeg: FIELD_OF_VIEW_DEG, aspect: 1 };
    expect(
      cameraPose(format, { kind: "fixture", fixtureId: fixture.id }, viewport),
    ).toEqual(fixturePose(format, fixture.id, viewport));
  });
});
