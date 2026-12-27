import type { Fixture, Region } from "@vm-planner/wall";
import type { MouseEvent, PointerEvent, ReactElement } from "react";
import { fixtureTypeName } from "../fixture-names.ts";
import { useLang } from "../lang.ts";
import { percent } from "./css.ts";
import type { Point } from "./draft.ts";
import { FRONT_DROP, fixtureBox } from "./geometry.ts";
import { DRAFT_TEXT } from "./text-bar.ts";

type Props = {
  readonly region: Region;
  /** The ghost the stage paints: the draft at the pointer, or at its start place. */
  readonly ghost: Fixture;
  /** A fixture of the same depth stands where the ghost is: it shows the warning colour and tag. */
  readonly taken: boolean;
  /** The pointer, as a place in the region box; `null` when it is away. */
  readonly onPointer: (at: Point | null) => void;
  /** A click: the place in the region box it hit. */
  readonly onPlace: (at: Point) => void;
};

/** The ghost's tag stands above its frame, or inside it when the frame is at the region's top. */
const TAG_ABOVE_FROM = 0.1;

const TAG_FONT = "max(9px, 1.1em)";

/** Where an event hit the layer, as fractions of its box. */
function pointOf(event: MouseEvent | PointerEvent): Point | null {
  const rect = event.currentTarget.getBoundingClientRect();
  return rect.width === 0 || rect.height === 0
    ? null
    : {
        x: (event.clientX - rect.left) / rect.width,
        y: (event.clientY - rect.top) / rect.height,
      };
}

/**
 * The layer over the region box while a draft is open: it frames the ghost (accent, or the
 * warning colour when the place is taken), tags it, follows the pointer and places on a click.
 * The sketch under it is inert, so this is the only thing in the box that hears the pointer. It
 * is not an interface of its own: «Hier absetzen» in the sidebar is the way for the keyboard.
 */
export function DraftLayer({
  region,
  ghost,
  taken,
  onPointer,
  onPlace,
}: Props): ReactElement {
  const t = DRAFT_TEXT[useLang()];
  const box = fixtureBox(ghost);
  const border = taken ? "border-warn" : "border-accent";
  const face = taken ? "bg-warn" : "bg-accent";
  return (
    <div
      data-testid="draft-layer"
      aria-hidden="true"
      className="absolute cursor-crosshair touch-none select-none"
      onPointerMove={(event) => {
        onPointer(pointOf(event));
      }}
      onPointerLeave={() => {
        onPointer(null);
      }}
      onClick={(event) => {
        const at = pointOf(event);
        // Not gated on `taken`: that describes the ghost at the last pointer move, and a touch tap
        // sends none. The store refuses a taken place itself.
        if (at !== null) {
          onPlace(at);
        }
      }}
      style={{
        left: percent(region.x),
        top: percent(region.y),
        width: percent(region.width),
        height: percent(region.height),
      }}
    >
      {ghost.depth === "front" ? (
        // A fixture in front is drawn this far below the box it stands in: the pointer, which is
        // its bottom centre, must reach there to set it on the floor line.
        <div
          data-testid="draft-strip"
          className="absolute inset-x-0 top-full"
          style={{ height: percent(FRONT_DROP) }}
        />
      ) : null}
      <div
        data-testid="draft-frame"
        data-taken={taken ? "" : undefined}
        className={`pointer-events-none absolute border-2 ${border}`}
        style={{
          left: percent(box.left),
          top: percent(box.top),
          width: percent(box.width),
          height: percent(box.height),
          // A hairline outside, so the frame holds on a pale wall as on a dark one.
          boxShadow: "0 0 0 1px var(--color-sketch)",
        }}
      >
        <span
          data-testid="draft-tag"
          className={`absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-[2px] px-[0.7em] text-sketch ${face}`}
          style={{
            fontSize: TAG_FONT,
            top: box.top < TAG_ABOVE_FROM ? 0 : undefined,
            bottom: box.top < TAG_ABOVE_FROM ? undefined : "100%",
          }}
        >
          {taken ? t.tagTaken : t.tagNew(fixtureTypeName(ghost.type))}
        </span>
      </div>
    </div>
  );
}
