import {
  quantityRange,
  type Fixture,
  type Product,
  type SlotRef,
} from "@vm-planner/wall";
import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { percent } from "./css.ts";
import type { SlotBox } from "./geometry.ts";
import type { Held } from "./held.ts";
import { fixtureName, productName, slotName } from "./labels.ts";
import { SlotButton } from "./SlotButton.tsx";
import { SLOT_ROW_TEXT } from "./text-bar.ts";
import { SlotRemove } from "./SlotRemove.tsx";
import { StackCount } from "./StackCount.tsx";

type Props = {
  readonly fixture: Fixture;
  readonly slotIndex: number;
  readonly box: SlotBox;
  /** The ware's frame; on a table this is taller than the pointer box. */
  readonly slotBox: SlotBox;
  readonly products: readonly Product[];
  readonly selected: boolean;
  readonly held: Held | null;
  /** A click on the held product would fill this slot. */
  readonly aimed: boolean;
  /** The number of the refusal this slot has just made, else `null`. */
  readonly flash: number | null;
  /** A product or garment is being dragged over this slot. */
  readonly over: boolean;
  readonly onOver: (over: boolean) => void;
  readonly onHold: (held: Held | null) => void;
  readonly onSelect: () => void;
  readonly onDropProduct: (productId: string) => void;
  /** A garment of another slot was dropped on this one. */
  readonly onDropSlot: (from: SlotRef) => void;
  readonly onClear: () => void;
  /** The selected stack gets this many pieces. */
  readonly onQuantity: (quantity: number) => void;
};

/**
 * The cell's box is the place (the pointer's box, lower than the slot on a table), holding the
 * slot's button and, once it holds a garment, the
 * cross that removes it, and, on a folded stack or a hanging section, its count (`StackCount`). The box is the hover
 * group of both, and the container whose width decides whether the cross shows on hover.
 */
export function SlotCell({
  fixture,
  slotIndex,
  box,
  slotBox,
  products,
  selected,
  held,
  aimed,
  flash,
  over,
  onOver,
  onHold,
  onSelect,
  onDropProduct,
  onDropSlot,
  onClear,
  onQuantity,
}: Props): ReactElement {
  const t = SLOT_ROW_TEXT[useLang()];
  const placement = fixture.slots[slotIndex] ?? null;
  const range = placement === null ? null : quantityRange(placement.display);
  return (
    <div
      data-cell={slotIndex}
      className="@container group absolute"
      style={{
        left: percent(box.left),
        top: percent(box.top),
        width: percent(box.width),
        height: percent(box.height),
      }}
    >
      <SlotButton
        fixture={fixture}
        slotIndex={slotIndex}
        box={box}
        slotBox={slotBox}
        products={products}
        selected={selected}
        held={held}
        aimed={aimed}
        flash={flash}
        over={over}
        onOver={onOver}
        onHold={onHold}
        onSelect={onSelect}
        onDropProduct={onDropProduct}
        onDropSlot={onDropSlot}
      />
      {placement !== null && range !== null && range.min < range.max ? (
        <StackCount
          quantity={placement.quantity}
          min={range.min}
          max={range.max}
          selected={selected}
          dragging={held !== null}
          onQuantity={onQuantity}
        />
      ) : null}
      {placement === null ? null : (
        <SlotRemove
          label={t.removeLabel(
            productName(products, placement.productId),
            fixtureName(fixture),
            slotName(fixture, slotIndex),
          )}
          selected={selected}
          dragging={held !== null}
          onRemove={onClear}
        />
      )}
    </div>
  );
}
