import type {
  Figure,
  Fixture,
  Product,
  Region,
  SlotRef,
} from "@vm-planner/wall";
import { useEffect, useRef, useState, type ReactElement } from "react";
import type { Selection } from "../store-types.ts";
import { planSketch, type Size } from "../step3/sketch-layout.ts";
import { paintSketch } from "../step3/sketch-paint.ts";
import { FADED } from "./carry.ts";
import { percent } from "./css.ts";
import type { Held } from "./held.ts";
import { aimOf, landingOf } from "./preview.ts";
import { useSketchImages } from "./useSketchImages.ts";

type Props = {
  readonly region: Region;
  /** The photo's size in pixels; the picture has the region's ratio of it, as the export does. */
  readonly photo: Size;
  /** The fixtures as the sketch draws them, a dragged one at its preview position. */
  readonly fixtures: readonly Fixture[];
  readonly products: readonly Product[];
  /** The figure of the mannequins: the brand's. */
  readonly figure?: Figure;
  readonly selection: Selection | null;
  /**
   * The picture leaves out the garment being carried off a slot (the page shows it lifted) and
   * the piece of the slot that shows a ghost (the page shows the ghost instead).
   */
  readonly held: Held | null;
  /** The slot a product or garment is being dragged over. */
  readonly over: SlotRef | null;
  /** The fixture a carried piece has reached (`reachOf`): it is painted on a canvas of its own, in front, and the rest fades. */
  readonly reached: string | null;
  /** The picture comes in with a fade: an arrangement has just landed. */
  readonly fadeIn?: boolean;
};

/** The canvas has this many pixels per pixel of the plan, so the picture stays sharp on the stage. */
const PIXEL_RATIO = 2;

/** The fixtures with the pieces at `slots` taken out; the same array when there is none. */
function withoutPieces(
  fixtures: readonly Fixture[],
  slots: readonly SlotRef[],
): readonly Fixture[] {
  if (slots.length === 0) {
    return fixtures;
  }
  return fixtures.map((fixture) => ({
    ...fixture,
    slots: fixture.slots.map((slot, index) =>
      slots.some(
        (ref) => ref.fixtureId === fixture.id && ref.slotIndex === index,
      )
        ? null
        : slot,
    ),
  }));
}

/** The slot the page shows a ghost on (a product would land there), if any. */
function ghostedSlot(
  fixtures: readonly Fixture[],
  held: Held | null,
  selection: Selection | null,
  over: SlotRef | null,
): SlotRef | null {
  // A dragged product lands on the slot it is over, a hovered one where a click would put it.
  const aimed =
    held === null
      ? null
      : held.by === "drag"
        ? over
        : aimOf(fixtures, selection, held);
  const fixture =
    aimed === null
      ? undefined
      : fixtures.find(({ id }) => id === aimed.fixtureId);
  if (aimed === null || fixture === undefined) {
    return null;
  }
  return landingOf(fixture, aimed.slotIndex, held, true, true).ghost === null
    ? null
    : aimed;
}

/** The product photos the placed pieces need, each url once. */
function photoUrls(
  fixtures: readonly Fixture[],
  products: readonly Product[],
): readonly string[] {
  const urls = fixtures.flatMap(({ slots }) =>
    slots.flatMap((slot) => {
      const product = products.find(({ id }) => id === slot?.productId);
      return product === undefined ? [] : [product.imageUrl];
    }),
  );
  return [...new Set(urls)];
}

/**
 * The arrangement as a picture over the photo: a canvas filling the region box, painted by the
 * export's own `planSketch` and `paintSketch`, again whenever the fixtures, the products or a
 * loaded photo change (not for fixtures that are the same). It takes no pointer events and is hidden from assistive technology (the
 * slots over it are the interface). Without `createImageBitmap` or a 2D context it paints nothing.
 */
export function SketchPicture({
  region,
  photo,
  fixtures,
  products,
  selection,
  held,
  over,
  reached,
  figure,
  fadeIn = false,
}: Props): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reachedRef = useRef<HTMLCanvasElement>(null);
  // Whether the second canvas holds a picture, so that it is only cleared when it has to be.
  const reachedHolds = useRef(false);
  const images = useSketchImages(photoUrls(fixtures, products));
  const carried = held?.by === "drag" ? held.from : undefined;
  const ghosted = ghostedSlot(fixtures, held, selection, over);
  const left = withoutPieces(fixtures, [
    ...(carried === undefined ? [] : [carried]),
    ...(ghosted === null ? [] : [ghosted]),
  ]);
  // A drag preview is a new array on every pointer move: paint again only when it differs.
  const [planned, setPlanned] = useState(left);
  if (planned !== left && JSON.stringify(planned) !== JSON.stringify(left)) {
    setPlanned(left);
  }
  const { width, height } = photo;

  useEffect(() => {
    if (typeof createImageBitmap !== "function") {
      return;
    }
    /** Paints `list` onto `canvas`; false when the canvas has no 2D context. */
    const paint = (
      canvas: HTMLCanvasElement,
      list: readonly Fixture[],
    ): boolean => {
      const ctx = canvas.getContext("2d");
      if (ctx === null) {
        return false;
      }
      const plan = planSketch({
        region,
        photo: { width, height },
        fixtures: list,
        products,
        ...(figure === undefined ? {} : { figure }),
      });
      // Resizing clears the canvas and resets its transform; it is not done for a repaint of the
      // same size, which happens on every pointer move of a drag.
      const pixelWidth = plan.size.width * PIXEL_RATIO;
      const pixelHeight = plan.size.height * PIXEL_RATIO;
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      ctx.setTransform(PIXEL_RATIO, 0, 0, PIXEL_RATIO, 0, 0);
      ctx.clearRect(0, 0, plan.size.width, plan.size.height);
      paintSketch(ctx, plan, images);
      return true;
    };
    const canvas = canvasRef.current;
    const front = planned.find(({ id }) => id === reached);
    if (canvas !== null) {
      paint(
        canvas,
        front === undefined
          ? planned
          : planned.filter(({ id }) => id !== front.id),
      );
    }
    const frontCanvas = reachedRef.current;
    if (frontCanvas === null) {
      return;
    }
    if (front !== undefined) {
      reachedHolds.current = paint(frontCanvas, [front]);
    } else if (reachedHolds.current) {
      frontCanvas
        .getContext("2d")
        ?.clearRect(0, 0, frontCanvas.width, frontCanvas.height);
      reachedHolds.current = false;
    }
  }, [region, width, height, planned, reached, products, figure, images]);

  const faded = reached !== null;
  const box = {
    left: percent(region.x),
    top: percent(region.y),
    width: percent(region.width),
    height: percent(region.height),
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        data-testid="sketch-picture"
        data-faded={faded ? "" : undefined}
        aria-hidden="true"
        // The fade comes in over 150 ms and goes at once: the reached fixture returns to this canvas in the same frame.
        className={`pointer-events-none absolute ${fadeIn ? "animate-picture-in" : ""} ${faded ? `transition-opacity ${FADED}` : ""}`}
        style={box}
      />
      <canvas
        ref={reachedRef}
        data-testid="sketch-picture-reached"
        aria-hidden="true"
        className="pointer-events-none absolute"
        style={box}
      />
    </>
  );
}
