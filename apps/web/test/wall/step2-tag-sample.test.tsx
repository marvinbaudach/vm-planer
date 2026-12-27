import { readFileSync } from "node:fs";
import { join } from "node:path";
import { within } from "@testing-library/react";
import {
  createProject,
  type DetectedFixture,
  type Fixture,
  type Region,
} from "@vm-planner/wall";
import { describe, expect, it, vi } from "vitest";
import { withSampleFixtures } from "../../src/wall/sample.ts";
import { fixtureBox } from "../../src/wall/step2/geometry.ts";
import {
  TAG_GAP_EM,
  TAG_HEIGHT_EM,
  tagLayout,
  tagTop,
  tagWidthEm,
} from "../../src/wall/step2/tag-layout.ts";
import { viewOf } from "../../src/wall/step2/view.ts";
import { installBrowserStubs } from "./step1-mount.tsx";
import { mountStep2 } from "./step2-mount.tsx";

installBrowserStubs();

type SampleFile = {
  readonly region: Region;
  readonly detected: readonly DetectedFixture[];
  readonly added: readonly {
    readonly type: "mannequin";
    readonly x: number;
    readonly depth?: "front";
  }[];
};

const data = JSON.parse(
  readFileSync(
    join(import.meta.dirname, "../../public/wall/sample/sample.json"),
    "utf8",
  ),
) as SampleFile;
const REGION = data.region;
const VIEW = viewOf(REGION);
const PHOTO_ASPECT = 2048 / 1360;
const BOUNDS = {
  left: (VIEW.x - REGION.x) / REGION.width,
  right: (VIEW.x + VIEW.width - REGION.x) / REGION.width,
};
const CEILING = (VIEW.y - REGION.y) / REGION.height;
/** The sketch's font is 0.887 % of the photo's width; a tag's is 1.1 em of it, 9 px at least. */
const SKETCH_EM = 0.00887;
const TAG_FONT_FACTOR = 1.1;
const TAG_FONT_FLOOR_PX = 9;

/**
 * The sample's six fixtures as the sketch holds them: the four of the photo, then the two
 * mannequins (the second in front).
 */
function sampleFixtures(): readonly Fixture[] {
  let counter = 0;
  const base = {
    ...createProject("p"),
    region: REGION,
    detected: [...data.detected],
  };
  return withSampleFixtures(
    base,
    data.added,
    () => `added-${String((counter += 1))}`,
  ).fixtures;
}

/**
 * The photo's width in pixels at a viewport, from the step-2 caps in `layout-vars.ts`: the stage
 * is as high as the viewport leaves room for (`--chrome` and `--bar` of that width, 9 px of room,
 * 300 px at least) and as wide as the view's ratio makes it, which is narrower than the column.
 * 1375 x 724: 724 - 146 - 104 - 9 = 465 px high. 1000 x 650: 650 - 183 - 150 - 9 = 308 px high.
 */
const stageWidth = (stageHeight: number): number =>
  stageHeight * (VIEW.width / VIEW.height) * PHOTO_ASPECT;
const VIEWPORTS = [
  { name: "1375 x 724", photoPx: stageWidth(465) / VIEW.width },
  { name: "1000 x 650", photoPx: stageWidth(308) / VIEW.width },
] as const;

type Rect = { left: number; right: number; top: number; bottom: number };

/** The tags' boxes in the region's pixels, as the stage lays them out at a photo width. */
function tagBoxes(
  fixtures: readonly Fixture[],
  photoPx: number,
): ReadonlyMap<string, Rect> {
  const width = REGION.width * photoPx;
  const height = (REGION.height * photoPx) / PHOTO_ASPECT;
  const sketchEm = SKETCH_EM * photoPx;
  const tagEm = Math.max(TAG_FONT_FLOOR_PX, TAG_FONT_FACTOR * sketchEm);
  const places = tagLayout(fixtures, REGION.width, BOUNDS, photoPx);
  return new Map(
    fixtures.map((fixture) => {
      const place = places.get(fixture.id);
      if (place === undefined) {
        throw new Error(`no place for ${fixture.id}`);
      }
      const { free, floor } = tagTop(place, CEILING);
      const px = (edge: { fraction: number; em: number }): number =>
        edge.fraction * height + edge.em * tagEm;
      const top = Math.max(px(free), px(floor));
      const half = (tagWidthEm(fixture, photoPx) / 2) * sketchEm;
      const middle = place.centre * width;
      return [
        fixture.id,
        {
          left: middle - half,
          right: middle + half,
          top,
          bottom: top + TAG_HEIGHT_EM * tagEm,
        },
      ];
    }),
  );
}

const touches = (a: Rect, b: Rect): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe.each(VIEWPORTS)("the sample's tags at $name", ({ name, photoPx }) => {
  const fixtures = sampleFixtures();
  const boxes = tagBoxes(fixtures, photoPx);
  const width = REGION.width * photoPx;
  const height = (REGION.height * photoPx) / PHOTO_ASPECT;
  const tagEm = Math.max(
    TAG_FONT_FLOOR_PX,
    TAG_FONT_FACTOR * SKETCH_EM * photoPx,
  );
  const boxOf = (fixture: Fixture): Rect => {
    const box = boxes.get(fixture.id);
    if (box === undefined) {
      throw new Error(`no tag for ${fixture.id}`);
    }
    return box;
  };

  it("has six fixtures", () => {
    expect(fixtures.map(({ type }) => type)).toEqual([
      "rail",
      "table",
      "shelf",
      "rail",
      "mannequin",
      "mannequin",
    ]);
  });

  it("keeps every tag inside the stage", () => {
    for (const fixture of fixtures) {
      const box = boxOf(fixture);
      expect(box.left).toBeGreaterThanOrEqual(BOUNDS.left * width - 0.5);
      expect(box.right).toBeLessThanOrEqual(BOUNDS.right * width + 0.5);
      expect(box.top).toBeGreaterThanOrEqual(CEILING * height - 0.5);
    }
  });

  it("lets no two tags overlap", () => {
    for (const [index, fixture] of fixtures.entries()) {
      for (const other of fixtures.slice(index + 1)) {
        expect(
          touches(boxOf(fixture), boxOf(other)),
          `${fixture.id} and ${other.id}`,
        ).toBe(false);
      }
    }
  });

  it("keeps a rail's and a mannequin's tag above its own top and within the measured distance", () => {
    for (const fixture of fixtures.filter(
      ({ type }) => type === "rail" || type === "mannequin",
    )) {
      const box = boxOf(fixture);
      const top = fixtureBox(fixture).top * height;
      expect(box.bottom, fixture.id).toBeLessThanOrEqual(top);
      const pitches = name === "1000 x 650" ? 2.4 : 1.2;
      expect(top - box.bottom, fixture.id).toBeLessThanOrEqual(
        pitches * (TAG_HEIGHT_EM + TAG_GAP_EM) * tagEm,
      );
    }
  });

  it("keeps the right rail at the stage ceiling on the narrow view and orders the front mannequin below it", () => {
    const rail = fixtures.findLast(({ type }) => type === "rail");
    const front = fixtures.find(
      ({ depth, type }) => type === "mannequin" && depth === "front",
    );
    if (rail === undefined || front === undefined) {
      throw new Error("The sample has no right rail or no mannequin in front");
    }
    for (const fixture of [rail, front]) {
      expect(boxOf(fixture).left).toBeGreaterThanOrEqual(
        BOUNDS.left * width - 0.5,
      );
      expect(boxOf(fixture).right).toBeLessThanOrEqual(
        BOUNDS.right * width + 0.5,
      );
    }
    if (name === "1375 x 724") {
      expect(boxOf(rail).top).toBeGreaterThanOrEqual(0);
    } else {
      expect(boxOf(rail).top).toBeCloseTo(CEILING * height);
    }
    expect(boxOf(front).top).toBeGreaterThanOrEqual(boxOf(rail).bottom);
    expect(touches(boxOf(front), boxOf(rail))).toBe(false);
  });
});

it("puts the right rail's tag one lane above its bar at 1375 x 724", () => {
  const fixtures = sampleFixtures();
  const photoPx = VIEWPORTS[0].photoPx;
  const rail = fixtures.findLast(({ type }) => type === "rail");
  if (rail === undefined) {
    throw new Error("The sample has no rail");
  }
  const height = (REGION.height * photoPx) / PHOTO_ASPECT;
  const tagEm = Math.max(
    TAG_FONT_FLOOR_PX,
    TAG_FONT_FACTOR * SKETCH_EM * photoPx,
  );
  const box = tagBoxes(fixtures, photoPx).get(rail.id);
  expect(fixtureBox(rail).top * height - (box?.bottom ?? NaN)).toBeCloseTo(
    (TAG_GAP_EM + 1 * (TAG_HEIGHT_EM + TAG_GAP_EM)) * tagEm,
    3,
  );
});

describe("tagWidthEm", () => {
  const rail = sampleFixtures()[0];
  if (rail === undefined) {
    throw new Error("The sample has no fixture");
  }

  it("is the worst case without a photo width and on the smallest photo it was measured for", () => {
    expect(tagWidthEm(rail, 540)).toBeCloseTo(tagWidthEm(rail), 6);
  });

  it("shrinks on a larger photo and never grows on a smaller one", () => {
    expect(tagWidthEm(rail, 926)).toBeLessThan(tagWidthEm(rail));
    expect(tagWidthEm(rail, 2048)).toBeLessThanOrEqual(tagWidthEm(rail, 926));
    expect(tagWidthEm(rail, 300)).toBeGreaterThanOrEqual(tagWidthEm(rail));
  });
});

describe("the sketch's tags", () => {
  const RAIL_TAG = "Kleiderstange";

  /** The `top` of the right rail's tag, the region's box measured as `regionPx` wide (0: not measurable). */
  async function railTagTop(regionPx: number): Promise<string> {
    const spy = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: Element) {
        const width =
          this.getAttribute("data-testid") === "region" ? regionPx : 0;
        return new DOMRect(0, 0, width, 0);
      });
    try {
      await mountStep2({
        region: REGION,
        detected: [...data.detected],
        fixtures: [...sampleFixtures()],
      });
      const tagLayer = document.querySelector<HTMLElement>("[data-tags]");
      if (tagLayer === null) {
        throw new Error("No tag layer");
      }
      const tags = within(tagLayer)
        .getAllByRole("button", { name: RAIL_TAG })
        .map((button) => button.parentElement)
        .filter((wrapper): wrapper is HTMLElement => wrapper !== null);
      const right = tags.at(-1);
      if (right === undefined) {
        throw new Error("No rail tag");
      }
      return right.style.top;
    } finally {
      spy.mockRestore();
    }
  }

  it("uses one lane above the bar when measured and none in the worst case", async () => {
    const measured = await railTagTop(REGION.width * VIEWPORTS[0].photoPx);
    expect(measured).toMatch(/^max\(26\.47% - 6\.4em,/);
  });

  it("counts the worst case while the box cannot be measured", async () => {
    expect(await railTagTop(0)).toMatch(/^max\(7\.645% - 3\.2em,/);
  });
});
