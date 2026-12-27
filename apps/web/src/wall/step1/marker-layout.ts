import type { DetectedFixture } from "@vm-planner/wall";

/** A rectangle, top left origin: fractions of the frame, or pixels of it. */
type Rect = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
};

/** Where one entry's label chip goes, in pixels of the frame. */
export type MarkerPlace = { readonly id: string; readonly chip: Rect };

export const CHIP_HEIGHT = 24;
const CHIP_GAP = 2;
/** The chip sits this far in from the top left corner of its area. */
const INSET = 4;
/** A chip keeps this far from the frame's bottom edge, which clears the corner handles. */
const BOTTOM_ROOM = 16;
const CHAR_PX = 6.4;
const CHIP_PADDING_PX = 24;
/** Used until the frame has been measured (and where nothing can be: jsdom). */
export const FALLBACK_SIZE = { width: 400, height: 300 } as const;

/**
 * The area an entry marks as fractions of the frame: its box when detection gave a vertical
 * extent, else the whole height of the frame over its horizontal span.
 */
export function entryArea(entry: DetectedFixture): Rect {
  const { x: left, width, y, height } = entry;
  return y !== undefined && height !== undefined
    ? { left, top: y, width, height }
    : { left, top: 0, width, height: 1 };
}

const STEP = 2;
/** A chip keeps this far from the frame's top edge, which clears the corner handles. */
const TOP_ROOM = 16;

/** `from`, `from + step` ... up to and including `to` (in the direction of `step`). */
function range(from: number, to: number, step: number): readonly number[] {
  const count = Math.max(0, Math.floor((to - from) / step) + 1);
  return Array.from({ length: count }, (_, index) => from + index * step);
}

const chipWidth = (text: string): number =>
  Math.round(text.length * CHAR_PX + CHIP_PADDING_PX);

const apart = (a: Rect, b: Rect): boolean =>
  a.left + a.width + CHIP_GAP <= b.left ||
  b.left + b.width + CHIP_GAP <= a.left ||
  a.top + a.height + CHIP_GAP <= b.top ||
  b.top + b.height + CHIP_GAP <= a.top;

/**
 * Puts each entry's chip at its area's left edge (kept inside the frame) and, from left to right,
 * as near its area's top edge as is free: a chip that would cover another moves down, then up. So two chips never overlap while there is
 * room, however the spans overlap. `texts` gives each entry's chip text; the chip's width is
 * estimated from its length.
 */
export function layoutMarkers(
  entries: readonly DetectedFixture[],
  texts: ReadonlyMap<string, string>,
  frame: { readonly width: number; readonly height: number },
): readonly MarkerPlace[] {
  const placed: MarkerPlace[] = [];
  const sorted = [...entries].sort((a, b) => a.x - b.x);
  for (const entry of sorted) {
    const area = entryArea(entry);
    const width = chipWidth(texts.get(entry.id) ?? "");
    const left = Math.max(
      0,
      Math.min(area.left * frame.width + INSET, frame.width - width),
    );
    const start = Math.max(area.top * frame.height + INSET, TOP_ROOM);
    const lowest = frame.height - BOTTOM_ROOM - CHIP_HEIGHT;
    const at = (top: number): MarkerPlace => ({
      id: entry.id,
      chip: { left, top, width, height: CHIP_HEIGHT },
    });
    const free = (place: MarkerPlace): boolean =>
      placed.every((other) => apart(place.chip, other.chip));
    // Down from its own top edge first, then up (over the area's top) as far as the handles.
    const tops = [
      ...range(start, lowest, STEP),
      ...range(start - STEP, TOP_ROOM, -STEP),
    ];
    const best = tops.map(at).find(free) ?? at(Math.min(start, lowest));
    placed.push(best);
  }
  return placed;
}
