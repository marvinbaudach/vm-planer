/**
 * Dimensions and colours of the room shell: walls, ceiling, floor, window and
 * door frames, ceiling tracks. Light numbers live in `../lighting/constants.ts`.
 */

export const WALL_COLOR = "#f3f1ed";
export const CEILING_COLOR = "#f7f6f3";
export const WALL_ROUGHNESS = 0.95;
export const CEILING_ROUGHNESS = 0.95;
/** Black powder-coated metal: frames, tracks, spot housings. */
export const BLACK_METAL_COLOR = "#1b1b1d";

/** Oak planks, 9 x 54 cm, laid in a herringbone. */
export const PLANK_WIDTH_CM = 9;
export const PLANK_LENGTH_CM = 54;
/** The tile repeats after this many herringbone periods; more periods hide the repeat better. */
export const FLOOR_TILE_PERIODS = 3;
export const FLOOR_TEXTURE_PX = 2048;
export const FLOOR_ROUGHNESS = 0.6;
export const FLOOR_SEED = 20_261_121;

/** Oak, as HSL: hue in degrees, saturation and lightness in percent; planks vary around it. */
export const OAK_HUE = 34;
export const OAK_SATURATION = 22;
export const OAK_LIGHTNESS = 70;
export const OAK_HUE_SPREAD = 3;
export const OAK_SATURATION_SPREAD = 3;
export const OAK_LIGHTNESS_SPREAD = 4;
/** The joints between planks. */
export const OAK_JOINT_COLOR = "#8a7658";
export const OAK_JOINT_PX = 1.2;
export const OAK_GRAIN_LINES = 4;
export const OAK_GRAIN_ALPHA = 0.07;

/** Window and door frames: head, transom, depth; sizes in metres. Posts and mullions: `../window-panes.ts`. */
export const FRAME_DEPTH_M = 0.1;
export const FRAME_HEAD_M = 0.06;
/** A window taller than this gets a horizontal transom at `FRAME_TRANSOM_HEIGHT_M`. */
export const FRAME_TRANSOM_MIN_OPENING_M = 2.8;
export const FRAME_TRANSOM_HEIGHT_M = 2.45;

/** Ceiling tracks: positions closer than this to a line are on it, in cm. */
export const TRACK_LINE_TOLERANCE_CM = 20;
/** Spots on one line farther apart than this are not on the same bar, in cm. */
export const TRACK_MAX_GAP_CM = 320;
/** A line of just two spots counts as parallel to a wall if its direction is this close to an axis (sine of the angle). */
export const TRACK_PAIR_AXIS_TOLERANCE = 0.1;
/** A bar reaches this far beyond its first and last spot. */
export const TRACK_OVERHANG_CM = 30;
/** A spot that shares its line with no other gets a bar this long. */
export const TRACK_STUB_LENGTH_CM = 60;
export const TRACK_SECTION_CM = 3;
/** The bar sits flush under the ceiling. */
export const TRACK_GAP_CM = 0.4;
export const SPOT_HEAD_RADIUS_CM = 3.2;
export const SPOT_HEAD_LENGTH_CM = 11;
export const SPOT_LENS_RADIUS_CM = 2.6;
export const SPOT_LENS_THICKNESS_CM = 0.4;
export const SPOT_STEM_RADIUS_CM = 1;
export const SPOT_LENS_EMISSIVE = "#fff4e2";
export const SPOT_LENS_EMISSIVE_INTENSITY = 3;

/** The wall sign: letters of the brand on the back wall, above the fixtures. */
export const SIGN_COLOR = "#1f1f21";
export const SIGN_ROUGHNESS = 0.5;
export const SIGN_METALNESS = 0.2;
/** How deep the letters stand, and how far the wall is from their back, in metres. */
export const SIGN_DEPTH_M = 0.025;
export const SIGN_WALL_GAP_M = 0.004;
/** Wanted capital height; it shrinks when the free band of the wall is lower, in cm. */
export const SIGN_CAP_HEIGHT_CM = 34;
/** Below this capital height the sign is left out, in cm. */
export const SIGN_MIN_CAP_HEIGHT_CM = 16;
/** The sign uses at most this share of the free band's height. */
export const SIGN_MAX_BAND_SHARE = 0.6;
/** Where in the free band the sign's spare height goes below it: 0 sits it on the fixtures, 1 under the ceiling. */
export const SIGN_BAND_BIAS = 0.15;
/** Clearance above the highest fixture and below the ceiling (ceiling tracks), in cm. */
export const SIGN_FIXTURE_CLEARANCE_CM = 14;
export const SIGN_CEILING_GAP_CM = 30;
/** The sign never starts lower than this, in cm. */
export const SIGN_MIN_BOTTOM_CM = 190;
/** A fixture counts as standing at the back wall when its footprint is this close to it, in cm. */
export const BACK_WALL_BAND_CM = 60;
/** A hanger's hook and a standing mannequin's head reach this far above the bar or the base, in cm. */
export const RAIL_HOOK_HEIGHT_CM = 6;
export const MANNEQUIN_TOP_CM = 190;
/** Something stands on a table, this far above its top, in cm. */
export const TABLE_GOODS_HEIGHT_CM = 60;
