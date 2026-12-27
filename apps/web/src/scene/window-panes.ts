/** The pane rule of a window frame, in metres; the frame is built from it and the street camera looks around it. */

/** Width of the black post at each end of an opening's frame. */
export const FRAME_POST_M = 0.05;
/** Width of the slim bar between two panes. */
export const FRAME_MULLION_M = 0.035;
/** A window is split into panes no wider than this by slim mullions. */
export const FRAME_MAX_PANE_M = 1.4;

/** Absorbs floating-point noise so 4.2 m / 1.4 m is three panes, not four. */
const PANE_ROUNDING_M = 1e-9;

/** How many panes a window of this width is split into: none wider than `FRAME_MAX_PANE_M`. */
export function paneCount(widthM: number): number {
  return Math.max(1, Math.ceil(widthM / FRAME_MAX_PANE_M - PANE_ROUNDING_M));
}

/**
 * Where the mullions of a window stand: their middles along the wall, from
 * the window's centre, left to right. The posts take `FRAME_POST_M` at each
 * end and the panes share what is left equally; one pane has no mullion.
 */
export function mullionOffsets(widthM: number): number[] {
  const panes = paneCount(widthM);
  const innerWidth = widthM - 2 * FRAME_POST_M;
  return Array.from(
    { length: panes - 1 },
    (_, i) => -innerWidth / 2 + (innerWidth * (i + 1)) / panes,
  );
}
