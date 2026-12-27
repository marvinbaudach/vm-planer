import {
  COLLECTIONS,
  collectionText,
  type CollectionId,
} from "@vm-planner/wall";
import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { Block } from "./Block.tsx";
import { BRAND_TEXT } from "./text.ts";

type Props = {
  readonly active: CollectionId;
  readonly onChoose: (id: CollectionId) => void;
};

const HEADING_ID = "brand-heading";

/**
 * The block «Marke»: one native radio button per collection, two to a row as one joined control
 * (the longest name, «Ralph Lauren», does not fit a segment of four in one row), the active
 * brand's style line under them. Choosing another brand empties the places (`chooseCollection`).
 */
export function BrandBlock({ active, onChoose }: Props): ReactElement {
  const lang = useLang();
  const t = BRAND_TEXT[lang];
  const collection = COLLECTIONS.find(({ id }) => id === active);
  const style =
    collection === undefined
      ? undefined
      : collectionText(collection, lang).style;
  return (
    <Block id={HEADING_ID} title={t.title}>
      <div
        role="radiogroup"
        aria-labelledby={HEADING_ID}
        className="mt-2 grid w-full grid-cols-2 [&>label:nth-child(2n)]:-ml-px [&>label:nth-child(n+3)]:-mt-px"
      >
        {COLLECTIONS.map(({ id, brand }) => (
          <label
            key={id}
            className="relative min-w-0 cursor-pointer first:[&>span]:rounded-tl-[2px] last:[&>span]:rounded-br-[2px] nth-2:[&>span]:rounded-tr-[2px] nth-last-2:[&>span]:rounded-bl-[2px]"
          >
            <input
              type="radio"
              name="brand"
              value={id}
              checked={id === active}
              onChange={() => {
                onChoose(id);
              }}
              className="peer sr-only"
            />
            <span
              className={`flex h-9 items-center justify-center whitespace-nowrap border border-line-strong px-1 text-[13px] transition ${id === active ? "bg-accent font-semibold text-ground" : "bg-ground text-ink hover:bg-surface"} peer-focus-visible:relative peer-focus-visible:z-10 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-checked:bg-accent peer-checked:font-semibold peer-checked:text-ground`}
            >
              {brand}
            </span>
          </label>
        ))}
      </div>
      <p className="text-xs text-muted">{style}</p>
    </Block>
  );
}
