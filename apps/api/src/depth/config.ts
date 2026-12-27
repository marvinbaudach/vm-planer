/** The model file, relative to the models directory. */
export const DEPTH_FILE = "depth_anything_v2_small_int8.onnx";

/** The photo goes in with its short side at this many pixels. */
export const DEPTH_SHORT_SIDE = 518;
/** The long side never goes above this (twice the short side): a 2048 x 10 strip would otherwise ask the model for a 100,000-pixel-wide input. */
export const DEPTH_MAX_LONG_SIDE = 1036;
/** Both sides are rounded to a multiple of this (the model's patch size). */
export const DEPTH_PATCH = 14;
/** ImageNet statistics, per RGB channel. */
export const DEPTH_MEAN: readonly [number, number, number] = [
  0.485, 0.456, 0.406,
];
export const DEPTH_STD: readonly [number, number, number] = [
  0.229, 0.224, 0.225,
];

/** ONNX Runtime threads of the depth session. */
export const DEPTH_THREADS = 2;

/** A fixture's nearness is this percentile of the cells inside its box. */
export const FIXTURE_PERCENTILE = 75;
/** The wall's nearness is this percentile over the region's full height in the box's columns. */
export const WALL_PERCENTILE = 10;
/** A fixture is `front` when its nearness exceeds the wall's by more than this. */
export const FRONT_THRESHOLD = 0.3;

/** The whole depth step of one request, from the moment its boxes are known. */
export const DEPTH_BUDGET_MS = 6000;
