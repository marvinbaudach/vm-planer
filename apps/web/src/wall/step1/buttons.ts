/** Class names of the buttons of step 1, shared by its components. */
export const PRIMARY_BUTTON =
  "min-h-12 rounded-[2px] bg-accent px-6 font-semibold text-ground transition enabled:hover:brightness-110 enabled:hover:shadow-[0_2px_12px_rgb(220_203_163/0.3)] enabled:active:scale-[0.98] disabled:opacity-40";
export const SECONDARY_BUTTON =
  "min-h-12 rounded-[2px] border border-line-strong bg-transparent px-6 text-ink transition enabled:hover:border-accent enabled:hover:bg-ink/5 enabled:active:scale-[0.98] disabled:opacity-40";

/** One of a group of choices (`aria-pressed`): the chosen one is filled. */
export const toggleButton = (pressed: boolean): string =>
  `min-h-11 flex-1 rounded-[2px] border px-4 transition enabled:active:scale-[0.98] ${pressed ? "border-accent bg-accent text-ground enabled:hover:brightness-110" : "border-line-strong text-ink enabled:hover:border-accent enabled:hover:bg-ink/5"}`;
