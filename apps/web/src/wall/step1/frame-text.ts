import { currentLang } from "../lang.ts";
import { FRAME_TEXT } from "./text.ts";

export type FrameStatus = "chosen" | "cleared" | "confirmedEmpty" | "sketch";

export const frameTag = (status: FrameStatus): string | null =>
  status === "chosen" ? FRAME_TEXT[currentLang()].chosenTag : null;

/** Under the stage while the frame can be changed, in German; the page reads `FRAME_TEXT`. */
export const SHAPE_HINT = FRAME_TEXT.de.shapeHint;

/** A frame this close to the top edge (a fraction of the photo) has no room for its tag above. */
const TAG_ROOM = 0.06;
/** The tag's height and the clearance it keeps above the frame so the handles, which reach half their side above the edge, stay free. */
const TAG_ABOVE_PX = 44;

/**
 * Where the frame's tag stands (classes, with its left side). A frame that can be changed has handles on its edge, so
 * the tag keeps clear of them: above the frame, one handle's reach away, or, where the photo's
 * top leaves no room for that, inside the frame below the handle row. A frame that cannot be
 * changed has no handles: the tag sits on the edge.
 */
export function tagPlace(
  editable: boolean,
  top: number,
  boxHeight: number,
): string {
  if (editable) {
    // Inside, the tag also starts past the handles of the left edge.
    return top * boxHeight >= TAG_ABOVE_PX
      ? "left-0 bottom-full mb-4"
      : "left-4 top-4";
  }
  return top < TAG_ROOM ? "left-0 top-0" : "left-0 bottom-full";
}
