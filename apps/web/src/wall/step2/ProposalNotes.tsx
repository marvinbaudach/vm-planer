import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { SMALL_CAPS_LABEL } from "../small-caps.ts";
import { BLOCK_GAP } from "./Block.tsx";
import { NOTES_TEXT } from "./text.ts";

type Props = {
  /** The notes of the AI's proposal; with none the block is not there. */
  readonly notes: readonly string[];
};

const HEADING_ID = "proposal-notes";

/** "Hinweise der KI": what the AI said about its stocking, a block of its own under the collection. */
export function ProposalNotes({ notes }: Props): ReactElement | null {
  const t = NOTES_TEXT[useLang()];
  if (notes.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby={HEADING_ID} className={BLOCK_GAP}>
      <h2 id={HEADING_ID} className={SMALL_CAPS_LABEL}>
        {t.title}
      </h2>
      <ul className="mt-2 list-disc pl-4 text-[13px] leading-[1.5]">
        {notes.map((note, index) => (
          <li key={`${String(index)}:${note}`}>{note}</li>
        ))}
      </ul>
    </section>
  );
}
