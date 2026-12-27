import {
  FIXTURE_KINDS,
  boxOf,
  canDelete,
  canFinish,
  moveFixture,
  moveFixtureY,
  setColumns,
  setFixtureHeight,
  standsOnFloor,
  type ColumnAnchor,
  type Depth,
  type Display,
  type Finish,
  type Fixture,
  type Product,
} from "@vm-planner/wall";
import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { SMALL_CAPS_LABEL } from "../small-caps.ts";
import type { Notice, Selection } from "../store-types.ts";
import { BAR_BUTTON, BAR_GROUP, barChoice } from "./buttons.ts";
import { dressHint, firstEmptySlot } from "./dressing.ts";
import { FinishPicker } from "./FinishPicker.tsx";
import { withDrawnBox } from "./geometry.ts";
import { fixtureName } from "./labels.ts";
import { HEIGHT_STEP, MOVE_STEP } from "./nudge.ts";
import { SlotRow } from "./SlotRow.tsx";
import { DEPTH_ORDER, DEPTH_TEXT } from "./text.ts";
import { BAR_TEXT } from "./text-bar.ts";

export type SelectionBarActions = {
  readonly onMove: (fixtureId: string, x: number) => void;
  readonly onColumns: (
    fixtureId: string,
    columns: number,
    anchor: ColumnAnchor,
  ) => void;
  readonly onMoveY: (fixtureId: string, y: number) => void;
  readonly onHeight: (fixtureId: string, height: number) => void;
  readonly onDepth: (fixtureId: string, depth: Depth) => void;
  readonly onFinish: (fixtureId: string, finish: Finish | null) => void;
  readonly onRemove: (fixtureId: string) => void;
  readonly onDisplay: (
    fixtureId: string,
    slotIndex: number,
    display: Display,
  ) => void;
  readonly onQuantity: (
    fixtureId: string,
    slotIndex: number,
    quantity: number,
  ) => void;
  readonly onClear: (fixtureId: string, slotIndex: number) => void;
};

export type BarNotice = {
  readonly text: string;
  readonly kind: Notice["kind"];
};

/** A refusal is drawn in the warning colour. */
const WARNING_KINDS: readonly Notice["kind"][] = [
  "refused",
  "full",
  "stackFull",
];

type Props = {
  readonly fixtures: readonly Fixture[];
  readonly products: readonly Product[];
  /** The selection as far as the project still has it. */
  readonly selection: Selection | null;
  /** What the last change took off the sketch, or `null`. */
  readonly notice: BarNotice | null;
  /** Why the AI put the selected piece there, or `null`. */
  readonly reason: string | null;
  readonly actions: SelectionBarActions;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  /** The AI is stocking the wall: nothing in the bar reacts. */
  readonly locked: boolean;
  /** A draft is open: the bar says where to click. */
  readonly drafting: boolean;
};

const hint = (text: string): ReactElement => (
  <p className="min-w-0 flex-1 text-muted">{text}</p>
);

type FixtureRowProps = {
  readonly fixture: Fixture;
  readonly actions: SelectionBarActions;
};

/** The first row: name, moving, width, height, depth, the colour of an added rail, table or shelf, and deleting. */
function FixtureRow({ fixture, actions }: FixtureRowProps): ReactElement {
  const lang = useLang();
  const t = BAR_TEXT[lang];
  const depthNames = DEPTH_TEXT[lang];
  const counts = FIXTURE_KINDS[fixture.type].allowedColumns;
  const smaller = counts.findLast((count) => count < fixture.columns);
  const larger = counts.find((count) => count > fixture.columns);
  // The rules answer with the same fixture when a step cannot be taken.
  const canLeft = moveFixture(fixture, fixture.x - MOVE_STEP) !== fixture;
  const canRight = moveFixture(fixture, fixture.x + MOVE_STEP) !== fixture;
  const canNarrow =
    smaller !== undefined && setColumns(fixture, smaller, "left") !== fixture;
  const canWiden =
    larger !== undefined && setColumns(fixture, larger, "left") !== fixture;
  // The vertical rules start from the box that is drawn, as the store does.
  const start = withDrawnBox(fixture);
  const { y, height } = boxOf(start);
  const onFloor = standsOnFloor(fixture);
  const canUp = moveFixtureY(start, y - HEIGHT_STEP) !== start;
  const canDown = moveFixtureY(start, y + HEIGHT_STEP) !== start;
  const canTaller = setFixtureHeight(start, height + HEIGHT_STEP) !== start;
  const canShorter = setFixtureHeight(start, height - HEIGHT_STEP) !== start;
  return (
    <div className="flex min-w-0 flex-1 animate-fade-in flex-wrap items-center gap-2">
      <span className="mr-1 font-semibold">{fixtureName(fixture)}</span>
      <div role="group" aria-label={t.move} className={BAR_GROUP}>
        <button
          type="button"
          aria-label={t.moveLeft}
          disabled={!canLeft}
          onClick={() => {
            actions.onMove(fixture.id, fixture.x - MOVE_STEP);
          }}
          className={BAR_BUTTON}
        >
          ←
        </button>
        <button
          type="button"
          aria-label={t.moveRight}
          disabled={!canRight}
          onClick={() => {
            actions.onMove(fixture.id, fixture.x + MOVE_STEP);
          }}
          className={BAR_BUTTON}
        >
          →
        </button>
        {onFloor ? null : (
          <>
            <button
              type="button"
              aria-label={t.moveUp}
              disabled={!canUp}
              onClick={() => {
                actions.onMoveY(fixture.id, y - HEIGHT_STEP);
              }}
              className={BAR_BUTTON}
            >
              ↑
            </button>
            <button
              type="button"
              aria-label={t.moveDown}
              disabled={!canDown}
              onClick={() => {
                actions.onMoveY(fixture.id, y + HEIGHT_STEP);
              }}
              className={BAR_BUTTON}
            >
              ↓
            </button>
          </>
        )}
      </div>
      {counts.length > 1 ? (
        <div role="group" aria-label={t.width} className={BAR_GROUP}>
          <button
            type="button"
            disabled={!canNarrow}
            onClick={() => {
              if (smaller !== undefined) {
                actions.onColumns(fixture.id, smaller, "left");
              }
            }}
            className={BAR_BUTTON}
          >
            {t.narrower}
          </button>
          <button
            type="button"
            disabled={!canWiden}
            onClick={() => {
              if (larger !== undefined) {
                actions.onColumns(fixture.id, larger, "left");
              }
            }}
            className={BAR_BUTTON}
          >
            {t.wider}
          </button>
        </div>
      ) : null}
      <div role="group" aria-label={t.height} className={BAR_GROUP}>
        <button
          type="button"
          disabled={!canTaller}
          onClick={() => {
            actions.onHeight(fixture.id, height + HEIGHT_STEP);
          }}
          className={BAR_BUTTON}
        >
          {t.taller}
        </button>
        <button
          type="button"
          disabled={!canShorter}
          onClick={() => {
            actions.onHeight(fixture.id, height - HEIGHT_STEP);
          }}
          className={BAR_BUTTON}
        >
          {t.shorter}
        </button>
      </div>
      <div role="group" aria-label={t.depth} className={BAR_GROUP}>
        {DEPTH_ORDER.map((depth) => (
          <button
            key={depth}
            type="button"
            aria-pressed={fixture.depth === depth}
            onClick={() => {
              actions.onDepth(fixture.id, depth);
            }}
            className={barChoice(fixture.depth === depth)}
          >
            {depthNames[depth]}
          </button>
        ))}
      </div>
      {canFinish(fixture) ? (
        <FinishPicker
          finish={fixture.finish}
          onChange={(finish) => {
            actions.onFinish(fixture.id, finish);
          }}
        />
      ) : null}
      {canDelete(fixture) ? (
        <button
          type="button"
          onClick={() => {
            actions.onRemove(fixture.id);
          }}
          className={`${BAR_BUTTON} ml-3 enabled:hover:border-danger enabled:hover:text-danger`}
        >
          {t.remove}
        </button>
      ) : null}
    </div>
  );
}

/**
 * Directly under the stage: what can change about the selected fixture and slot, «Rückgängig» and
 * «Wiederholen» at the right of its first row, then the notice and «Warum hier». It has the fixed
 * height `--bar` (`layout-vars.ts`) and scrolls inside itself when its content is taller, so the
 * stage above does not jump when a slot is selected or a notice comes. The slot row fits on one
 * line from a 1280 px viewport on, the widest being a stacked garment on a shelf ("Boden 2, Platz
 * 1", three display buttons, the count, "Platz leeren"). The fixture row stands in the fixed
 * order of decision 8 of wall-design-polish.md: «Position» (← → ↑ ↓), «Breite», «Höhe» (Höher,
 * Niedriger), «Tiefe», the finish, then «Löschen» apart; it wraps to a second line only when the
 * viewport is too narrow for one line. The notice is always there,
 * so a screen reader hears it appear.
 */
export function SelectionBar({
  fixtures,
  products,
  selection,
  notice,
  reason,
  actions,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  locked,
  drafting,
}: Props): ReactElement {
  const t = BAR_TEXT[useLang()];
  const fixture =
    selection === null
      ? undefined
      : fixtures.find(({ id }) => id === selection.fixtureId);
  const slotIndex = selection?.slotIndex ?? null;
  return (
    <div
      data-selection-bar=""
      inert={locked}
      className="mt-2 h-[var(--bar)] overflow-y-auto py-1"
    >
      <div className="flex items-start gap-2">
        {fixture === undefined ? (
          hint(
            drafting
              ? t.draftingHint
              : fixtures.length === 0
                ? t.noFixtures
                : t.idleHint,
          )
        ) : (
          <FixtureRow key={fixture.id} fixture={fixture} actions={actions} />
        )}
        <div className="ml-auto flex shrink-0 gap-1">
          <button
            type="button"
            disabled={!canUndo}
            aria-keyshortcuts="Control+Z Meta+Z"
            onClick={onUndo}
            className={BAR_BUTTON}
          >
            {t.undo}
          </button>
          <button
            type="button"
            disabled={!canRedo}
            aria-keyshortcuts="Control+Shift+Z Control+Y Meta+Shift+Z"
            onClick={onRedo}
            className={BAR_BUTTON}
          >
            {t.redo}
          </button>
        </div>
      </div>
      {fixture === undefined ? null : (
        <>
          {slotIndex === null ? (
            // A mannequin picked as a whole, with a slot still empty: say how to dress it.
            firstEmptySlot(fixture) === null ? null : (
              <p className="mt-1 border-t border-line pt-1 text-muted">
                {dressHint()}
              </p>
            )
          ) : (
            <SlotRow
              key={slotIndex}
              fixture={fixture}
              slotIndex={slotIndex}
              products={products}
              onDisplay={(display) => {
                actions.onDisplay(fixture.id, slotIndex, display);
              }}
              onQuantity={(quantity) => {
                actions.onQuantity(fixture.id, slotIndex, quantity);
              }}
              onClear={() => {
                actions.onClear(fixture.id, slotIndex);
              }}
            />
          )}
        </>
      )}
      <p
        role="status"
        title={notice?.text}
        className={`line-clamp-3 text-[13px] leading-4 ${notice !== null && WARNING_KINDS.includes(notice.kind) ? "text-warn" : "text-ink"}`}
      >
        <span key={notice?.text} className="animate-fade-in">
          {notice?.text}
        </span>
      </p>
      {reason === null ? null : (
        <div className="mt-1 flex animate-fade-in items-baseline gap-2 text-[13px] leading-4">
          <span className={`${SMALL_CAPS_LABEL} shrink-0`}>{t.why}</span>
          <p title={reason} className="line-clamp-3 min-w-0 text-ink">
            {reason}
          </p>
        </div>
      )}
    </div>
  );
}
