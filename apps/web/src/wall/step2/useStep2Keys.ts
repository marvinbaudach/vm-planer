import { boxOf, canDelete, type Fixture } from "@vm-planner/wall";
import { useEffect } from "react";
import type { Selection } from "../store-types.ts";
import { withDrawnBox } from "./geometry.ts";
import { HEIGHT_STEP, MOVE_STEP } from "./nudge.ts";

type Props = {
  /** Step 2 with no arrange running. */
  readonly active: boolean;
  readonly fixtures: readonly Fixture[];
  /** The selection as far as the project still has it. */
  readonly selection: Selection | null;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onMove: (fixtureId: string, x: number) => void;
  readonly onMoveY: (fixtureId: string, y: number) => void;
  readonly onRemove: (fixtureId: string) => void;
};

/** Controls that keep the keys for themselves: text fields, and sliders with their arrows. */
const OWN_KEYS = 'input, textarea, select, [contenteditable], [role="slider"]';

/** The same for undo and redo: a radio and a tick box have no use for Ctrl+Z, so they stay undoable. */
const OWN_UNDO_KEYS =
  'input:not([type="radio"]):not([type="checkbox"]), textarea, select, [contenteditable], [role="slider"]';

const keptByTarget = (target: EventTarget | null, undoKey: boolean): boolean =>
  target instanceof Element &&
  target.closest(undoKey ? OWN_UNDO_KEYS : OWN_KEYS) !== null;

/**
 * The keys of step 2: Ctrl or Cmd with Z takes the last change of the arrangement back, with
 * Shift (or Ctrl and Y) it takes it again. With a fixture selected (and no slot) the arrows
 * move it and Delete or Backspace removes it, where the bar offers the same. A key that
 * another handler has used, an input method composition, Alt and a text field or slider are
 * left alone; a radio and a tick box keep their arrows, Delete and Backspace, but not undo and redo. A slot's Delete is `Sketch`'s.
 */
export function useStep2Keys({
  active,
  fixtures,
  selection,
  onUndo,
  onRedo,
  onMove,
  onMoveY,
  onRemove,
}: Props): void {
  useEffect(() => {
    if (!active) {
      return undefined;
    }
    const fixture =
      selection === null || selection.slotIndex !== null
        ? undefined
        : fixtures.find(({ id }) => id === selection.fixtureId);
    const onKeyDown = (event: KeyboardEvent): void => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        keptByTarget(event.target, event.ctrlKey || event.metaKey)
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (event.ctrlKey || event.metaKey) {
        const undo = key === "z" && !event.shiftKey;
        const redo = (key === "z" && event.shiftKey) || key === "y";
        if (undo || redo) {
          event.preventDefault();
          (undo ? onUndo : onRedo)();
        }
        return;
      }
      if (fixture === undefined || event.shiftKey) {
        return;
      }
      const { y } = boxOf(withDrawnBox(fixture));
      const nudge = (change: () => void): void => {
        event.preventDefault();
        change();
      };
      switch (key) {
        case "arrowleft":
          nudge(() => {
            onMove(fixture.id, fixture.x - MOVE_STEP);
          });
          break;
        case "arrowright":
          nudge(() => {
            onMove(fixture.id, fixture.x + MOVE_STEP);
          });
          break;
        case "arrowup":
          nudge(() => {
            onMoveY(fixture.id, y - HEIGHT_STEP);
          });
          break;
        case "arrowdown":
          nudge(() => {
            onMoveY(fixture.id, y + HEIGHT_STEP);
          });
          break;
        case "delete":
        case "backspace":
          if (canDelete(fixture)) {
            nudge(() => {
              onRemove(fixture.id);
            });
          }
          break;
        default:
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [active, fixtures, selection, onUndo, onRedo, onMove, onMoveY, onRemove]);
}
