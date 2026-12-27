import type { Fixture } from "@vm-planner/wall";
import type { PointerEvent, ReactElement } from "react";
import { FADED, RESTING } from "./carry.ts";
import { percent } from "./css.ts";
import { useLang } from "../lang.ts";
import { tagText } from "./labels.ts";
import { TAG_HEIGHT_EM, tagTop, type Edge } from "./tag-layout.ts";
import { TAG_TEXT } from "./text-bar.ts";
import type { GrabKind } from "./useFixtureDrag.ts";

type Props = {
  readonly fixture: Fixture;
  readonly selected: boolean;
  /** This is the fixture in focus: its tag is fully visible. */
  readonly focused: boolean;
  /** Another fixture is in focus: this tag fades. */
  readonly faded: boolean;
  /** The pointer entered or left the tag. */
  readonly onPoint: (pointed: boolean) => void;
  /** 0 is the lowest lane; each lane above it lifts the tag by one tag's height. */
  readonly lane: number;
  /** How many lanes the tag's group uses. */
  readonly lanes: number;
  /** The top of what the tag must stand above, as a fraction of the region's height. */
  readonly baseline: number;
  /** Where the tag is centred, as a fraction of the region's width. */
  readonly centre: number;
  /** The top of what the stage shows, as a fraction of the region's height (negative: above the region). */
  readonly ceiling: number;
  readonly onSelect: () => void;
  readonly onGrab: (
    event: PointerEvent,
    fixture: Fixture,
    kind: GrabKind,
  ) => void;
};

const TAG_FONT = "max(9px, 1.1em)";

const calcOf = ({ fraction, em }: Edge): string =>
  `calc(${percent(fraction)} + ${String(em)}em)`;

/**
 * A fixture's tag, centred over it (or as near as the stage shows) and above everything near it (`tagLayout` sets the
 * baseline and the lane; a stack that would leave the stage is shifted down into it, `tagTop`). The tags have a layer of their own above every fixture, and none
 * covers a fixture or another tag, so every tag and every slot can be pressed. The selected
 * tag is above the others.
 */
export function SketchTag({
  fixture,
  selected,
  focused,
  faded,
  onPoint,
  lane,
  lanes,
  baseline,
  centre,
  ceiling,
  onSelect,
  onGrab,
}: Props): ReactElement {
  const t = TAG_TEXT[useLang()];
  const { free, floor } = tagTop({ lane, lanes, baseline }, ceiling);
  return (
    // The wrapper has the tag's font size, so the lift, the lanes and the button's height are in
    // the same em, whether the font is 1.1 em of the sketch or the 9 px floor of a small photo.
    <div
      data-faded={faded ? "" : undefined}
      data-fixture-tag={fixture.id}
      className={`absolute -translate-x-1/2 transition-opacity ${faded ? FADED : focused ? "" : RESTING}`}
      onPointerEnter={() => {
        onPoint(true);
      }}
      onPointerLeave={() => {
        onPoint(false);
      }}
      style={{
        fontSize: TAG_FONT,
        left: percent(centre),
        top: `max(${calcOf(free)}, ${calcOf(floor)})`,
        zIndex: selected ? 1 : 0,
      }}
    >
      <button
        type="button"
        aria-pressed={selected}
        title={t.drag}
        onPointerDown={(event) => {
          onGrab(event, fixture, "move");
        }}
        onClick={onSelect}
        className={`pointer-events-auto cursor-move whitespace-nowrap rounded-[2px] border border-sketch transition focus-visible:outline-sketch enabled:active:scale-[0.97] ${selected ? "bg-sketch text-paper enabled:hover:brightness-125" : "bg-paper text-sketch enabled:hover:bg-paper-shade enabled:hover:shadow-[0_1px_6px_rgb(20_19_18/0.25)]"}`}
        style={{
          minHeight: `${String(TAG_HEIGHT_EM)}em`,
          padding: "0 0.7em",
          fontSize: "inherit",
        }}
      >
        {tagText(fixture)}
      </button>
    </div>
  );
}
