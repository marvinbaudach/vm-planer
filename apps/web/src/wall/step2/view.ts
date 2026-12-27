import type { Region } from "@vm-planner/wall";
import { FRONT_DROP } from "./geometry.ts";

/** The part of the photo the stage shows, as fractions of the photo; it may reach past its edges. */
export type View = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/** Context kept around the frame on its left, right and top, as a fraction of the photo. */
export const VIEW_MARGIN = 0.06;
/** Room below a fixture "Davor im Raum", which reaches `FRONT_DROP` of the frame's height under it. */
const BOTTOM_EXTRA = 0.015;
/** The photo's ratio before it is loaded, and in a test, where no image loads. */
export const FALLBACK_PHOTO_ASPECT = 8 / 5;

/**
 * The view that fills the stage in step 2: the frame with some context around it. Below the
 * frame there is at least the margin, and more when a fixture in front reaches below it. A view
 * that sticks out to the left or right is slid back into the photo when it is narrower than the
 * photo, so the stage shows no empty ground beside it (the frame stays inside, with less margin
 * on that side). Vertically it is not cut to the photo: a frame at the bottom keeps the room a
 * fixture in front needs, and the stage's ground shows there. So no fixture, tag or handle is
 * cropped.
 */
export function viewOf(region: Region): View {
  const bottom = Math.max(
    VIEW_MARGIN,
    FRONT_DROP * region.height + BOTTOM_EXTRA,
  );
  const width = region.width + 2 * VIEW_MARGIN;
  const x = region.x - VIEW_MARGIN;
  return {
    x: width <= 1 ? Math.min(Math.max(x, 0), 1 - width) : x,
    y: region.y - VIEW_MARGIN,
    width,
    height: region.height + VIEW_MARGIN + bottom,
  };
}

/** The view's width over its height in pixels, for a photo of the given width over height. */
export const viewAspect = (view: View, photoAspect: number): number =>
  (view.width / view.height) * photoAspect;
