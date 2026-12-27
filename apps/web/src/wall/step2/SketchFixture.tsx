import {
  FIXTURE_KINDS,
  MANNEQUIN_HEAD_SLOT,
  TABLE_BODY_FROM,
  slotTakes,
  type Figure,
  type Fixture,
  type Product,
  type SlotRef,
} from "@vm-planner/wall";
import type { PointerEvent, ReactElement } from "react";
import type { Selection } from "../store-types.ts";
import { percent } from "./css.ts";
import { FADED } from "./carry.ts";
import { fixtureBox, placeBoxes, slotBoxes, stackLevel } from "./geometry.ts";
import type { Held, Refusal } from "./held.ts";
import { SlotCell } from "./SlotCell.tsx";
import type { GrabKind } from "./useFixtureDrag.ts";

type Props = {
  readonly fixture: Fixture;
  /** The figure of the mannequins: the brand's. */
  readonly figure: Figure;
  readonly products: readonly Product[];
  /** The selection as far as the project still has it. */
  readonly selection: Selection | null;
  readonly held: Held | null;
  /** The slot a click on the held product would fill, if any. */
  readonly aim: SlotRef | null;
  /** The slot that has just refused a piece, with the number of that refusal. */
  readonly refusal: Refusal | null;
  /** The slot a product or garment is being dragged over. */
  readonly over: SlotRef | null;
  /** Another fixture is in focus: this one's places fade. */
  readonly faded: boolean;
  /** A carried piece has reached this fixture: it stands in front of every other. */
  readonly raised: boolean;
  /** The pointer entered or left the fixture. */
  readonly onPoint: (pointed: boolean) => void;
  readonly onOver: (slot: SlotRef, over: boolean) => void;
  readonly onHold: (held: Held | null) => void;
  readonly onSelect: (selection: Selection) => void;
  readonly onPlace: (
    fixtureId: string,
    slotIndex: number,
    productId: string,
  ) => void;
  /** A garment was dropped on a slot of this fixture, from `from`. */
  readonly onMoveGarment: (from: SlotRef, to: SlotRef) => void;
  readonly onClear: (fixtureId: string, slotIndex: number) => void;
  readonly onQuantity: (
    fixtureId: string,
    slotIndex: number,
    quantity: number,
  ) => void;
  /** A pointer went down on the fixture's body, or on one of its width handles. */
  readonly onGrab: (
    event: PointerEvent,
    fixture: Fixture,
    kind: GrabKind,
  ) => void;
};

/** Where each width handle sits and which way the cursor shows. */
const HANDLES = [
  { side: "left", position: "left-0" },
  { side: "right", position: "left-full" },
] as const;

const HANDLE_FACE =
  "size-3 bg-sketch transition group-hover:scale-125 group-hover:bg-accent";

/**
 * A mannequin's head is offered only when a hat is in play: it holds a piece, is the selected
 * slot, or a held piece is one it takes. Every other slot is always there.
 */
export function offered(
  fixture: Fixture,
  slotIndex: number,
  selected: boolean,
  held: Held | null,
): boolean {
  return (
    fixture.type !== "mannequin" ||
    slotIndex !== MANNEQUIN_HEAD_SLOT ||
    fixture.slots[slotIndex] !== null ||
    selected ||
    (held !== null && slotTakes(fixture.type, slotIndex, held.productId))
  );
}

/**
 * One fixture of the sketch: its slots, and its frame and handles when selected. It draws no body
 * and no piece (the picture under it does); its tag is drawn in a layer above all fixtures.
 */
export function SketchFixture({
  fixture,
  figure,
  products,
  selection,
  held,
  aim,
  refusal,
  over,
  faded,
  raised,
  onPoint,
  onOver,
  onHold,
  onSelect,
  onPlace,
  onMoveGarment,
  onClear,
  onQuantity,
  onGrab,
}: Props): ReactElement {
  const box = fixtureBox(fixture);
  const mine = selection !== null && selection.fixtureId === fixture.id;
  const slots = slotBoxes(fixture, figure);
  const places = placeBoxes(fixture, figure);
  const resizable =
    mine && FIXTURE_KINDS[fixture.type].allowedColumns.length > 1;
  return (
    <div
      data-fixture={fixture.id}
      data-faded={faded ? "" : undefined}
      className={`absolute cursor-move transition-opacity ${fixture.type === "table" ? "pointer-events-none" : ""} ${faded ? FADED : ""}`}
      onPointerEnter={() => {
        onPoint(true);
      }}
      onPointerLeave={() => {
        onPoint(false);
      }}
      onPointerDown={(event) => {
        // A slot is only selected, never dragged.
        if (
          event.target instanceof Element &&
          event.target.closest("[data-slot]") === null
        ) {
          onGrab(event, fixture, "move");
        }
      }}
      style={{
        left: percent(box.left),
        top: percent(box.top),
        width: percent(box.width),
        height: percent(box.height),
        zIndex: stackLevel(fixture.depth, mine, raised),
      }}
    >
      {fixture.type === "table" ? (
        <span
          data-body=""
          aria-hidden="true"
          className="pointer-events-auto absolute inset-x-0 bottom-0"
          style={{ top: percent(TABLE_BODY_FROM) }}
        />
      ) : null}
      {fixture.slots.map((_, slotIndex) => {
        const slotBox = slots[slotIndex];
        const placeBox = places[slotIndex];
        const selected = mine && selection.slotIndex === slotIndex;
        return slotBox === undefined ||
          placeBox === undefined ||
          !offered(fixture, slotIndex, selected, held) ? null : (
          <SlotCell
            // A slot is its index in the fixture.
            key={slotIndex}
            fixture={fixture}
            slotIndex={slotIndex}
            box={placeBox}
            slotBox={slotBox}
            products={products}
            selected={selected}
            held={held}
            aimed={aim?.fixtureId === fixture.id && aim.slotIndex === slotIndex}
            flash={
              refusal?.at.fixtureId === fixture.id &&
              refusal.at.slotIndex === slotIndex
                ? refusal.flash
                : null
            }
            over={
              over?.fixtureId === fixture.id && over.slotIndex === slotIndex
            }
            onOver={(isOver) => {
              onOver({ fixtureId: fixture.id, slotIndex }, isOver);
            }}
            onHold={onHold}
            onSelect={() => {
              onSelect({ fixtureId: fixture.id, slotIndex });
            }}
            onDropProduct={(productId) => {
              onPlace(fixture.id, slotIndex, productId);
            }}
            onDropSlot={(from) => {
              onMoveGarment(from, { fixtureId: fixture.id, slotIndex });
            }}
            onClear={() => {
              onClear(fixture.id, slotIndex);
            }}
            onQuantity={(quantity) => {
              onQuantity(fixture.id, slotIndex, quantity);
            }}
          />
        );
      })}
      {resizable
        ? HANDLES.map(({ side, position }) => (
            <span
              key={side}
              data-handle={side}
              aria-hidden="true"
              className={`pointer-events-auto group absolute top-1/2 grid size-6 -translate-x-1/2 -translate-y-1/2 animate-fade-in cursor-ew-resize place-items-center ${position}`}
              onPointerDown={(event) => {
                event.stopPropagation();
                onGrab(event, fixture, side);
              }}
            >
              <span className={HANDLE_FACE} />
            </span>
          ))
        : null}
      {mine ? (
        // A frame of its own, new whenever the fixture becomes the selection, so it pulses once then.
        <span
          data-testid="selection-frame"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 animate-select-pulse border-2 border-accent shadow-[0_0_0_1px_var(--color-sketch)]"
        />
      ) : null}
      {mine ? (
        <span
          data-handle="top"
          aria-hidden="true"
          className="pointer-events-auto group absolute left-1/2 top-0 grid size-6 -translate-x-1/2 -translate-y-1/2 animate-fade-in cursor-ns-resize place-items-center"
          onPointerDown={(event) => {
            event.stopPropagation();
            onGrab(event, fixture, "top");
          }}
        >
          <span className={HANDLE_FACE} />
        </span>
      ) : null}
    </div>
  );
}
