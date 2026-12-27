import type { ThreeEvent } from "@react-three/fiber";
import { isClick } from "../selection.ts";

type StoppableEvent = Pick<
  ThreeEvent<MouseEvent>,
  "stopPropagation" | "delta" | "nativeEvent"
>;

/** What the canvas does with a click on empty space: `Canvas`'s `onPointerMissed`. */
export type ClearSelection = (event: MouseEvent) => void;

/**
 * Handlers of a fixture part that keeps events from reaching a piece behind it.
 *
 * Once a handler catches a click, r3f no longer reports it as a miss, so a click
 * on a part must clear the selection itself, the way a click on empty space does.
 * An orbit drag blocks too but clears nothing. Hover needs no extra care:
 * `stopPropagation` in `onPointerOver` makes r3f drop the hover of everything the
 * pointer-over of the part did not reach.
 */
export function blockingHandlers(clearSelection: ClearSelection | undefined): {
  onClick: (event: StoppableEvent) => void;
  onDoubleClick: (event: StoppableEvent) => void;
  onPointerOver: (event: StoppableEvent) => void;
} {
  return {
    onClick: (event) => {
      event.stopPropagation();
      if (isClick(event.delta)) clearSelection?.(event.nativeEvent);
    },
    onDoubleClick: stop,
    onPointerOver: stop,
  };
}

function stop(event: Pick<StoppableEvent, "stopPropagation">): void {
  event.stopPropagation();
}
