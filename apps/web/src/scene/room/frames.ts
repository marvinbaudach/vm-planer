import type { Opening } from "@vm-planner/core";
import {
  FRAME_MULLION_M,
  FRAME_POST_M,
  mullionOffsets,
} from "../window-panes.ts";
import {
  FRAME_DEPTH_M,
  FRAME_HEAD_M,
  FRAME_TRANSOM_HEIGHT_M,
  FRAME_TRANSOM_MIN_OPENING_M,
} from "./constants.ts";

/**
 * A box in an opening's own frame, in metres: X along the wall from the
 * opening's centre, Y up from the floor, Z into the room.
 */
export type FrameBar = {
  center: readonly [number, number, number];
  size: readonly [number, number, number];
};

function bar(x: number, y: number, width: number, height: number): FrameBar {
  return { center: [x, y, 0], size: [width, height, FRAME_DEPTH_M] };
}

/**
 * The black frame of an opening, inside its bounds: a post at each end and a
 * head on top; a window also gets slim mullions between its panes and, when
 * tall, a transom. An opening has no glass.
 */
export function frameBars(
  kind: Opening["kind"],
  widthM: number,
  heightM: number,
): FrameBar[] {
  const postHeight = heightM - FRAME_HEAD_M;
  const posts = [-1, 1].map((sign) =>
    bar(
      sign * (widthM / 2 - FRAME_POST_M / 2),
      postHeight / 2,
      FRAME_POST_M,
      postHeight,
    ),
  );
  const head = bar(0, heightM - FRAME_HEAD_M / 2, widthM, FRAME_HEAD_M);
  if (kind !== "window") return [...posts, head];
  const innerWidth = widthM - 2 * FRAME_POST_M;
  const mullions = mullionOffsets(widthM).map((x) =>
    bar(x, postHeight / 2, FRAME_MULLION_M, postHeight),
  );
  const transoms =
    heightM >= FRAME_TRANSOM_MIN_OPENING_M
      ? [bar(0, FRAME_TRANSOM_HEIGHT_M, innerWidth, FRAME_MULLION_M)]
      : [];
  return [...posts, head, ...mullions, ...transoms];
}
