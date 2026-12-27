/**
 * The two heights the stage caps subtract from the viewport height, as custom properties on the
 * page's root (`App`). Written out whole so that Tailwind finds the classes.
 *
 * - `--chrome`: header, footer and the main column's padding. From 1180 px wide the title, the
 *   steps and the button share one header row (53 px); below, the header has two (90 px). With
 *   the footer's 69 px and the padding's 24 px: 146 px and 183 px.
 * - `--bar`: the selection bar of step 2 under its stage, a fixed height (it scrolls inside itself
 *   when its content is taller, so a notice never moves the stage). Its content: the fixture row
 *   with «Rückgängig» and «Wiederholen» at its right, the slot row, and «Warum hier» (one line each,
 *   32 + 9 + 32 px of buttons, 8 px of padding and the reason's 20 px: 101 px, and 104 px with
 *   room to spare). From a 1280 px viewport on, both rows fit on one line each. Below, the
 *   widest row wraps: three rows, 140 px. Under 1180 px the fixture row (with the group «Höhe»
 *   and the two undo buttons) wraps as well, and with a stack on a table or shelf selected that
 *   makes four rows: 178 px. On a short viewport (under 700 px high) below 1180 px the bar is
 *   150 px, so that the stage keeps its 300 px floor without scrolling the page; the bar then
 *   scrolls inside itself. A notice of up to three lines on top of the reason is more than the
 *   bar holds and scrolls as well.
 */
export const LAYOUT_VARS =
  "[--chrome:183px] min-[1180px]:[--chrome:146px] [--bar:140px] min-[1280px]:[--bar:104px] max-[1180px]:[--bar:178px] max-[1180px]:[@media(max-height:700px)]:[--bar:150px]";

/*
 * The stage caps: how large each stage may get before the page would scroll. All are the
 * viewport height (`100dvh`) minus what stands around the stage. Written out whole, like
 * `LAYOUT_VARS`, so that Tailwind finds the classes.
 */

/**
 * Step 1 with a photo: the image's height. `--chrome`, the button row under the photo (64 px:
 * 16 + 48), the line about the frame's shape (28 px: 8 + 20) and 11 px of room.
 * The sidebar scrolls inside itself, so it never sets the page height.
 */
export const PHOTO_HEIGHT_CAP = "max-h-[calc(100dvh_-_var(--chrome)_-_103px)]";

/**
 * Step 1 without a photo: the width of the 8:5 box, the height cap times 1.6, so the box fits
 * the viewport. Its 260 px of surround is a plain number, not `--chrome`.
 */
export const EMPTY_STAGE_WIDTH_CAP =
  "max-w-[max(320px,calc((100dvh_-_260px)_*_1.6))]";

/** The empty stage of a step that has no picture yet: the width of the 8:5 box. `--chrome` and 5 px of room. */
export const STAGE_WIDTH_CAP =
  "max-w-[max(320px,calc((100dvh_-_var(--chrome)_-_5px)_*_1.6))]";

/**
 * Step 2: the height of the stage, a CSS length. `--chrome`, the selection bar under the stage
 * (`--bar`), its gap of 8 px and 1 px of room. Never lower than 300 px: a viewport that cannot
 * spare that scrolls the page.
 */
export const SKETCH_STAGE_HEIGHT_CAP =
  "max(300px, calc(100dvh - var(--chrome) - var(--bar) - 9px))";

/**
 * Step 3: the height of the two panes, a CSS length. `--chrome` and 5 px of room; never lower
 * than 340 px: a viewport that cannot spare that scrolls the page.
 */
export const RENDER_STAGE_HEIGHT =
  "h-[max(340px,calc(100dvh_-_var(--chrome)_-_5px))]";
