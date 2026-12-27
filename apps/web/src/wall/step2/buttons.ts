const BAR_FACE =
  "rounded-[2px] border border-line-strong bg-ground text-[13px] text-ink transition enabled:hover:border-accent enabled:hover:bg-surface enabled:active:scale-[0.98] disabled:opacity-40";
/** Class names of the buttons of step 2's selection bar: 32 px high, the least a finger needs. */
export const BAR_BUTTON = `min-h-8 min-w-8 px-2 ${BAR_FACE}`;
/** A row of adjacent bar buttons with one shared edge and joined outer corners. */
export const BAR_GROUP =
  "flex [&>button+button]:-ml-px [&>button:enabled:hover]:relative [&>button:enabled:hover]:z-10 [&>button]:rounded-none [&>button:first-child]:rounded-l-[2px] [&>button:last-child]:rounded-r-[2px]";
/** The same face in the header, where the row is 36 px high anyway. */
export const HEADER_BUTTON = `min-h-9 px-3 ${BAR_FACE}`;
/** A choice that is on: the same button, filled. */
const BAR_BUTTON_PRESSED =
  "min-h-8 min-w-8 rounded-[2px] border border-accent bg-accent px-2 text-[13px] font-semibold text-ground transition enabled:hover:brightness-110 enabled:active:scale-[0.98] disabled:opacity-40";

export const barChoice = (pressed: boolean): string =>
  pressed ? BAR_BUTTON_PRESSED : BAR_BUTTON;
