import {
  MANNEQUIN_HEAD_SLOT,
  slotTakes,
  type Fixture,
  type Product,
  type SlotRef,
} from "@vm-planner/wall";
import type { DragEvent, ReactElement } from "react";
import { PRODUCT_DRAG_TYPE, SLOT_DRAG_TYPE, parseSlotDrag } from "./drag.ts";
import { type SlotBox } from "./geometry.ts";
import type { Held } from "./held.ts";
import { productOf, slotLabel } from "./labels.ts";
import { landingOf } from "./preview.ts";
import { SlotWare } from "./SlotWare.tsx";

type Props = {
  readonly fixture: Fixture;
  readonly slotIndex: number;
  readonly box: SlotBox;
  readonly slotBox: SlotBox;
  readonly products: readonly Product[];
  readonly selected: boolean;
  /** The product the collection points at: this slot shows it if it is where it would land. */
  readonly held: Held | null;
  /** A click on the held product would fill this slot (`aimOf`). */
  readonly aimed: boolean;
  /** This slot has just refused a piece: the number of that refusal, else `null`. */
  readonly flash: number | null;
  /** A product or garment is being dragged over this slot: it shows the selected look. */
  readonly over: boolean;
  readonly onOver: (over: boolean) => void;
  /** A drag began on this slot or ended, so the sketch can show where the garment would land. */
  readonly onHold: (held: Held | null) => void;
  readonly onSelect: () => void;
  /** A product was dropped on this slot. */
  readonly onDropProduct: (productId: string) => void;
  /** A garment of another slot was dropped on this slot. */
  readonly onDropSlot: (from: SlotRef) => void;
};

/** A product of the collection or a garment of a slot is being dragged over. */
const carriesDrop = (event: DragEvent): boolean => {
  const types = Array.from(event.dataTransfer.types);
  return types.includes(PRODUCT_DRAG_TYPE) || types.includes(SLOT_DRAG_TYPE);
};

const MANNEQUIN_CORNER = "2em";

/**
 * An invisible pad that makes a mannequin's slot at least 32 px wide and high to hit, whatever
 * the photo's scale (the drawn slot is 16 to 20 px wide at 1280 x 720). It is part of the
 * button, so a press on it selects the slot; it is not drawn.
 */
const HIT_PAD =
  "before:absolute before:left-1/2 before:top-1/2 before:h-full before:min-h-[32px] before:w-full before:min-w-[32px] before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']";

/**
 * The outline is always there and only its colour changes, so it fades with the rest. The colours
 * are exclusive: two colour utilities on one element would be won by the later one in the sheet.
 */
const OUTLINE_BASE = "outline outline-offset-2 transition";
const THIN_OUTLINE = "outline-2";
/** Where a held product would land: a thicker ring, haloed in paper so it stands off any photo. */
const AIMED_OUTLINE = "outline-4";
const SELECTED_OUTLINE = "outline-sketch";
const IDLE_OUTLINE =
  "outline-transparent hover:outline-sketch-faint focus-visible:outline-sketch";
/** A product held over the slot: the drop target says so with a halo. */
const DROP_HALO = "shadow-[0_0_0_9px_rgb(247_244_238/0.85)]";
const NO_HALO = "shadow-[0_0_0_0_rgb(20_19_18/0)]";
/** No slot is blank paper: the picture under the sketch shows through, a mannequin's figure and a fixture's body as well. */
const EMPTY_LIT_FILL = "bg-paper-shade/50";
const OCCUPIED_LIT_FILL = "bg-paper-shade/20";
/** An empty slot has a faint fill, so it reads as a place before anything is held over it. */
const EMPTY_FILL = "bg-sketch/5 hover:bg-sketch/10";
const IDLE_FILL = "hover:bg-sketch/10";
const EMPTY_BORDER = "border border-dashed border-sketch-faint";
const MANNEQUIN_BORDER = "border-2 border-solid border-sketch";

/** The look of the slot itself: its fill, border and outline, by type and state. */
function lookOf(
  isMannequin: boolean,
  occupied: boolean,
  selected: boolean,
  over: boolean,
  aimed: boolean,
): string {
  const lit = selected || over || aimed;
  const outline = [
    OUTLINE_BASE,
    aimed ? AIMED_OUTLINE : THIN_OUTLINE,
    lit ? SELECTED_OUTLINE : IDLE_OUTLINE,
    aimed ? DROP_HALO : NO_HALO,
  ].join(" ");
  const border = occupied
    ? "hover:brightness-95"
    : isMannequin
      ? MANNEQUIN_BORDER
      : EMPTY_BORDER;
  const fill = occupied ? IDLE_FILL : EMPTY_FILL;
  const litFill = occupied ? OCCUPIED_LIT_FILL : EMPTY_LIT_FILL;
  return [border, lit ? litFill : fill, outline].join(" ");
}

/**
 * One slot of a fixture: a button. A placed piece is not drawn here, the picture under the sketch
 * draws it (`SketchPicture`); the button shows only the piece being carried off (dimmed) and the
 * ghost of where a held product would land.
 */
export function SlotButton({
  fixture,
  slotIndex,
  box,
  slotBox,
  products,
  selected,
  held,
  aimed: hoverAim,
  flash,
  over,
  onOver,
  onHold,
  onSelect,
  onDropProduct,
  onDropSlot,
}: Props): ReactElement {
  const placement = fixture.slots[slotIndex] ?? null;
  const product =
    placement === null ? undefined : productOf(products, placement.productId);
  const { aimed, ghost } = landingOf(fixture, slotIndex, held, hoverAim, over);
  const ghostProduct =
    ghost === null ? undefined : productOf(products, ghost.productId);
  const isMannequin = fixture.type === "mannequin";
  const head = isMannequin && slotIndex === MANNEQUIN_HEAD_SLOT;
  // The garment is being carried away from this very slot.
  const lifted =
    held?.by === "drag" &&
    held.from !== undefined &&
    held.from.fixtureId === fixture.id &&
    held.from.slotIndex === slotIndex;
  // A piece is being dragged that this slot would refuse: it says so before the drop, and still takes it.
  const unfit =
    held?.by === "drag" && !slotTakes(fixture.type, slotIndex, held.productId);
  const accept = (event: DragEvent): void => {
    if (carriesDrop(event)) {
      event.preventDefault();
      onOver(true);
    }
  };
  return (
    <button
      type="button"
      data-slot={slotIndex}
      data-unfit={unfit ? "" : undefined}
      aria-pressed={selected}
      aria-label={slotLabel(fixture, slotIndex, products)}
      onClick={onSelect}
      draggable={placement !== null}
      onDragStart={(event) => {
        if (placement === null) {
          return;
        }
        const from = { fixtureId: fixture.id, slotIndex };
        event.dataTransfer.setData(SLOT_DRAG_TYPE, JSON.stringify(from));
        event.dataTransfer.effectAllowed = "move";
        onHold({
          productId: placement.productId,
          by: "drag",
          from: { ...from, placement },
        });
      }}
      onDragEnd={() => {
        onHold(null);
      }}
      // A drop target accepts on the way in as well as on the way over (the HTML5 rule).
      onDragEnter={accept}
      onDragOver={accept}
      onDragLeave={() => {
        onOver(false);
      }}
      onDrop={(event) => {
        onOver(false);
        const productId = event.dataTransfer.getData(PRODUCT_DRAG_TYPE);
        if (productId !== "") {
          event.preventDefault();
          onDropProduct(productId);
          return;
        }
        const from = parseSlotDrag(event.dataTransfer.getData(SLOT_DRAG_TYPE));
        if (from !== null) {
          event.preventDefault();
          // The source's dragend may not come once its slot has changed.
          onHold(null);
          onDropSlot(from);
        }
      }}
      className={`pointer-events-auto absolute inset-0 block p-0 ${unfit ? "opacity-40" : ""} ${placement === null ? "" : "cursor-grab active:cursor-grabbing"} ${isMannequin ? HIT_PAD : ""} ${lookOf(isMannequin, placement !== null, selected, over, aimed)}`}
      style={{
        ...(isMannequin && lifted && product !== undefined
          ? { backgroundColor: product.swatch }
          : {}),
        ...(box.roundedTop
          ? {
              borderTopLeftRadius: MANNEQUIN_CORNER,
              borderTopRightRadius: MANNEQUIN_CORNER,
            }
          : {}),
      }}
    >
      {placement === null || !lifted ? null : (
        <SlotWare
          key={placement.productId}
          placement={placement}
          product={product}
          tone="lifted"
          head={head}
          place={box}
          slot={slotBox}
        />
      )}
      {flash === null ? null : (
        <span
          key={flash}
          data-refused=""
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1 animate-refuse rounded-[2px] border-2 border-warn"
        />
      )}
      {ghost === null ? null : (
        <SlotWare
          key={ghost.productId}
          placement={ghost}
          product={ghostProduct}
          tone="ghost"
          head={head}
          place={box}
          slot={slotBox}
        />
      )}
    </button>
  );
}
