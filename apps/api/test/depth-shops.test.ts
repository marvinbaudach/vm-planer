import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import type { Depth, Region } from "@vm-planner/wall";
import { createDepthEstimator } from "../src/depth/estimator.ts";
import { depthFilePresent, loadDepthSession } from "../src/depth/session.ts";
import type { DepthSession } from "../src/depth/session.ts";
import { depthMap } from "../src/depth/map.ts";
import { depthMargin, type NearnessMap } from "../src/depth/measure.ts";
import { toWorkingPhoto } from "../src/wall/photo.ts";

/**
 * 13 fixtures, framed by hand on three shop
 * photos (not committed: `probe/cases/*` is ignored), with the margin the int8
 * model gave on 27 Nov 2026. Boxes and regions are fractions of the photo.
 */
type Rect = readonly [x0: number, y0: number, x1: number, y1: number];
type Shop = {
  readonly folder: string;
  readonly region: Rect;
  readonly fixtures: readonly {
    readonly name: string;
    readonly box: Rect;
    readonly truth: Depth;
    readonly margin: number;
  }[];
};

const SHOPS: readonly Shop[] = [
  {
    folder: "laden-regal-tisch",
    region: [0.0, 0.08, 0.95, 0.97],
    fixtures: [
      {
        name: "Regalwand",
        box: [0.28, 0.12, 0.86, 0.5],
        truth: "wall",
        margin: 0.04,
      },
      {
        name: "Schubladenmöbel",
        box: [0.84, 0.44, 0.95, 0.65],
        truth: "wall",
        margin: 0.06,
      },
      {
        name: "Tisch hoch",
        box: [0.33, 0.51, 0.84, 0.63],
        truth: "front",
        margin: 0.51,
      },
      {
        name: "Tisch niedrig",
        box: [0.35, 0.7, 0.82, 0.97],
        truth: "front",
        margin: 0.61,
      },
      {
        name: "Ständer links",
        box: [0.03, 0.35, 0.34, 0.97],
        truth: "front",
        margin: 0.69,
      },
    ],
  },
  {
    folder: "laden-regalwand-kommode",
    region: [0.0, 0.0, 0.87, 0.97],
    fixtures: [
      {
        name: "Regal",
        box: [0.18, 0.12, 0.88, 0.65],
        truth: "wall",
        margin: 0.1,
      },
      {
        name: "Kommode",
        box: [0.18, 0.66, 0.87, 0.97],
        truth: "wall",
        margin: 0.2,
      },
      {
        name: "grüner Beistelltisch",
        box: [0.0, 0.6, 0.19, 0.97],
        truth: "front",
        margin: 0.95,
      },
    ],
  },
  {
    folder: "laden-ablagen-stangen",
    region: [0.0, 0.0, 0.92, 0.95],
    fixtures: [
      {
        name: "Rückwand mit Stange und Ablagen",
        box: [0.33, 0.1, 0.85, 0.4],
        truth: "wall",
        margin: 0.09,
      },
      {
        name: "Jackenständer links",
        box: [0.04, 0.3, 0.34, 0.62],
        truth: "front",
        margin: 0.44,
      },
      {
        name: "Tisch",
        box: [0.21, 0.49, 0.66, 0.83],
        truth: "front",
        margin: 0.64,
      },
      {
        name: "Schuhkarton-Turm",
        box: [0.51, 0.58, 0.68, 0.92],
        truth: "front",
        margin: 0.73,
      },
      {
        name: "Ständer «New in Store»",
        box: [0.68, 0.3, 0.89, 0.92],
        truth: "front",
        margin: 0.74,
      },
    ],
  },
];

/** The tight frame: only the shelf and the dresser of `laden-regalwand-kommode`. */
const TIGHT = {
  folder: "laden-regalwand-kommode",
  region: [0.18, 0.1, 0.88, 0.97],
  boxes: [
    ["Regal", [0.18, 0.12, 0.88, 0.65]],
    ["Kommode", [0.18, 0.66, 0.87, 0.97]],
  ],
} as const;

const WITHIN = 0.05;
const TIMEOUT_MS = 120_000;
const CASES = fileURLToPath(new URL("../probe/cases", import.meta.url));
const MODELS = fileURLToPath(new URL("../models", import.meta.url));

const photoPath = (folder: string): string => `${CASES}/${folder}/photo.jpg`;
const folders = [
  ...new Set([...SHOPS.map((shop) => shop.folder), TIGHT.folder]),
];
const missing = [
  ...(depthFilePresent(MODELS) ? [] : ["the depth model file"]),
  ...folders.filter((folder) => !existsSync(photoPath(folder))).map(photoPath),
];
const available = missing.length === 0;
if (!available) {
  console.warn(
    `depth-shops.test.ts is skipped, missing: ${missing.join(", ")}`,
  );
}

/** A rectangle of photo fractions as a region, and a box in it as fractions of that region. */
const regionOf = ([x0, y0, x1, y1]: Rect): Region => ({
  x: x0,
  y: y0,
  width: x1 - x0,
  height: y1 - y0,
});
const boxIn = (region: Rect, [x0, y0, x1, y1]: Rect) => {
  const width = region[2] - region[0];
  const height = region[3] - region[1];
  return {
    x: (x0 - region[0]) / width,
    y: (y0 - region[1]) / height,
    width: (x1 - x0) / width,
    height: (y1 - y0) / height,
  };
};

describe.skipIf(!available)("the real depth model on the shop photos", () => {
  const maps = new Map<string, NearnessMap>();
  /** The class the estimator gives each box, by folder and region, in box order. */
  const classes = new Map<string, (Depth | undefined)[]>();

  beforeAll(async () => {
    const loaded: DepthSession = await loadDepthSession(MODELS);
    const estimator = createDepthEstimator(MODELS, {
      load: () => Promise.resolve(loaded),
      budgetMs: TIMEOUT_MS,
    });
    if (estimator === undefined) throw new Error("No depth estimator.");
    const classify = async (
      key: string,
      photo: Uint8Array,
      region: Rect,
      boxes: readonly Rect[],
    ): Promise<void> => {
      classes.set(
        key,
        await estimator(
          photo,
          regionOf(region),
        )(boxes.map((box) => boxIn(region, box))),
      );
    };
    for (const folder of folders) {
      // As an upload is: through the working photo, then the same path as detect.
      const photo = new Uint8Array(
        await toWorkingPhoto(new Uint8Array(readFileSync(photoPath(folder)))),
      );
      maps.set(folder, await depthMap(loaded, photo));
      for (const shop of SHOPS.filter((one) => one.folder === folder)) {
        await classify(
          folder,
          photo,
          shop.region,
          shop.fixtures.map((fixture) => fixture.box),
        );
      }
      if (folder === TIGHT.folder) {
        await classify(
          `${folder} (tight)`,
          photo,
          TIGHT.region,
          TIGHT.boxes.map(([, box]) => box),
        );
      }
    }
  }, TIMEOUT_MS);

  const classesOf = (key: string): (Depth | undefined)[] => {
    const found = classes.get(key);
    if (found === undefined) throw new Error(`No classes for ${key}.`);
    return found;
  };

  const mapOf = (folder: string): NearnessMap => {
    const map = maps.get(folder);
    if (map === undefined) throw new Error(`No depth map for ${folder}.`);
    return map;
  };

  for (const shop of SHOPS) {
    describe(shop.folder, () => {
      for (const [index, fixture] of shop.fixtures.entries()) {
        it(`${fixture.name} is ${fixture.truth} (${fixture.margin.toFixed(2)})`, () => {
          const map = mapOf(shop.folder);
          const region = regionOf(shop.region);
          const box = boxIn(shop.region, fixture.box);
          expect(classesOf(shop.folder)[index]).toBe(fixture.truth);
          const margin = depthMargin(map, region, box) ?? NaN;
          expect(margin).toBeGreaterThanOrEqual(fixture.margin - WITHIN);
          expect(margin).toBeLessThanOrEqual(fixture.margin + WITHIN);
        });
      }
    });
  }

  it("keeps the shelf and the dresser on the wall in a tight frame", () => {
    expect(classesOf(`${TIGHT.folder} (tight)`)).toEqual(["wall", "wall"]);
  });
});
