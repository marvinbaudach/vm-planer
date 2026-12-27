import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { KEEP_TOGGLE_TEXT } from "./text.ts";

type Props = {
  readonly keep: boolean;
  /** The accessible name of the pair: which fixture it is about. */
  readonly label: string;
  readonly onChange: (keep: boolean) => void;
};

const side = (pressed: boolean, removal: boolean): string =>
  `min-h-9 px-2 text-xs transition enabled:active:bg-line ${pressed ? `disabled:opacity-100 ${removal ? "bg-ink font-semibold text-ground enabled:hover:brightness-90" : "bg-accent font-semibold text-ground enabled:hover:brightness-110"}` : "text-muted enabled:hover:bg-line enabled:hover:text-ink disabled:opacity-60"}`;

/** "Behalten | Entfernen": both outcomes in words; the pressed one is the choice. */
export function KeepToggle({ keep, label, onChange }: Props): ReactElement {
  const t = KEEP_TOGGLE_TEXT[useLang()];
  return (
    <div
      role="group"
      aria-label={label}
      className="flex shrink-0 overflow-hidden rounded-[2px] border border-line-strong"
    >
      <button
        type="button"
        aria-pressed={keep}
        onClick={() => {
          onChange(true);
        }}
        className={side(keep, false)}
      >
        {t.keep}
      </button>
      <button
        type="button"
        aria-pressed={!keep}
        onClick={() => {
          onChange(false);
        }}
        className={`${side(!keep, true)} border-l border-line-strong`}
      >
        {t.remove}
      </button>
    </div>
  );
}
