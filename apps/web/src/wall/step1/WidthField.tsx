import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { SMALL_CAPS_LABEL } from "../small-caps.ts";
import { WIDTH_TEXT } from "./text.ts";

type Props = {
  /** The stored width; read once, the field then keeps what is typed. */
  readonly initialMeters: number | undefined;
  readonly onChange: (meters: number | undefined) => void;
};

const FIELD_ID = "region-width-meters";

/** The optional width of the frame in metres. */
export function WidthField({ initialMeters, onChange }: Props): ReactElement {
  const t = WIDTH_TEXT[useLang()];
  return (
    <div className="mt-8">
      <label htmlFor={FIELD_ID} className={SMALL_CAPS_LABEL}>
        {t.label}
      </label>
      <input
        id={FIELD_ID}
        type="number"
        step="0.1"
        defaultValue={initialMeters}
        onChange={(event) => {
          const meters = event.currentTarget.valueAsNumber;
          onChange(Number.isNaN(meters) ? undefined : meters);
        }}
        className="mt-2 min-h-11 w-full rounded-[2px] border border-line-strong bg-surface px-3 text-ink transition hover:border-muted focus:border-accent"
      />
      <p className="mt-1 text-xs text-muted">{t.hint}</p>
    </div>
  );
}
