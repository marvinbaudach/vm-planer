import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { SLOT_ROW_TEXT } from "./text-bar.ts";

type Props = {
  /** How many pieces the stack or the hanging section has. */
  readonly quantity: number;
  /** The fewest and the most pieces the display takes (`quantityRange`). */
  readonly min: number;
  readonly max: number;
  /** The slot is selected: the pill gets «−» and «+» around the count. */
  readonly selected: boolean;
  /** A product or garment is held or dragged: the buttons take no pointer, so a drop reaches the slot. */
  readonly dragging: boolean;
  readonly onQuantity: (quantity: number) => void;
};

const PILL =
  "absolute bottom-0 left-1/2 z-10 flex -translate-x-1/2 translate-y-1/2 items-center rounded-full bg-sketch text-[11px] font-semibold leading-none text-paper shadow-[0_0_0_1px_rgb(247_244_238/0.85)]";
const STEP =
  "pointer-events-auto grid size-5 place-items-center rounded-full p-0 text-[13px] leading-none transition enabled:hover:bg-paper/25 disabled:opacity-40";

/**
 * The piece count of a folded stack or a hanging section, as a small dark pill with light text on the stack's foot
 * («×3»), readable on a light and a dark garment. It is drawn in the sketch only; the stage-4
 * export draws from the placements (`sketch-ware.ts`) and does not have it. Unselected, the pill
 * takes no pointer, so a press on it is a press on the slot. Selected, it holds «−» and «+»,
 * which neither select the slot nor start a drag (they are outside the slot's button).
 */
export function StackCount({
  quantity,
  min,
  max,
  selected,
  dragging,
  onQuantity,
}: Props): ReactElement {
  const t = SLOT_ROW_TEXT[useLang()];
  const count = (
    <span data-stack-count="" className="px-1.5">{`×${String(quantity)}`}</span>
  );
  if (!selected) {
    return <span className={`${PILL} pointer-events-none`}>{count}</span>;
  }
  return (
    <span
      className={`${PILL} ${dragging ? "pointer-events-none" : "pointer-events-auto"}`}
      // A press on the pill is no press on the fixture's body: it does not grab the fixture.
      onPointerDown={(event) => {
        event.stopPropagation();
      }}
      // Delete on «−» or «+» is no «clear this slot»: the sketch's key handler does not see it.
      onKeyDown={(event) => {
        if (event.key === "Delete" || event.key === "Backspace") {
          event.stopPropagation();
        }
      }}
    >
      <button
        type="button"
        aria-label={t.fewer}
        disabled={quantity <= min}
        onClick={() => {
          onQuantity(quantity - 1);
        }}
        className={STEP}
      >
        −
      </button>
      {count}
      <button
        type="button"
        aria-label={t.more}
        disabled={quantity >= max}
        onClick={() => {
          onQuantity(quantity + 1);
        }}
        className={STEP}
      >
        +
      </button>
    </span>
  );
}
