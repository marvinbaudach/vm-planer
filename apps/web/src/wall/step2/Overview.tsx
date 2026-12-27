import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import type { Selection } from "../store-types.ts";
import { Block } from "./Block.tsx";
import type { OverviewRow } from "./labels.ts";
import { OVERVIEW_TEXT } from "./text.ts";

type Props = {
  readonly rows: readonly OverviewRow[];
  readonly onSelect: (selection: Selection) => void;
};

const HEADING_ID = "overview-heading";

/** "Übersicht": every placement on one line; a click selects its slot in the sketch. */
export function Overview({ rows, onSelect }: Props): ReactElement {
  const t = OVERVIEW_TEXT[useLang()];
  return (
    <Block id={HEADING_ID} title={t.title}>
      {rows.length === 0 ? (
        <p className="mt-3 text-muted">{t.empty}</p>
      ) : (
        <ul aria-labelledby={HEADING_ID} className="mt-3 grid gap-2">
          {rows.map((row) => (
            <li
              key={`${row.fixtureId}:${String(row.slotIndex)}`}
              className="animate-fade-in"
            >
              <button
                type="button"
                onClick={() => {
                  onSelect({
                    fixtureId: row.fixtureId,
                    slotIndex: row.slotIndex,
                  });
                }}
                className="block min-h-11 w-full rounded-[2px] border border-line bg-surface px-3 py-1 text-left transition enabled:hover:border-accent enabled:hover:bg-line enabled:active:scale-[0.99]"
              >
                <span className="block">{row.title}</span>
                <span className="block text-xs text-muted">{row.detail}</span>
                {row.reason === undefined ? null : (
                  <span className="block text-xs">{row.reason}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Block>
  );
}
