import {
  insertShapePoint,
  moveCorner,
  moveShapePoint,
  regionFromPoints,
  removeShapePoint,
  sameShape,
  shapeOf,
  type Corner,
  type Point,
  type Region,
} from "@vm-planner/wall";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { useLang } from "../lang.ts";
import { frameTag, tagPlace, type FrameStatus } from "./frame-text.ts";
import { FRAME_TEXT } from "./text.ts";
import {
  cornerKey,
  cornerPoint,
  edgeKey,
  isArrowKey,
  pointKey,
  type KeyResult,
} from "./shape-keys.ts";
import { ShapeHandles, ShapeOutline, edgeMiddle } from "./ShapeLayer.tsx";
import { useBoxSize } from "./use-box-size.ts";

type Props = {
  /** The stored frame, or `null` before one was drawn. */
  readonly region: Region | null;
  readonly status: FrameStatus;
  /** Whether the frame can be drawn and changed; handles show only then. */
  readonly editable: boolean;
  /** Called once, on pointer up, with the finished frame. */
  readonly onCommit: (region: Region) => void;
  /** Drawn inside the frame, under its handles; hidden while a frame is being drawn. */
  readonly markers?: ReactNode;
};

type DragKind =
  | { readonly kind: "new"; readonly anchor: Point }
  | {
      readonly kind: "corner";
      readonly corner: Corner;
      readonly start: Region;
      /** From the pointer to the corner at pointer down, so a grab off the corner does not jump. */
      readonly grab: Point;
    }
  | {
      /** The middle handle of an edge: a new point on it, which the pointer then carries. */
      readonly kind: "edge";
      readonly edge: number;
      readonly start: Region;
      readonly grab: Point;
      /** Where the pointer went down, in client pixels: a release within the slop changes nothing. */
      readonly down: Point;
    }
  | {
      readonly kind: "point";
      readonly index: number;
      readonly start: Region;
      readonly grab: Point;
      readonly down: Point;
    };

/** The pointer that started the drag is the only one that moves, ends or cancels it. */
type Drag = DragKind & { readonly pointerId: number };

const CORNERS: readonly Corner[] = ["nw", "ne", "sw", "se"];
const HANDLE_POSITION: Readonly<Record<Corner, string>> = {
  nw: "left-0 top-0",
  ne: "left-full top-0",
  sw: "left-0 top-full",
  se: "left-full top-full",
};
const CURSOR: Readonly<Record<Corner, string>> = {
  nw: "cursor-nwse-resize",
  se: "cursor-nwse-resize",
  ne: "cursor-nesw-resize",
  sw: "cursor-nesw-resize",
};
const PRIMARY_BUTTON = 0;
const PERCENT = 100;
/** Two releases on the same point this close in time are a double-click. */
const DOUBLE_TAP_MS = 400;
/** Two frames closer than this (a fraction of the photo) are the same frame. */
const SAME_FRAME = 1e-9;
/** A click or tap on a handle may drift this far (client px) and still count as released where it went down. */
const CLICK_SLOP_PX = 3;

const percent = (fraction: number): string => `${String(fraction * PERCENT)}%`;

const regionFor = (drag: DragKind, point: Point): Region | null => {
  if (drag.kind === "new") {
    return regionFromPoints(drag.anchor, point);
  }
  const target = { x: point.x + drag.grab.x, y: point.y + drag.grab.y };
  switch (drag.kind) {
    case "corner":
      return moveCorner(drag.start, drag.corner, target);
    case "edge":
      return insertShapePoint(drag.start, drag.edge, target);
    case "point":
      return moveShapePoint(drag.start, drag.index, target);
  }
};

/**
 * Whether a handle drag of the shape is still a click: the pointer is within the slop of where it
 * went down, compared in pixels because the target is rebuilt from the pointer plus the grab
 * offset, which is not exact, and a finger or mouse drifts a little.
 */
const isClick = (drag: Drag, event: PointerEvent): boolean =>
  (drag.kind === "edge" || drag.kind === "point") &&
  Math.hypot(event.clientX - drag.down.x, event.clientY - drag.down.y) <=
    CLICK_SLOP_PX;

/** A corner drag that ends where it began changes nothing. */
const isUnchanged = (drag: Drag, finished: Region): boolean =>
  drag.kind === "corner" &&
  sameFrame(finished, drag.start) &&
  sameShape(finished, drag.start);

const sameFrame = (a: Region, b: Region): boolean =>
  Math.abs(a.x - b.x) < SAME_FRAME &&
  Math.abs(a.y - b.y) < SAME_FRAME &&
  Math.abs(a.width - b.width) < SAME_FRAME &&
  Math.abs(a.height - b.height) < SAME_FRAME;

const tagClass =
  "pointer-events-none absolute whitespace-nowrap bg-sketch px-2 py-1 text-xs text-ink";

/**
 * The box over the photo (it equals the image box) with the frame in it. Pointer down on the
 * photo starts a new frame, a handle moves its corner; the store hears of it on pointer up only.
 */
export function FrameOverlay({
  region,
  status,
  editable,
  onCommit,
  markers,
}: Props): ReactElement {
  const text = FRAME_TEXT[useLang()];
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [preview, setPreview] = useState<Region | null>(null);
  // The last release on a point that moved nothing. A double-click is not an event of the
  // handle: the box holds the pointer, so the browser aims it at the box. Two such releases
  // on the same point, close in time, remove it.
  const lastTap = useRef<{
    readonly index: number;
    readonly at: number;
  } | null>(null);

  const size = useBoxSize(box);
  // The handle that takes the focus once the frame a key changed is drawn (its handle may be new).
  const focusAfter = useRef<number | Corner | null>(null);
  useEffect(() => {
    if (focusAfter.current !== null) {
      // Where the shape became a rectangle again no point is left: an edge handle takes the focus.
      const handles = box.current;
      const attribute =
        typeof focusAfter.current === "number" ? "point" : "corner";
      (
        handles?.querySelector<HTMLElement>(
          `[data-${attribute}="${String(focusAfter.current)}"]`,
        ) ?? handles?.querySelector<HTMLElement>('[data-edge="0"]')
      )?.focus();
      focusAfter.current = null;
    }
  }, [region]);

  /**
   * Commits what a key did to the frame; a key that does nothing keeps its default. A result that
   * equals the stored frame (a point at the photo's edge, pushed further out) is not committed:
   * it would drop the detection and start a new one.
   */
  const commitKey = (event: KeyboardEvent, result: KeyResult | null): void => {
    if (result === null || drag !== null) {
      return;
    }
    event.preventDefault();
    if (
      region !== null &&
      sameFrame(result.region, region) &&
      sameShape(result.region, region)
    ) {
      return;
    }
    focusAfter.current = result.focus;
    onCommit(result.region);
  };

  /**
   * A key on a point or a corner. Alt, Ctrl or Meta with a key is the browser's (Alt+Left is
   * back): not handled. An arrow key never scrolls the page, whether the move happens or is refused.
   */
  const onKeyHandle = (
    event: KeyboardEvent,
    result: () => KeyResult | null,
  ): void => {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    if (isArrowKey(event.key)) {
      event.preventDefault();
    }
    commitKey(event, result());
  };

  const pointOf = (event: PointerEvent): Point => {
    const rect = box.current?.getBoundingClientRect();
    return rect === undefined
      ? { x: Number.NaN, y: Number.NaN }
      : {
          x: (event.clientX - rect.left) / rect.width,
          y: (event.clientY - rect.top) / rect.height,
        };
  };

  const begin = (event: PointerEvent, next: DragKind): void => {
    // A second pointer (another finger) never replaces the drag that is running.
    if (drag !== null) {
      return;
    }
    box.current?.setPointerCapture(event.pointerId);
    setDrag({ ...next, pointerId: event.pointerId });
    setPreview(null);
  };

  /** Starts an edge or point drag; the grab offset keeps a handle from jumping to the pointer. */
  const grabHandle = (
    event: PointerEvent,
    start: Region,
    target: Point,
    handle:
      | { readonly kind: "edge"; readonly edge: number }
      | { readonly kind: "point"; readonly index: number },
  ): void => {
    const at = pointOf(event);
    begin(event, {
      ...handle,
      start,
      grab: { x: target.x - at.x, y: target.y - at.y },
      down: { x: event.clientX, y: event.clientY },
    });
  };

  const shown = drag === null ? region : (preview ?? region);
  const label = frameTag(status);

  return (
    <div
      ref={box}
      className={`absolute inset-0 touch-none select-none ${editable ? "cursor-crosshair" : "pointer-events-none"}`}
      // A selected tag or handle would start a native drag, and the browser cancels the pointer.
      onDragStart={(event) => {
        event.preventDefault();
      }}
      onPointerDown={(event) => {
        if (editable && event.button === PRIMARY_BUTTON) {
          begin(event, { kind: "new", anchor: pointOf(event) });
        }
      }}
      onPointerMove={(event) => {
        if (drag !== null && event.pointerId === drag.pointerId) {
          // Within the click slop a handle has not been dragged yet: no moved point is shown.
          if (isClick(drag, event)) {
            setPreview(null);
            return;
          }
          const next = regionFor(drag, pointOf(event));
          // A shape stops at the last valid place; a frame that is too small is not drawn.
          if (next !== null || drag.kind === "new" || drag.kind === "corner") {
            setPreview(next);
          }
        }
      }}
      onPointerUp={(event) => {
        if (drag === null || event.pointerId !== drag.pointerId) {
          return;
        }
        const click = isClick(drag, event);
        const finished =
          regionFor(drag, pointOf(event)) ??
          (drag.kind === "edge" || drag.kind === "point" ? preview : null);
        setDrag(null);
        setPreview(null);
        if (drag.kind === "point" && click) {
          // Released where it went down: nothing changed, but maybe it is the second tap.
          const now = event.timeStamp;
          const again =
            lastTap.current?.index === drag.index &&
            now - lastTap.current.at <= DOUBLE_TAP_MS;
          lastTap.current = again ? null : { index: drag.index, at: now };
          const next =
            again && region !== null
              ? removeShapePoint(region, drag.index)
              : null;
          if (next !== null) {
            onCommit(next);
          }
          return;
        }
        lastTap.current = null;
        // A handle released without moving keeps its frame: committing would drop the list.
        if (
          finished !== null &&
          !(drag.kind === "edge" && click) &&
          !isUnchanged(drag, finished)
        ) {
          onCommit(finished);
        }
      }}
      onPointerCancel={(event) => {
        if (drag !== null && event.pointerId === drag.pointerId) {
          setDrag(null);
          setPreview(null);
        }
      }}
    >
      {shown === null ? (
        // Not while a frame is being drawn: a drag too small to make a frame leaves `shown` null.
        editable && drag === null ? (
          <div className="pointer-events-none absolute inset-0 grid animate-fade-in place-items-center bg-ground/50 p-6">
            <p className="max-w-[28em] bg-ground px-5 py-4 text-center text-base text-ink">
              {text.noFrameHint}
            </p>
          </div>
        ) : null
      ) : (
        <>
          <ShapeOutline region={shown} />
          <div
            data-testid="frame"
            className={`absolute border-2 ${shown.shape === undefined ? "border-dashed border-sketch outline outline-1 outline-paper" : "border-transparent"}`}
            style={{
              left: percent(shown.x),
              top: percent(shown.y),
              width: percent(shown.width),
              height: percent(shown.height),
            }}
          >
            {label === null ? null : (
              <span
                className={`${tagClass} ${tagPlace(editable, shown.y, size.height)}`}
              >
                {label}
              </span>
            )}
            {drag === null ? markers : null}
            {editable && shown.shape === undefined
              ? CORNERS.map((corner) => (
                  <button
                    type="button"
                    key={corner}
                    data-corner={corner}
                    aria-label={text.moveCorner(text.corner[corner])}
                    className={`group absolute grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center ${HANDLE_POSITION[corner]} ${CURSOR[corner]}`}
                    onPointerDown={(event) => {
                      if (event.button === PRIMARY_BUTTON && region !== null) {
                        event.stopPropagation();
                        const at = pointOf(event);
                        const target = cornerPoint(region, corner);
                        begin(event, {
                          kind: "corner",
                          corner,
                          start: region,
                          grab: { x: target.x - at.x, y: target.y - at.y },
                        });
                      }
                    }}
                    onKeyDown={(event) => {
                      onKeyHandle(event, () =>
                        region === null
                          ? null
                          : cornerKey(
                              region,
                              corner,
                              event.key,
                              event.shiftKey,
                              size,
                            ),
                      );
                    }}
                  >
                    <span className="size-3 bg-sketch outline outline-1 outline-paper/0 transition group-hover:scale-125 group-hover:bg-accent group-hover:outline-paper" />
                  </button>
                ))
              : null}
          </div>
          {editable && region !== null ? (
            <ShapeHandles
              region={shown}
              box={size}
              onGrabEdge={(event, edge) => {
                grabHandle(event, region, edgeMiddle(region, edge), {
                  kind: "edge",
                  edge,
                });
              }}
              onGrabPoint={(event, index) => {
                const [x, y] = shapeOf(region)[index] ?? [0, 0];
                grabHandle(event, region, { x, y }, { kind: "point", index });
              }}
              onKeyEdge={(event, edge) => {
                commitKey(event, edgeKey(region, edge, event.key));
              }}
              onKeyPoint={(event, index) => {
                onKeyHandle(event, () =>
                  pointKey(region, index, event.key, event.shiftKey, size),
                );
              }}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
