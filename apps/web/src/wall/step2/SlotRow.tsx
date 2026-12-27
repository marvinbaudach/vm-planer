import {
  displaysForProduct,
  quantityRange,
  type Display,
  type Fixture,
  type Product,
} from "@vm-planner/wall";
import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { BAR_BUTTON, barChoice } from "./buttons.ts";
import { dressHint } from "./dressing.ts";
import { displayName, productName, slotName } from "./labels.ts";
import { SLOT_ROW_TEXT } from "./text-bar.ts";

type Props = {
  readonly fixture: Fixture;
  readonly slotIndex: number;
  readonly products: readonly Product[];
  readonly onDisplay: (display: Display) => void;
  readonly onQuantity: (quantity: number) => void;
  readonly onClear: () => void;
};

/** The second row of the bar: what is on the selected slot, and what can change about it. */
export function SlotRow({
  fixture,
  slotIndex,
  products,
  onDisplay,
  onQuantity,
  onClear,
}: Props): ReactElement {
  const t = SLOT_ROW_TEXT[useLang()];
  const placement = fixture.slots[slotIndex] ?? null;
  const range = placement === null ? null : quantityRange(placement.display);
  return (
    <div className="mt-1 flex animate-fade-in flex-wrap items-center gap-1 border-t border-line pt-1">
      <span className="mr-1 font-semibold">{slotName(fixture, slotIndex)}</span>
      {placement === null ? (
        <span className="text-muted">
          {fixture.type === "mannequin" ? dressHint() : t.empty}
        </span>
      ) : (
        <>
          <span className="mr-1">
            {productName(products, placement.productId)}
          </span>
          {displaysForProduct(fixture.type, placement.productId).map(
            (display) => (
              <button
                key={display}
                type="button"
                aria-pressed={placement.display === display}
                onClick={() => {
                  onDisplay(display);
                }}
                className={barChoice(placement.display === display)}
              >
                {displayName(display)}
              </button>
            ),
          )}
          {range !== null && range.min < range.max ? (
            <span className="flex items-center gap-1">
              <button
                type="button"
                aria-label={t.fewer}
                disabled={placement.quantity <= range.min}
                onClick={() => {
                  onQuantity(placement.quantity - 1);
                }}
                className={`${BAR_BUTTON} size-8 px-0`}
              >
                −
              </button>
              <span>{t.pieces(placement.quantity)}</span>
              <button
                type="button"
                aria-label={t.more}
                disabled={placement.quantity >= range.max}
                onClick={() => {
                  onQuantity(placement.quantity + 1);
                }}
                className={`${BAR_BUTTON} size-8 px-0`}
              >
                +
              </button>
            </span>
          ) : null}
          <button type="button" onClick={onClear} className={BAR_BUTTON}>
            {t.clear}
          </button>
        </>
      )}
    </div>
  );
}
