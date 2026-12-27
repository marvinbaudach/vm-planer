import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { SMALL_CAPS_LABEL } from "../small-caps.ts";
import { MAX_RENDER_NOTE_CHARS } from "../store-types.ts";
import { NOTE_TEXT } from "./text.ts";

type Props = {
  readonly value: string;
  readonly onChange: (text: string) => void;
};

const TEXT_ID = "render-note";
const COUNT_ID = "render-note-count";

/** «Hinweis fürs Rendering»: a free line for the model, sent with every render. */
export function RenderNote({ value, onChange }: Props): ReactElement {
  const t = NOTE_TEXT[useLang()];
  return (
    <div className="mb-3">
      <label htmlFor={TEXT_ID} className={`${SMALL_CAPS_LABEL} block`}>
        {t.label}
      </label>
      <textarea
        id={TEXT_ID}
        value={value}
        maxLength={MAX_RENDER_NOTE_CHARS}
        rows={3}
        aria-describedby={COUNT_ID}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className="mt-2 w-full resize-y rounded-[2px] border border-line bg-surface p-2 text-[13px] leading-[1.5] text-ink"
      />
      <p id={COUNT_ID} className="mt-1 text-right text-xs text-muted">
        {`${String(value.length)} / ${String(MAX_RENDER_NOTE_CHARS)}`}
      </p>
    </div>
  );
}
