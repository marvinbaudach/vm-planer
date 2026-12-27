import {
  SNAP_DISTANCE,
  boxOf,
  floorLine,
  moveFixture,
  moveFixtureY,
  setColumns,
  setFixtureHeight,
  snapColumns,
  snapTo,
  standsOnFloor,
  type ColumnAnchor,
  type Fixture,
} from "@vm-planner/wall";
import {
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { fixtureBox, withDrawnBox } from "./geometry.ts";

/** What is being dragged: the whole fixture, one of its two width handles, or its top edge. */
export type GrabKind = "move" | "left" | "right" | "top";

type Grab = {
  readonly kind: GrabKind;
  /** The fixture as it was at pointer down; every preview starts from it. */
  readonly fixture: Fixture;
  /** The line the photo's fixtures stand on, at pointer down: a fixture that is dragged does not move it. */
  readonly floor: number;
  readonly startX: number;
  readonly startY: number;
};

/** What a drag reports to the store: one action per thing it changed. */
export type FixtureDragActions = {
  readonly onMove: (fixtureId: string, x: number) => void;
  readonly onMoveY: (fixtureId: string, y: number) => void;
  readonly onHeight: (fixtureId: string, height: number) => void;
  readonly onColumns: (
    fixtureId: string,
    columns: number,
    anchor: ColumnAnchor,
  ) => void;
};

/** Handlers for the region box, which hears every drag once the pointer is captured there. */
export type RegionHandlers = {
  readonly onPointerDownCapture: () => void;
  readonly onPointerMove: (event: PointerEvent) => void;
  readonly onPointerUp: () => void;
  readonly onPointerCancel: () => void;
  readonly onClickCapture: (event: MouseEvent) => void;
};

type FixtureDrag = {
  readonly regionRef: RefObject<HTMLDivElement | null>;
  /** The fixtures as drawn: the one being dragged at its preview position. */
  readonly shown: (fixtures: readonly Fixture[]) => readonly Fixture[];
  /** The id of the fixture being moved or resized, once its preview shows. */
  readonly moving: string | null;
  readonly begin: (
    event: PointerEvent,
    fixture: Fixture,
    kind: GrabKind,
  ) => void;
  readonly regionHandlers: RegionHandlers;
};

/** A press that moves less than this (in px) is a click. */
const DRAG_THRESHOLD = 4;
const PRIMARY_BUTTON = 0;
const NO_BUTTON = 0;

/** The anchor of a width drag is the edge the handle is not on. */
const ANCHOR: Readonly<Record<"left" | "right", ColumnAnchor>> = {
  left: "right",
  right: "left",
};

/**
 * A move up or down holds the fixture's own line until the pointer has left it by
 * `SNAP_DISTANCE`, so a slide along the wall keeps the height; beyond that the bottom edge follows
 * the pointer and snaps to the floor line. It starts from the box that is drawn, as the store
 * does. A slide that stays within the hold returns a fixture without a box as it is. A fixture
 * that stands on the floor (`standsOnFloor`) moves sideways only.
 */
function movedOf(grab: Grab, dx: number, dy: number): Fixture {
  const sideways = moveFixture(grab.fixture, grab.fixture.x + dx);
  if (Math.abs(dy) <= SNAP_DISTANCE || standsOnFloor(sideways)) {
    return sideways;
  }
  const start = withDrawnBox(sideways);
  const box = boxOf(start);
  const bottom = snapTo(box.y + box.height + dy, [grab.floor]);
  return moveFixtureY(start, bottom - box.height);
}

/**
 * The top edge follows the pointer, the bottom edge stays. The drawn box can be larger than the
 * stored one (a fixture in front), so the pointer's move is scaled back to the stored height.
 */
function tallerOf(grab: Grab, dy: number): Fixture {
  const start = withDrawnBox(grab.fixture);
  const { height } = boxOf(start);
  const scale = fixtureBox(start).height / height;
  return setFixtureHeight(start, height - dy / scale);
}

/** The fixture as the drag would leave it; `dx` and `dy` are the pointer's move as fractions of the region. */
function previewOf(grab: Grab, dx: number, dy: number): Fixture {
  const { fixture, kind } = grab;
  if (kind === "move") {
    return movedOf(grab, dx, dy);
  }
  if (kind === "top") {
    return tallerOf(grab, dy);
  }
  const desired = kind === "right" ? fixture.width + dx : fixture.width - dx;
  return setColumns(fixture, snapColumns(fixture, desired), ANCHOR[kind]);
}

/**
 * Moving a fixture and changing its width by dragging. The preview lives here and the store
 * hears of the drag once, on pointer up, and only for what it changed (the place, the line, the
 * height or the width). The pointer is
 * captured on the region box once a move passes the threshold, so a press without a move
 * stays a plain click on the tag or slot.
 */
export function useFixtureDrag(
  fixtures: readonly Fixture[],
  { onMove, onMoveY, onHeight, onColumns }: FixtureDragActions,
): FixtureDrag {
  const regionRef = useRef<HTMLDivElement>(null);
  // The grab and the latest preview live in refs: pointer up must see what the last pointer
  // move wrote, whether or not React has rendered it yet. The preview is state as well, for
  // drawing.
  const grabRef = useRef<Grab | null>(null);
  const previewRef = useRef<Fixture | null>(null);
  const [preview, setPreviewState] = useState<Fixture | null>(null);
  // Set when a drag ends, so the click some browsers send after it does not select.
  const swallowClick = useRef(false);

  const setPreview = (next: Fixture | null): void => {
    previewRef.current = next;
    setPreviewState(next);
  };

  const end = (): void => {
    grabRef.current = null;
    setPreview(null);
  };

  const commit = (from: Grab, to: Fixture): void => {
    if (from.kind === "move") {
      if (to.x !== from.fixture.x) {
        onMove(to.id, to.x);
      }
      // A fixture without a box that only slid sideways has none in the preview either.
      const before = boxOf(withDrawnBox(from.fixture));
      if (to.y !== undefined && to.y !== before.y) {
        onMoveY(to.id, to.y);
      }
    } else if (from.kind === "top") {
      if (
        to.height !== undefined &&
        to.height !== boxOf(withDrawnBox(from.fixture)).height
      ) {
        onHeight(to.id, to.height);
      }
    } else if (to.columns !== from.fixture.columns) {
      onColumns(to.id, to.columns, ANCHOR[from.kind]);
    }
  };

  const regionHandlers: RegionHandlers = {
    onPointerDownCapture: () => {
      swallowClick.current = false;
    },
    onPointerMove: (event) => {
      const grab = grabRef.current;
      if (grab === null) {
        return;
      }
      if (event.buttons === NO_BUTTON) {
        // The button was released where nothing heard it.
        end();
        return;
      }
      const dxPx = event.clientX - grab.startX;
      const dyPx = event.clientY - grab.startY;
      const dragging = previewRef.current !== null;
      const started =
        dragging ||
        grab.kind !== "move" ||
        Math.hypot(dxPx, dyPx) > DRAG_THRESHOLD;
      if (!started) {
        return;
      }
      if (!dragging && grab.kind === "move") {
        regionRef.current?.setPointerCapture(event.pointerId);
      }
      const box = regionRef.current?.getBoundingClientRect();
      // A region without a size (not laid out) has nothing to move over.
      const share = (px: number, size: number | undefined): number =>
        size === undefined || size <= 0 ? 0 : px / size;
      setPreview(
        previewOf(grab, share(dxPx, box?.width), share(dyPx, box?.height)),
      );
    },
    onPointerUp: () => {
      const grab = grabRef.current;
      const last = previewRef.current;
      if (grab === null) {
        return;
      }
      end();
      if (last !== null) {
        swallowClick.current = true;
        commit(grab, last);
      }
    },
    onPointerCancel: end,
    onClickCapture: (event) => {
      if (swallowClick.current) {
        swallowClick.current = false;
        event.stopPropagation();
      }
    },
  };

  return {
    regionRef,
    moving: preview?.id ?? null,
    shown: (fixtures) =>
      preview === null
        ? fixtures
        : fixtures.map((fixture) =>
            fixture.id === preview.id ? preview : fixture,
          ),
    begin: (event, fixture, kind) => {
      if (event.button !== PRIMARY_BUTTON) {
        return;
      }
      if (kind !== "move") {
        regionRef.current?.setPointerCapture(event.pointerId);
      }
      grabRef.current = {
        kind,
        fixture,
        floor: floorLine(fixtures),
        startX: event.clientX,
        startY: event.clientY,
      };
      setPreview(null);
    },
    regionHandlers,
  };
}
