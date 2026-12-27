import type { Fixture } from "@vm-planner/wall";
import { fixtureBox } from "./geometry.ts";
import { tagText } from "./labels.ts";

/** The photo is 100 / 0.887 em wide: the sketch's font size is 0.887 % of its width. */
const PHOTO_WIDTH_EM = 100 / 0.887;
/**
 * A tag's width is estimated from its text, in the sketch's em. The tag's font is 1.1 em or
 * the 9 px floor, which on a photo of about 540 px (1280 x 720) is 1.9 em; the numbers are
 * those of the floor (152 px measured for "Kleiderstange · vorhanden") with some room, the
 * worst case, so a tag is lifted rather than hidden.
 */
const CHARACTER_EM = 1.3;
const PADDING_EM = 3.4;
/** The sketch's font size is this fraction of the photo's width, a tag's is 1.1 em of it, 9 px at least. */
const SKETCH_EM = 0.00887;
const TAG_FONT_FACTOR = 1.1;
const TAG_FONT_FLOOR_PX = 9;
/** The photo width the numbers above are for: the tag font is the floor, 1.88 sketch ems. */
const WORST_PHOTO_PX = 540;
const WORST_TAG_FONT = TAG_FONT_FLOOR_PX / (SKETCH_EM * WORST_PHOTO_PX);
/** Space kept between two tags in a lane. */
const GAP_EM = 0.8;
/** A tag's height and the space under it and between two lanes, in the tag's own em (`SketchTag`). */
export const TAG_HEIGHT_EM = 2.6;
export const TAG_GAP_EM = 0.6;

type Span = { readonly from: number; readonly to: number };

/** Where a tag goes: its lane, and the top edge of the fixtures it must stand above. */
export type TagPlace = {
  /** 0 is the lowest lane; each lane lifts the tag by one tag's height. */
  readonly lane: number;
  /** How many lanes the tag's group uses: the stack the tag is part of is this many tags high. */
  readonly lanes: number;
  /** A fraction of the region's height: the highest top of the fixtures under the tags of its group. */
  readonly baseline: number;
  /** Where the tag is centred, as a fraction of the region's width: the fixture's centre, kept inside the bounds. */
  readonly centre: number;
};

/** The part of the region's width the stage shows, as fractions of the region's width (left of 0 is outside the region). */
export type Bounds = { readonly left: number; readonly right: number };

/** A length as a part of the region's height plus a number of tag ems; CSS adds them in `calc`. */
export type Edge = { readonly fraction: number; readonly em: number };

/**
 * The top edge of a tag: the higher of where its lane puts it above the baseline (`free`) and
 * the lowest it may be and still leave room for the lanes above it under `ceiling`, the top of
 * what the stage shows as a fraction of the region's height (negative: above the region). The
 * second wins only when the stack would leave the stage; then the whole stack is shifted down
 * by the same amount, so the tags keep their order and never run into each other.
 */
export function tagTop(
  place: Pick<TagPlace, "lane" | "lanes" | "baseline">,
  ceiling: number,
): { readonly free: Edge; readonly floor: Edge } {
  const pitch = TAG_HEIGHT_EM + TAG_GAP_EM;
  return {
    free: {
      fraction: place.baseline,
      em: -(TAG_GAP_EM + place.lane * pitch + TAG_HEIGHT_EM),
    },
    floor: { fraction: ceiling, em: (place.lanes - 1 - place.lane) * pitch },
  };
}

const overlaps = (a: Span, b: Span): boolean => a.from < b.to && b.from < a.to;

/**
 * The tag's font in sketch ems for a photo that is `photoPx` wide: 1.1 em, but never below the
 * 9 px floor. Without a width (not measured yet, a test) it is the floor on the smallest photo
 * the numbers above hold for, the widest a tag gets.
 */
const tagFontEm = (photoPx: number | undefined): number =>
  photoPx === undefined
    ? WORST_TAG_FONT
    : Math.max(TAG_FONT_FACTOR, TAG_FONT_FLOOR_PX / (SKETCH_EM * photoPx));

/**
 * The width of a fixture's tag as `tagLayout` counts it, in the sketch's em. With the photo's
 * width in pixels the estimate follows the real font size, so a tag on a large stage is narrower;
 * without it, the worst case.
 */
export const tagWidthEm = (fixture: Fixture, photoPx?: number): number =>
  ((tagText(fixture).length * CHARACTER_EM + PADDING_EM) * tagFontEm(photoPx)) /
  WORST_TAG_FONT;

/** The fixture's centre as a fraction of the region's width, moved in so the tag stays within the bounds. */
function tagCentre(
  fixture: Fixture,
  regionWidthEm: number,
  bounds: Bounds | undefined,
  photoPx: number | undefined,
): number {
  const box = fixtureBox(fixture);
  const centre = box.left + box.width / 2;
  if (bounds === undefined) {
    return centre;
  }
  const half = tagWidthEm(fixture, photoPx) / 2 / regionWidthEm;
  const lowest = bounds.left + half;
  const highest = bounds.right - half;
  return lowest > highest
    ? (bounds.left + bounds.right) / 2
    : Math.min(Math.max(centre, lowest), highest);
}

const tagSpan = (
  centre: number,
  fixture: Fixture,
  regionWidthEm: number,
  photoPx: number | undefined,
): Span => {
  const half = tagWidthEm(fixture, photoPx) / 2;
  const middle = centre * regionWidthEm;
  return { from: middle - half - GAP_EM / 2, to: middle + half + GAP_EM / 2 };
};

const bodySpan = (fixture: Fixture, regionWidthEm: number): Span => {
  const box = fixtureBox(fixture);
  return {
    from: box.left * regionWidthEm,
    to: (box.left + box.width) * regionWidthEm,
  };
};

/**
 * Where each fixture's tag goes. Tags whose spans run into each other form a group; a group
 * shares one baseline, the highest top among the fixtures under any of its tags, and its tags
 * take the lowest free lane from left to right. So no tag covers a fixture or another tag, and
 * the result depends on the fixtures alone: not on the selection and not on their order. How
 * high the stack may reach is `tagTop`'s concern, not this function's.
 * `regionWidth` is the region's width as a fraction of the photo's. With `bounds` (what the
 * stage shows of the region's width) a tag is moved in until it lies within them, so the stage's
 * edge does not cut it; its width is the estimate below, which is the wider side. `photoPx` is
 * the photo's width on the screen, when it is known: tags are narrower on a large photo, so
 * fewer of them run into each other.
 */
export function tagLayout(
  fixtures: readonly Fixture[],
  regionWidth: number,
  bounds?: Bounds,
  photoPx?: number,
): ReadonlyMap<string, TagPlace> {
  const regionWidthEm = regionWidth * PHOTO_WIDTH_EM;
  const tags = fixtures
    .map((fixture) => {
      const centre = tagCentre(fixture, regionWidthEm, bounds, photoPx);
      return {
        fixture,
        centre,
        span: tagSpan(centre, fixture, regionWidthEm, photoPx),
      };
    })
    .sort(
      (a, b) =>
        a.span.from - b.span.from || a.fixture.id.localeCompare(b.fixture.id),
    );
  const groups: (typeof tags)[] = [];
  for (const tag of tags) {
    const last = groups.at(-1);
    const reach = Math.max(...(last ?? []).map(({ span }) => span.to));
    if (last !== undefined && tag.span.from < reach) {
      last.push(tag);
    } else {
      groups.push([tag]);
    }
  }
  const result = new Map<string, TagPlace>();
  for (const group of groups) {
    const baseline = Math.min(
      ...fixtures
        .filter((fixture) =>
          group.some(({ span }) =>
            overlaps(span, bodySpan(fixture, regionWidthEm)),
          ),
        )
        .map((fixture) => fixtureBox(fixture).top),
    );
    const lanes: Span[][] = [];
    const placed: { id: string; lane: number; centre: number }[] = [];
    for (const { fixture, span, centre } of group) {
      let lane = lanes.findIndex((taken) =>
        taken.every((other) => !overlaps(span, other)),
      );
      if (lane === -1) {
        lane = lanes.length;
        lanes.push([]);
      }
      lanes[lane]?.push(span);
      placed.push({ id: fixture.id, lane, centre });
    }
    for (const { id, lane, centre } of placed) {
      result.set(id, { lane, lanes: lanes.length, baseline, centre });
    }
  }
  return result;
}
