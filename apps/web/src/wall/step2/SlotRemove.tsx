import type { ReactElement } from "react";

type Props = {
  /** "Mantel von Abschnitt 1 entfernen" */
  readonly label: string;
  /** The slot is selected: the cross stays, which is what a touch screen sees. */
  readonly selected: boolean;
  /** A product or garment is held or dragged: the cross takes no pointer, so a drop reaches the slot. */
  readonly dragging: boolean;
  readonly onRemove: () => void;
};

/**
 * The cross's hit area is the slot's top right corner: 32 px at most, 65 % of the slot's width
 * and 40 % of its height (never less than the drawn cross), so at least 74 % of a slot, and its
 * middle, stay to press on.
 */
const HIT_WIDTH = "max(16px, min(32px, 65%))";
const HIT_HEIGHT = "max(16px, min(32px, 40%))";

/**
 * A slot narrower than 28 px (`@min-[28px]`, a container query on its cell) has no room for a
 * cross next to a press: the pointer alone does not reveal it there. It is pressed once the slot
 * is selected (the first press selects), or by keyboard. Only a keyboard focus on the slot
 * (`:focus-visible`) reveals it: the focus a press gives the slot must not turn the cross
 * pressable under the pointer between the press and the release, which would lose the click.
 * The class names are spelled out whole, so the stylesheet finds them.
 */
const SHOWN = "opacity-100";
const HIDDEN =
  "opacity-0 focus-visible:opacity-100 group-has-[[data-slot]:focus-visible]:opacity-100 @min-[28px]:group-hover:opacity-100";
const PRESSABLE = "pointer-events-auto";
const REACHABLE =
  "pointer-events-none focus-visible:pointer-events-auto group-has-[[data-slot]:focus-visible]:pointer-events-auto @min-[28px]:group-hover:pointer-events-auto";

/**
 * The cross at the top right corner of an occupied slot, inside it. It shows while the slot is
 * hovered or keyboard-focused, and while it is selected; hidden it takes no pointer, so it never
 * stands over a neighbour. A press on it neither selects the slot nor starts a drag.
 */
export function SlotRemove({
  label,
  selected,
  dragging,
  onRemove,
}: Props): ReactElement {
  return (
    <button
      type="button"
      aria-label={label}
      data-remove=""
      onPointerDown={(event) => {
        event.stopPropagation();
      }}
      onClick={(event) => {
        event.stopPropagation();
        // The slot stays where the focus is, so a keyboard goes on from there.
        event.currentTarget.parentElement
          ?.querySelector<HTMLElement>("[data-slot]")
          ?.focus();
        onRemove();
      }}
      className={`absolute right-0 top-0 flex items-start justify-end p-0 transition-opacity ${selected ? SHOWN : HIDDEN} ${dragging ? "pointer-events-none" : selected ? PRESSABLE : REACHABLE}`}
      style={{ width: HIT_WIDTH, height: HIT_HEIGHT }}
    >
      <span
        aria-hidden="true"
        className="grid size-4 place-items-center rounded-full bg-sketch text-[10px] leading-none text-paper"
      >
        ✕
      </span>
    </button>
  );
}
