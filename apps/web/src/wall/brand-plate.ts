/** How far the plate reaches past the wordmark left and right, as a multiple of the wordmark's height. */
export const PLATE_SIDE = 0.9;
/** How far it reaches above and below, as a multiple of the wordmark's height. */
export const PLATE_VERTICAL = 0.6;

export type PlateBox = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
};

/** The plate's `#rrggbb` shape, as a brand's data file writes it. */
export const PLATE_COLOUR = /^#[0-9a-f]{6}$/;

/**
 * The plate behind a wordmark whose box is given in square pixels: the box grown by `PLATE_SIDE`
 * of its height left and right and `PLATE_VERTICAL` of it above and below. The plate may reach
 * past the picture.
 */
export function plateBox(box: PlateBox): PlateBox {
  const side = PLATE_SIDE * box.height;
  const vertical = PLATE_VERTICAL * box.height;
  return {
    left: box.left - side,
    top: box.top - vertical,
    width: box.width + 2 * side,
    height: box.height + 2 * vertical,
  };
}

/**
 * The same reach in the wordmark's own box: as a fraction of its width (`x`) and of its height
 * (`y`). The page lays the plate out in percentages of the sign's box, whose proportions are the
 * wordmark's `aspect` (width over height).
 */
export function plateInset(aspect: number): { x: number; y: number } {
  return { x: PLATE_SIDE / aspect, y: PLATE_VERTICAL };
}
