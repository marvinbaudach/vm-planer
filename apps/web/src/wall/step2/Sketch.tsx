import type {
  Figure,
  Fixture,
  Product,
  Region,
  SlotRef,
} from "@vm-planner/wall";
import { useEffect, useState, type ReactElement } from "react";
import type { Selection } from "../store-types.ts";
import { carrying, focusOf } from "./carry.ts";
import { percent } from "./css.ts";
import { tagSelection } from "./dressing.ts";
import type { Held, Refusal } from "./held.ts";
import { SketchFixture, offered } from "./SketchFixture.tsx";
import { SketchTag } from "./SketchTag.tsx";
import { tagLayout } from "./tag-layout.ts";
import { useElementWidth } from "./use-element-width.ts";
import { viewOf } from "./view.ts";
import type { useFixtureDrag } from "./useFixtureDrag.ts";

type Props = {
  readonly region: Region;
  /** The stored fixtures. */
  readonly fixtures: readonly Fixture[];
  /** The fixtures as drawn: the one being dragged at its preview position. */
  readonly drawn: readonly Fixture[];
  /** The drag of fixtures, from `useFixtureDrag`; the stage owns it, the picture follows its preview. */
  readonly drag: ReturnType<typeof useFixtureDrag>;
  readonly products: readonly Product[];
  /** The figure of the mannequins: the brand's. */
  readonly figure: Figure;
  readonly selection: Selection | null;
  /** The product the collection points at; its slot shows where it would land. */
  readonly held: Held | null;
  /** The slot a click on the held product would fill (`aimOf`), if any. */
  readonly aim: SlotRef | null;
  /** The slot that has just refused a piece. */
  readonly refusal: Refusal | null;
  /** Nothing in the sketch reacts: the AI is stocking the wall, or a draft is open over it. */
  readonly locked: boolean;
  /** The slot a product or garment is being dragged over. */
  readonly over: SlotRef | null;
  /** The fixture whose slot the carried piece entered last (`reachOf`), if any. */
  readonly reached: string | null;
  readonly onOver: (slot: SlotRef, over: boolean) => void;
  readonly onHold: (held: Held | null) => void;
  readonly onSelect: (selection: Selection) => void;
  readonly onPlace: (
    fixtureId: string,
    slotIndex: number,
    productId: string,
  ) => void;
  /** A garment was dragged from one slot to another. */
  readonly onMoveGarment: (from: SlotRef, to: SlotRef) => void;
  readonly onClear: (fixtureId: string, slotIndex: number) => void;
  readonly onQuantity: (
    fixtureId: string,
    slotIndex: number,
    quantity: number,
  ) => void;
};

/** What `clearByKey` reads of a key press, whether React's or the document's. */
type Keypress = {
  readonly key: string;
  readonly target: EventTarget | null;
  readonly preventDefault: () => void;
};

/** Above every fixture (levels 0 to 3 in `stackLevel`). */
const TAG_LAYER = 4;

/**
 * The region's box on the photo, with the fixtures standing on its bottom edge. Everything in
 * it is placed by percentages of this box, so the sketch scales with the photo. It does not
 * clip: a fixture in front reaches below the box. It is a stacking context of its own, so the
 * light's tint layers after it stay above every fixture and tag, and it hears the pointer of every drag.
 */
export function Sketch({
  region,
  fixtures,
  drawn,
  drag,
  products,
  figure,
  selection,
  held,
  aim,
  refusal,
  locked,
  over,
  reached,
  onOver,
  onHold,
  onSelect,
  onPlace,
  onMoveGarment,
  onClear,
  onQuantity,
}: Props): ReactElement {
  const { regionRef, regionHandlers, begin } = drag;
  const isCarrying = carrying(held);
  // The fixture (or its tag) the pointer is on; it has no meaning while a piece is carried.
  const [pointed, setPointed] = useState<string | null>(null);
  if (isCarrying && pointed !== null) {
    setPointed(null);
  }
  const point = (fixtureId: string, on: boolean): void => {
    // A leave only clears the fixture it left, as the enter of the next may come first.
    setPointed((now) => (on ? fixtureId : now === fixtureId ? null : now));
  };
  // A fixture removed under the pointer sends no leave, so a dead id must not keep the focus.
  const focus = focusOf({
    held,
    reached,
    moving: drag.moving,
    pointed: drawn.some(({ id }) => id === pointed) ? pointed : null,
    selected: drawn.find(({ id }) => id === selection?.fixtureId)?.id ?? null,
  });
  // From the stored fixtures: a fixture that is dragged does not make its neighbours' tags jump.
  // The stage shows `viewOf(region)`: a tag is kept inside it, as a fraction of the region's width.
  const view = viewOf(region);
  const ceiling = (view.y - region.y) / region.height;
  // The tags' width follows the photo's width on the screen, which the region's box tells.
  const regionPx = useElementWidth(regionRef);
  const places = tagLayout(
    fixtures,
    region.width,
    {
      left: (view.x - region.x) / region.width,
      right: (view.x + view.width - region.x) / region.width,
    },
    regionPx === undefined ? undefined : regionPx / region.width,
  );
  /**
   * Where the focus goes before a mannequin's head cell unmounts under it: the same fixture's
   * first slot. `null` while the cell stays (`offered`, with the selection as it will be).
   */
  const leaveHead = (
    cell: Element,
    fixtureId: string,
    slotIndex: number,
    emptied: boolean,
    selected: boolean,
  ): HTMLElement | null => {
    const fixture = fixtures.find(({ id }) => id === fixtureId);
    if (fixture === undefined) {
      return null;
    }
    const after = emptied
      ? {
          ...fixture,
          slots: fixture.slots.map((slot, index) =>
            index === slotIndex ? null : slot,
          ),
        }
      : fixture;
    return offered(after, slotIndex, selected, held)
      ? null
      : (cell
          .closest("[data-fixture]")
          ?.querySelector<HTMLElement>('[data-cell="0"] [data-slot]') ?? null);
  };
  const isSelected = (fixtureId: string, slotIndex: number): boolean =>
    selection?.fixtureId === fixtureId && selection.slotIndex === slotIndex;
  /**
   * Delete or Backspace empties the slot the focus is on (its button or its cross), or, with the
   * focus at rest (on the region itself or on the page), the selected slot, when it holds a
   * garment. The focus on any other control, such as a fixture's tag, empties nothing.
   * `atRest` is whether the key was pressed with the focus at rest.
   */
  const clearByKey = (event: Keypress, atRest: boolean): void => {
    if (event.key !== "Delete" && event.key !== "Backspace") {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    const cell = target?.closest("[data-cell]") ?? null;
    const fixtureId = cell
      ?.closest("[data-fixture]")
      ?.getAttribute("data-fixture");
    const at =
      cell === null
        ? atRest
          ? selection
          : null
        : fixtureId === undefined || fixtureId === null
          ? null
          : { fixtureId, slotIndex: Number(cell.getAttribute("data-cell")) };
    if (at === null || at.slotIndex === null) {
      return;
    }
    const slot = fixtures.find(({ id }) => id === at.fixtureId)?.slots[
      at.slotIndex
    ];
    if (slot !== undefined && slot !== null) {
      event.preventDefault();
      onClear(at.fixtureId, at.slotIndex);
      // The cross goes with the garment: the focus stays on the slot, as after a click on it,
      // unless that is a head that is no longer offered.
      (cell === null
        ? null
        : (leaveHead(
            cell,
            at.fixtureId,
            at.slotIndex,
            true,
            isSelected(at.fixtureId, at.slotIndex),
          ) ?? cell.querySelector<HTMLElement>("[data-slot]"))
      )?.focus();
    }
  };
  // With the focus on the page itself no element hears the key.
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.target === document.body) {
        clearByKey(event, true);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  });
  return (
    <div
      ref={regionRef}
      data-testid="region"
      data-carrying={isCarrying ? "" : undefined}
      inert={locked}
      className="absolute isolate touch-none select-none"
      // A handle drag leaves the tags selected, and a press on the selection starts a native
      // drag, after which the browser cancels the pointer.
      onDragStart={(event) => {
        // Only a garment on a slot is dragged natively, to another slot.
        if (!(
          event.target instanceof Element && event.target.closest("[data-slot]")
        )) {
          event.preventDefault();
        }
      }}
      onKeyDown={(event) => {
        // Escape deselects (`App`): a head cell that only the selection kept goes with it.
        if (
          event.key === "Escape" &&
          !event.defaultPrevented &&
          !event.nativeEvent.isComposing &&
          event.target instanceof Element
        ) {
          const cell = event.target.closest("[data-cell]");
          const fixtureId = cell
            ?.closest("[data-fixture]")
            ?.getAttribute("data-fixture");
          if (cell !== null && fixtureId !== null && fixtureId !== undefined) {
            leaveHead(
              cell,
              fixtureId,
              Number(cell.getAttribute("data-cell")),
              false,
              false,
            )?.focus();
          }
        }
        clearByKey(event, event.target === event.currentTarget);
      }}
      {...regionHandlers}
      style={{
        left: percent(region.x),
        top: percent(region.y),
        width: percent(region.width),
        height: percent(region.height),
      }}
    >
      {/* First in the DOM, so a keyboard comes to the tags before the slots; the z-index keeps them on top. */}
      <div
        data-tags=""
        className="pointer-events-none absolute inset-0"
        style={{ zIndex: TAG_LAYER }}
      >
        {drawn.map((fixture) => (
          <SketchTag
            key={fixture.id}
            fixture={fixture}
            selected={selection?.fixtureId === fixture.id}
            focused={focus === fixture.id}
            faded={focus !== null && focus !== fixture.id}
            onPoint={(on) => {
              point(fixture.id, on);
            }}
            lane={places.get(fixture.id)?.lane ?? 0}
            lanes={places.get(fixture.id)?.lanes ?? 1}
            baseline={places.get(fixture.id)?.baseline ?? 1}
            centre={places.get(fixture.id)?.centre ?? 0.5}
            ceiling={ceiling}
            onSelect={() => {
              onSelect(tagSelection(fixture));
            }}
            onGrab={begin}
          />
        ))}
      </div>
      {drawn.map((fixture) => (
        <SketchFixture
          key={fixture.id}
          fixture={fixture}
          products={products}
          figure={figure}
          selection={selection}
          held={held}
          aim={aim}
          refusal={refusal}
          over={over}
          faded={focus !== null && focus !== fixture.id}
          raised={reached === fixture.id}
          onPoint={(on) => {
            point(fixture.id, on);
          }}
          onOver={onOver}
          onHold={onHold}
          onSelect={onSelect}
          onPlace={onPlace}
          onMoveGarment={onMoveGarment}
          onClear={onClear}
          onQuantity={onQuantity}
          onGrab={begin}
        />
      ))}
    </div>
  );
}
