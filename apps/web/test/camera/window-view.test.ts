import {
  fixtureFootprint,
  FORMATS,
  STORE_FORMAT_IDS,
  type Fixture,
  type StoreFormat,
} from "@vm-planner/core";
import { describe, expect, it } from "vitest";
import {
  fixturePose,
  MANNEQUIN_BODY_DEPTH_M,
  MANNEQUIN_OVERHANG_M,
} from "../../src/scene/camera/fixture-pose.ts";
import { FIELD_OF_VIEW_DEG } from "../../src/scene/camera/presets.ts";
import { frameBars } from "../../src/scene/room/frames.ts";
import { openingPlacements } from "../../src/scene/wall-geometry.ts";

/** Canvas shapes from a 1280x720 window (0.86) to a wide screen. A much narrower one (0.6) cannot clear the Store plinth within the search range. */
const ASPECTS = [0.86, 1.18, 1.78, 2.2];
/** A bar this thin and tall is a post or a mullion; heads and transoms are not. */
const THIN_BAR_M = 0.1;
const TALL_BAR_M = 1;

const windowFixtures: { format: StoreFormat; fixture: Fixture }[] =
  STORE_FORMAT_IDS.flatMap((id) =>
    FORMATS[id].fixtures
      .filter((fixture) => fixture.zone === "window")
      .map((fixture) => ({ format: FORMATS[id], fixture })),
  );

type Point = readonly [number, number];
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1];

/** The floor rectangle of the subject: a table is its footprint; a dressed mannequin is a slab with its coat's width and body depth. */
function subjectCorners(fixture: Fixture): Point[] {
  const r = fixtureFootprint(fixture);
  const dressed = fixture.type === "mannequin";
  const grow = dressed ? MANNEQUIN_OVERHANG_M : 0;
  const [x0, x1] = [r.minX / 100 - grow, r.maxX / 100 + grow];
  const middle = (r.minZ + r.maxZ) / 200;
  const half = dressed ? MANNEQUIN_BODY_DEPTH_M / 2 : (r.maxZ - r.minZ) / 200;
  return [
    [x0, middle - half],
    [x0, middle + half],
    [x1, middle - half],
    [x1, middle + half],
  ];
}

/**
 * The share of the subject's width that the frame of its window hides, seen
 * from the camera: all four footprint corners are projected through the
 * plane of the wall, and the posts, mullions and the wall beyond the posts
 * (from the real `frameBars`) are laid over the stretch they cover.
 */
function hiddenShare(
  format: StoreFormat,
  fixture: Fixture,
  camera: Point,
): number {
  const corners = subjectCorners(fixture);
  const centre: Point = [fixture.position.x / 100, fixture.position.z / 100];
  const opening = openingPlacements(format).find((o) => {
    const origin: Point = [o.position[0], o.position[2]];
    const along: Point = [Math.cos(o.rotationY), -Math.sin(o.rotationY)];
    return (
      o.kind === "window" &&
      Math.abs(dot(sub(centre, origin), along)) <= o.width / 2
    );
  });
  if (!opening) throw new Error(`no window around ${fixture.id}`);
  const origin: Point = [opening.position[0], opening.position[2]];
  const along: Point = [
    Math.cos(opening.rotationY),
    -Math.sin(opening.rotationY),
  ];
  const inward: Point = [
    Math.sin(opening.rotationY),
    Math.cos(opening.rotationY),
  ];
  const out = sub(camera, origin);
  const spans = corners.map((corner) => {
    const into = sub(corner, origin);
    // Where the line camera -> corner crosses the plane of the wall.
    const t = -dot(out, inward) / (dot(into, inward) - dot(out, inward));
    return dot(out, along) + t * (dot(into, along) - dot(out, along));
  });
  const min = Math.min(...spans);
  const max = Math.max(...spans);
  // Every post and mullion has depth, which shows as width in an oblique view.
  const place = (x: number, z: number): number => {
    const into: Point = [
      along[0] * x + inward[0] * z,
      along[1] * x + inward[1] * z,
    ];
    const t = -dot(out, inward) / (dot(into, inward) - dot(out, inward));
    return dot(out, along) + t * (dot(into, along) - dot(out, along));
  };
  const blockers = [
    { from: -Infinity, to: -opening.width / 2 },
    { from: opening.width / 2, to: Infinity },
    ...frameBars("window", opening.width, opening.height)
      .filter((bar) => bar.size[0] <= THIN_BAR_M && bar.size[1] >= TALL_BAR_M)
      .map((bar) => {
        const seen = [-1, 1].flatMap((sx) =>
          [-1, 1].map((sz) =>
            place(
              bar.center[0] + (sx * bar.size[0]) / 2,
              bar.center[2] + (sz * bar.size[2]) / 2,
            ),
          ),
        );
        return { from: Math.min(...seen), to: Math.max(...seen) };
      }),
  ];
  // Union of the blockers over the subject's stretch.
  const clipped = blockers
    .map((b) => ({ from: Math.max(min, b.from), to: Math.min(max, b.to) }))
    .filter((b) => b.to > b.from)
    .sort((x, y) => x.from - y.from);
  let hidden = 0;
  let reached = -Infinity;
  for (const b of clipped) {
    hidden += Math.max(0, b.to - Math.max(b.from, reached));
    reached = Math.max(reached, b.to);
  }
  return hidden / (max - min);
}

function poseOf(format: StoreFormat, fixture: Fixture, aspect: number) {
  const pose = fixturePose(format, fixture.id, {
    fovDeg: FIELD_OF_VIEW_DEG,
    aspect,
  });
  if (!pose) throw new Error(`no pose for ${fixture.id}`);
  return pose;
}

/** The shares with the camera where it stands, and on the fixture's axis (the pose before any shift). */
function shares(format: StoreFormat, fixture: Fixture, aspect: number) {
  const { position } = poseOf(format, fixture, aspect);
  return {
    chosen: hiddenShare(format, fixture, [position[0], position[2]]),
    onAxis: hiddenShare(format, fixture, [
      fixture.position.x / 100,
      position[2],
    ]),
  };
}

/** The least that counts as nothing hidden: a hair of a bar's edge, under half a per cent of the subject's width. */
const CLEAR = 0.005;
/**
 * Tables and plinths the frame cannot clear in any pose within the search
 * range. Measured upper bounds of the share of their width that a bar hides
 * at the chosen pose, at every aspect below (worst: 4.8 per cent, the Flagship
 * plinth at 1.78 and 2.2; Store plinth 4.5 per cent).
 */
const TABLE_SHARE_BOUND = 0.05;

describe("window detail views", () => {
  it("has window fixtures to test", () => {
    expect(windowFixtures.length).toBeGreaterThan(4);
  });

  it("shows every dressed mannequin clear of the frame, in every format and canvas shape", () => {
    const mannequins = windowFixtures.filter(
      ({ fixture }) => fixture.type === "mannequin",
    );
    expect(mannequins.length).toBeGreaterThan(2);
    for (const { format, fixture } of mannequins) {
      for (const aspect of ASPECTS) {
        const { chosen } = shares(format, fixture, aspect);
        expect(
          chosen,
          `${format.id} ${fixture.id} @${String(aspect)}`,
        ).toBeLessThan(CLEAR);
      }
    }
  });

  it("never hides more of a table than the axis does, and no more than the measured bound", () => {
    const tables = windowFixtures.filter(
      ({ fixture }) => fixture.type === "table",
    );
    expect(tables.length).toBeGreaterThan(1);
    for (const { format, fixture } of tables) {
      for (const aspect of ASPECTS) {
        const { chosen, onAxis } = shares(format, fixture, aspect);
        const label = `${format.id} ${fixture.id} @${String(aspect)}`;
        expect(chosen, label).toBeLessThanOrEqual(onAxis + 1e-9);
        expect(chosen, label).toBeLessThan(TABLE_SHARE_BOUND);
      }
    }
  });

  it("keeps the target on the fixture and the camera in the street", () => {
    for (const { format, fixture } of windowFixtures) {
      const pose = poseOf(format, fixture, 1.18);
      expect(pose.target[0]).toBeCloseTo(fixture.position.x / 100);
      expect(pose.target[2]).toBeCloseTo(fixture.position.z / 100);
      expect(pose.position[2]).toBeGreaterThan(format.room.depthCm / 200);
    }
  });

  it("stands on the fixture's axis where nothing is in the way", () => {
    const stays = [
      ["flagship", "window-mq-2"],
      ["store", "window-mq"],
    ] as const;
    for (const [formatId, fixtureId] of stays) {
      const format = FORMATS[formatId];
      const fixture = format.fixtures.find((f) => f.id === fixtureId);
      if (!fixture) throw new Error(`no fixture ${fixtureId}`);
      for (const aspect of ASPECTS) {
        expect(
          poseOf(format, fixture, aspect).position[0],
          `${fixtureId} @${String(aspect)}`,
        ).toBeCloseTo(fixture.position.x / 100);
      }
    }
  });

  it("steps aside for the flagship mannequin that stands behind a mullion", () => {
    const format = FORMATS.flagship;
    const fixture = format.fixtures.find((f) => f.id === "window-mq-1");
    if (!fixture) throw new Error("no window-mq-1");
    const { chosen, onAxis } = shares(format, fixture, 0.86);
    expect(onAxis).toBeGreaterThan(CLEAR);
    expect(chosen).toBeLessThan(CLEAR);
    expect(
      Math.abs(
        poseOf(format, fixture, 0.86).position[0] - fixture.position.x / 100,
      ),
    ).toBeGreaterThan(0.2);
  });
});
