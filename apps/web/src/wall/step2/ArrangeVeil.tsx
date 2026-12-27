import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { ProgressEstimate } from "../ProgressEstimate.tsx";
import { BAR_BUTTON } from "./buttons.ts";
import { ARRANGE_VEIL_TEXT } from "./text.ts";

type Props = {
  readonly onCancel: () => void;
};

/** About how long the AI takes to stock a wall; the bar slows to a crawl by then. */
const ARRANGE_SECONDS = 30;

/**
 * Over the stage while the AI stocks the wall: nothing under it can be changed. It says what is
 * going on, shows the estimate and lets the user stop it, which leaves the wall as it was.
 */
export function ArrangeVeil({ onCancel }: Props): ReactElement {
  const t = ARRANGE_VEIL_TEXT[useLang()];
  return (
    <div
      data-testid="arrange-veil"
      aria-live="polite"
      className="absolute inset-0 z-10 grid animate-fade-in place-items-center bg-ground/60"
    >
      <div className="flex w-64 max-w-full flex-col items-center gap-3 bg-surface/90 p-4 text-center">
        <span
          aria-hidden="true"
          className="size-8 animate-spin rounded-full border-2 border-accent border-t-transparent"
        />
        <p>{t.working}</p>
        <ProgressEstimate
          testId="arrange-progress"
          seconds={ARRANGE_SECONDS}
          className="w-full"
        />
        <button type="button" onClick={onCancel} className={BAR_BUTTON}>
          {t.cancel}
        </button>
      </div>
    </div>
  );
}
