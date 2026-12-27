import {
  insertShapePoint,
  moveCorner,
  moveShapePoint,
  removeShapePoint,
  shapeOf,
  type Corner,
  type Point,
  type Region,
} from "@vm-planner/wall";
import { edgeMiddle } from "./ShapeLayer.tsx";

/**
 * What a key did to the frame, and which handle should keep the focus afterwards (if any): a point
 * of the shape by its index, a corner of the rectangle by its name.
 */
export type KeyResult = {
  readonly region: Region;
  readonly focus: number | Corner | null;
};

type Box = { readonly width: number; readonly height: number };

/** A key press moves a point this far on screen; with Shift it takes the larger step. */
const STEP_PX = 4;
const SHIFT_STEP_PX = 20;

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export const isArrowKey = (key: string): boolean => ARROWS[key] !== undefined;

/** An arrow key's move in fractions of the photo (`null` for any other key). */
const arrowStep = (
  key: string,
  shift: boolean,
  box: Box,
): { readonly dx: number; readonly dy: number } | null => {
  const arrow = ARROWS[key];
  if (arrow === undefined) {
    return null;
  }
  const step = shift ? SHIFT_STEP_PX : STEP_PX;
  return {
    dx: (arrow[0] * step) / box.width,
    dy: (arrow[1] * step) / box.height,
  };
};

/** Where a corner of the rectangle `region` is, in fractions of the photo. */
export const cornerPoint = (region: Region, corner: Corner): Point => ({
  x: corner === "nw" || corner === "sw" ? region.x : region.x + region.width,
  y: corner === "nw" || corner === "ne" ? region.y : region.y + region.height,
});

/**
 * Arrow keys move point `index`, Delete or Backspace removes it. The rules are those of the
 * pointer drag (`moveShapePoint`, `removeShapePoint`); `null` when the key does nothing or the
 * rules refuse the result.
 */
export function pointKey(
  region: Region,
  index: number,
  key: string,
  shift: boolean,
  box: Box,
): KeyResult | null {
  const step = arrowStep(key, shift, box);
  if (step !== null) {
    const [x, y] = shapeOf(region)[index] ?? [0, 0];
    const next = moveShapePoint(region, index, {
      x: x + step.dx,
      y: y + step.dy,
    });
    return next === null ? null : { region: next, focus: index };
  }
  if (key === "Delete" || key === "Backspace") {
    const next = removeShapePoint(region, index);
    // The point before it takes the focus; at the first point, the one that is now first.
    return next === null
      ? null
      : { region: next, focus: Math.max(index - 1, 0) };
  }
  return null;
}

/**
 * Arrow keys move a corner of the rectangle, by the rule of the pointer drag (`moveCorner`, which
 * keeps the frame inside the photo and above its minimum size); `null` for any other key. A move
 * the rule holds back returns the frame as it was, and the overlay then commits nothing.
 */
export function cornerKey(
  region: Region,
  corner: Corner,
  key: string,
  shift: boolean,
  box: Box,
): KeyResult | null {
  const step = arrowStep(key, shift, box);
  if (step === null) {
    return null;
  }
  const at = cornerPoint(region, corner);
  return {
    region: moveCorner(region, corner, {
      x: at.x + step.dx,
      y: at.y + step.dy,
    }),
    focus: corner,
  };
}

/** Enter or Space puts a point in the middle of edge `edge`; the new point takes the focus. */
export function edgeKey(
  region: Region,
  edge: number,
  key: string,
): KeyResult | null {
  if (key !== "Enter" && key !== " ") {
    return null;
  }
  const next = insertShapePoint(region, edge, edgeMiddle(region, edge));
  return next === null ? null : { region: next, focus: edge + 1 };
}
