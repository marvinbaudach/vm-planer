import {
  createFixture,
  createProject,
  draftFixture,
  newDraft,
  placeFixture,
  sketchBoxOf,
  type Fixture,
  type Project,
  type Region,
} from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import {
  fixtureBox,
  placementMarks,
  slotBoxes,
} from "../../src/wall/step2/geometry.ts";
import {
  TAG_GAP_EM,
  TAG_HEIGHT_EM,
  tagLayout,
  tagTop,
  tagWidthEm,
  type Edge,
} from "../../src/wall/step2/tag-layout.ts";
import { viewOf } from "../../src/wall/step2/view.ts";

// Backplate 05 as the stage shows it: a 2048 x 1360 photo, a frame of about 46 % x 48 %.
const PHOTO_ASPECT = 2048 / 1360;
const REGION: Region = { x: 0.2, y: 0.06, width: 0.463, height: 0.482 };
const VIEW = viewOf(REGION);
const CEILING = (VIEW.y - REGION.y) / REGION.height;
/** The sketch's font is 0.887 % of the photo's width; a tag's is 1.1 em of it, 9 px at least. */
const SKETCH_EM = 0.00887;
const TAG_FONT_FACTOR = 1.1;
const TAG_FONT_FLOOR_PX = 9;
/** Photo widths in pixels: a wide stage as in the browser check, and a small one. */
const PHOTO_WIDTHS = [400, 540, 800, 1100, 1517, 2048] as const;
/**
 * Below about 850 px (a stage of about 500 px) four tags cannot stand above a shelf's pieces and
 * inside the stage at once; the stage wins, so only these widths pin that tags clear the pieces.
 */
const WIDTHS_CLEAR_OF_PIECES = [1100, 1517, 2048] as const;

type Scale = {
  /** The region's width and height in pixels. */
  readonly width: number;
  readonly height: number;
  /** A tag's em and the sketch's em in pixels. */
  readonly tagEm: number;
  readonly sketchEm: number;
};

const scaleFor = (photoWidth: number): Scale => ({
  width: REGION.width * photoWidth,
  height: (REGION.height * photoWidth) / PHOTO_ASPECT,
  tagEm: Math.max(TAG_FONT_FLOOR_PX, TAG_FONT_FACTOR * SKETCH_EM * photoWidth),
  sketchEm: SKETCH_EM * photoWidth,
});

const px = (edge: Edge, scale: Scale): number =>
  edge.fraction * scale.height + edge.em * scale.tagEm;

type Rect = { left: number; right: number; top: number; bottom: number };

/** The tag boxes of the fixtures in the region's pixels, as the stage lays them out. */
function tagBoxes(
  fixtures: readonly Fixture[],
  scale: Scale,
): ReadonlyMap<string, Rect> {
  const places = tagLayout(fixtures, REGION.width, {
    left: (VIEW.x - REGION.x) / REGION.width,
    right: (VIEW.x + VIEW.width - REGION.x) / REGION.width,
  });
  const boxes = new Map<string, Rect>();
  for (const fixture of fixtures) {
    const place = places.get(fixture.id);
    if (place === undefined) {
      throw new Error(`no place for ${fixture.id}`);
    }
    const { free, floor } = tagTop(place, CEILING);
    const top = Math.max(px(free, scale), px(floor, scale));
    const middle = place.centre * scale.width;
    const half = (tagWidthEm(fixture) / 2) * scale.sketchEm;
    boxes.set(fixture.id, {
      left: middle - half,
      right: middle + half,
      top,
      bottom: top + TAG_HEIGHT_EM * scale.tagEm,
    });
  }
  return boxes;
}

const adopted = (
  id: string,
  type: Fixture["type"],
  x: number,
  width: number,
  y: number,
  height: number,
): Fixture =>
  createFixture({ id, type, origin: "detected", x, width, y, height });

/** Backplate 05 after the detection is adopted: the shelf's box is `sketchBoxOf` of the detected one. */
function backplate05(): readonly Fixture[] {
  const shelf = sketchBoxOf("shelf", 0.33, 0.37);
  return [
    adopted("rail", "rail", 0.043, 0.367, 0.375, 0.625),
    adopted("mannequin", "mannequin", 0.405, 0.11, 0.375, 0.625),
    adopted("table", "table", 0.244, 0.756, 0.66, 0.34),
    adopted("shelf", "shelf", 0.489, 0.468, shelf.y, shelf.height),
  ];
}

const withAdded = (fixtures: readonly Fixture[], id: string): Fixture[] => {
  const project: Project = { ...createProject("p"), fixtures: [...fixtures] };
  return [
    ...placeFixture(project, draftFixture(fixtures, id, newDraft("shelf")))
      .fixtures,
  ];
};

/** The part of a shelf's top row where pieces stand: the marks of a stack of two, the usual most. */
function topRowPieces(shelf: Fixture, scale: Scale): Rect[] {
  const box = fixtureBox(shelf);
  const marks = placementMarks({
    productId: "p",
    display: "folded_stack",
    quantity: 2,
  });
  const highest = Math.min(...marks.map((mark) => mark.top));
  return slotBoxes(shelf)
    .slice(0, shelf.columns)
    .map((slot) => ({
      left: (box.left + slot.left * box.width) * scale.width,
      right: (box.left + (slot.left + slot.width) * box.width) * scale.width,
      top:
        (box.top + (slot.top + slot.height * highest) * box.height) *
        scale.height,
      bottom: (box.top + (slot.top + slot.height) * box.height) * scale.height,
    }));
}

const meets = (a: Rect, b: Rect): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const EPSILON = 1e-6;
const stageTop = (scale: Scale): number => CEILING * scale.height;

const CASES: readonly (readonly [string, readonly Fixture[]])[] = [
  ["(a) backplate 05 as adopted", backplate05()],
  ["(b) backplate 05 with one added shelf", withAdded(backplate05(), "added")],
  ["(c) a single added shelf", withAdded([], "added")],
  [
    "(d) a fixture whose box top is the region's top",
    [adopted("tall", "rail", 0.3, 0.3, 0, 1)],
  ],
];

const SHELF_CASES = CASES.filter(([name]) => /^\((a|c)\)/.test(name));

describe("tags in the stage", () => {
  for (const photoWidth of PHOTO_WIDTHS) {
    const scale = scaleFor(photoWidth);
    for (const [name, fixtures] of CASES) {
      it(`keeps every tag inside the stage: ${name}, photo ${String(photoWidth)} px`, () => {
        for (const [id, box] of tagBoxes(fixtures, scale)) {
          expect(box.top, id).toBeGreaterThanOrEqual(stageTop(scale) - EPSILON);
        }
      });
    }
    for (const [name, fixtures] of SHELF_CASES.filter(() =>
      (WIDTHS_CLEAR_OF_PIECES as readonly number[]).includes(photoWidth),
    )) {
      it(`keeps tags off the pieces of a shelf's top row: ${name}, photo ${String(photoWidth)} px`, () => {
        const boxes = tagBoxes(fixtures, scale);
        for (const shelf of fixtures.filter(({ type }) => type === "shelf")) {
          for (const piece of topRowPieces(shelf, scale)) {
            for (const [id, box] of boxes) {
              expect(meets(box, piece), `${id} over ${shelf.id}`).toBe(false);
            }
          }
        }
      });
    }
  }

  it("pins the three-lane stack on its floors with a tag gap between neighbouring lanes", () => {
    const scale = scaleFor(1517);
    // (c): one tag, far below the stage's top.
    const single = withAdded([], "added");
    const places = tagLayout(single, REGION.width);
    const place = places.get("added");
    expect(place).toBeDefined();
    if (place !== undefined) {
      const { free, floor } = tagTop(place, CEILING);
      expect(px(free, scale)).toBeGreaterThan(px(floor, scale));
    }
    // (a): the shorter names still leave a stack that shifts down; its lanes keep their pitch.
    const fixtures = backplate05();
    const stackPlaces = tagLayout(fixtures, REGION.width);
    const boxes = tagBoxes(fixtures, scale);
    const stack = fixtures.map((fixture) => {
      const place = stackPlaces.get(fixture.id);
      const box = boxes.get(fixture.id);
      if (place === undefined || box === undefined) {
        throw new Error(`No tag placement for ${fixture.id}`);
      }
      return { fixture, place, box };
    });
    expect(stack.map(({ place }) => place.lanes)).toEqual([3, 3, 3, 3]);
    expect(stack.map(({ place }) => place.lane)).toEqual([0, 1, 0, 2]);
    for (const { place, box, fixture } of stack) {
      const { free, floor } = tagTop(place, CEILING);
      expect(px(free, scale), fixture.id).toBeLessThan(px(floor, scale));
      expect(box.top, fixture.id).toBeGreaterThanOrEqual(
        stageTop(scale) - EPSILON,
      );
    }
    const raised = stack.filter(({ place }) => place.lane > 0);
    expect(raised.length).toBeGreaterThan(0);
    for (const current of raised) {
      const below = stack.filter(
        ({ place }) =>
          place.baseline === current.place.baseline &&
          place.lane === current.place.lane - 1,
      );
      expect(below.length, current.fixture.id).toBeGreaterThan(0);
      const nearest = below.reduce((best, candidate) =>
        Math.abs(candidate.box.top - current.box.bottom) <
        Math.abs(best.box.top - current.box.bottom)
          ? candidate
          : best,
      );
      expect(nearest.box.top - current.box.bottom).toBeCloseTo(
        TAG_GAP_EM * scale.tagEm,
        6,
      );
    }
  });
});
