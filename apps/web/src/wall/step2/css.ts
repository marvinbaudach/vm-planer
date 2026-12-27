const PERCENT = 100;

/** A fraction as a CSS percentage. */
export const percent = (fraction: number): string =>
  `${String(fraction * PERCENT)}%`;
