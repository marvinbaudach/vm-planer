import { collectionOf } from "@vm-planner/wall";
import type {
  ColumnAnchor,
  Fixture,
  FixtureDraft,
  Light,
  Product,
  Region,
  SlotRef,
  Project,
  Sign,
} from "@vm-planner/wall";
import { useState, type ReactElement } from "react";
import type { EditKind } from "../history.ts";
import { useLang } from "../lang.ts";
import { SKETCH_STAGE_HEIGHT_CAP } from "../layout-vars.ts";
import { FrameOverlay } from "../step1/FrameOverlay.tsx";
import type { Selection } from "../store-types.ts";
import { percent } from "./css.ts";
import { ArrangeVeil } from "./ArrangeVeil.tsx";
import { DraftLayer } from "./DraftLayer.tsx";
import { GHOST_ID, ghostOf, takenBy, type Point } from "./draft.ts";
import { carrying, reachOf } from "./carry.ts";
import type { Held, Refusal } from "./held.ts";
import { aimOf } from "./preview.ts";
import { Sketch } from "./Sketch.tsx";
import { STAGE_TEXT } from "./text.ts";
import { SignLayer } from "./SignLayer.tsx";
import { SketchPicture } from "./SketchPicture.tsx";
import { tintFor } from "./tint.ts";
import { useFixtureDrag } from "./useFixtureDrag.ts";
import { FALLBACK_PHOTO_ASPECT, viewAspect, viewOf } from "./view.ts";

type Props = {
  /** An object URL; `null` while the blob loads. */
  readonly imageUrl: string | null;
  readonly region: Region;
  readonly project: Project;
  readonly onSign: (sign: Sign, kind?: EditKind) => void;
  readonly light: Light;
  readonly fixtures: readonly Fixture[];
  readonly products: readonly Product[];
  readonly selection: Selection | null;
  /** The fixture being set up: the stage paints it as a ghost and the sketch under it is inert. */
  readonly draft: FixtureDraft | null;
  /** A click on the ghost: place the draft there. */
  readonly onPlaceDraft: (at: Point) => void;
  /** The product the collection points at, if any. */
  readonly held: Held | null;
  /** The slot that has just refused a piece. */
  readonly refusal: Refusal | null;
  /** The AI is stocking the wall: a veil covers the stage and the sketch does not react. */
  readonly arranging: boolean;
  readonly onCancelArrange: () => void;
  /** How many arrange answers have landed; a change fades the picture in once. */
  readonly landings: number;
  readonly onHold: (held: Held | null) => void;
  readonly onSelect: (selection: Selection | null) => void;
  readonly onPlace: (
    fixtureId: string,
    slotIndex: number,
    productId: string,
  ) => void;
  readonly onMoveGarment: (from: SlotRef, to: SlotRef) => void;
  readonly onClear: (fixtureId: string, slotIndex: number) => void;
  readonly onQuantity: (
    fixtureId: string,
    slotIndex: number,
    quantity: number,
  ) => void;
  readonly onMove: (fixtureId: string, x: number) => void;
  readonly onMoveY: (fixtureId: string, y: number) => void;
  readonly onHeight: (fixtureId: string, height: number) => void;
  readonly onColumns: (
    fixtureId: string,
    columns: number,
    anchor: ColumnAnchor,
  ) => void;
};

const NOTHING = (): void => undefined;

const DIM_COLOUR = "rgb(0 0 0 / 0.5)";

/** The ground outside a rectangular frame is darkened by a shadow this wide, cut by the stage's edges. */
const DIM = `0 0 0 100vmax ${DIM_COLOUR}`;

/** The outer ring of a shaped frame's dim, in photo fractions: far past the stage's edges. */
const DIM_REACH = 50;

/** The whole ground and, as a hole (even-odd), the frame's shape, in fractions of the photo. */
const dimPath = (shape: NonNullable<Region["shape"]>): string => {
  const hole = shape
    .map(
      ([x, y], index) => `${index === 0 ? "M" : "L"}${String(x)} ${String(y)}`,
    )
    .join(" ");
  const ground = `M${String(-DIM_REACH)} ${String(-DIM_REACH)}H${String(DIM_REACH)}V${String(DIM_REACH)}H${String(-DIM_REACH)}Z`;
  return `${ground} ${hole}Z`;
};

type Size = { readonly width: number; readonly height: number };

/** The size the photo counts as before it has loaded: the stage's 8:5, in pixels. */
const FALLBACK_PHOTO: Size = {
  width: FALLBACK_PHOTO_ASPECT * 1000,
  height: 1000,
};

/**
 * The frame of the cleared photo with its context, filling the stage, and over it the picture
 * of the arrangement (`SketchPicture`) and the sketch.
 * The photo is laid out whole in a layer that is larger than the stage and shifted, so that the
 * view (`viewOf`: the frame and a margin) is what the stage shows; everything on the photo
 * keeps its percentages and its pointer maths, and the sketch only looks nearer. The ground
 * outside the frame (its shape, when it has one) is dimmed; the photo inside it is shown as it is. The stage has the view's ratio; its height cap
 * (`SKETCH_STAGE_HEIGHT_CAP`) leaves room for what stands around it, so the page does not
 * scroll. The photo layer is the size container, and its font size is 0.887 % of the photo's
 * width, so `em` in the sketch scales with the photo, not with the stage. Before the photo has
 * loaded (and in a test, where none does) the photo counts as 8:5.
 */
export function Step2Stage({
  imageUrl,
  region,
  project,
  onSign,
  light,
  fixtures,
  products,
  selection,
  draft,
  onPlaceDraft,
  held,
  refusal,
  arranging,
  onCancelArrange,
  landings,
  onHold,
  onSelect,
  onPlace,
  onMoveGarment,
  onClear,
  onQuantity,
  onMove,
  onMoveY,
  onHeight,
  onColumns,
}: Props): ReactElement {
  const t = STAGE_TEXT[useLang()];
  const tint = tintFor(light);
  const [photo, setPhoto] = useState<Size | null>(null);
  // The drag preview and the slot a drop is aimed at live here, so the picture under the sketch
  // is painted from what the sketch shows.
  const drag = useFixtureDrag(fixtures, {
    onMove,
    onMoveY,
    onHeight,
    onColumns,
  });
  const drawn = drag.shown(fixtures);
  const [over, setOver] = useState<SlotRef | null>(null);
  // The fixture whose slot the carried piece entered last: it stands in front until the carry ends.
  const [reached, setReached] = useState<string | null>(null);
  if (reached !== null && !carrying(held)) {
    setReached(null);
  }
  // The pointer over the region while a draft is open; away from it the ghost stands at its start place.
  const [pointer, setPointer] = useState<Point | null>(null);
  // The layer is gone when the draft closes, with no pointer leave: the next draft starts at its start place.
  if (draft === null && pointer !== null) {
    setPointer(null);
  }
  const ghost =
    draft === null
      ? null
      : ghostOf(fixtures, GHOST_ID, draft, pointer ?? undefined);
  const taken = ghost !== null && takenBy(fixtures, ghost) !== undefined;
  const onOver = (slot: SlotRef, isOver: boolean): void => {
    if (isOver) {
      setReached((now) => reachOf(now, held, slot));
    }
    // A leave only clears the slot it left, as the enter of the next slot may come first.
    setOver((now) =>
      isOver
        ? slot
        : now?.fixtureId === slot.fixtureId && now.slotIndex === slot.slotIndex
          ? null
          : now,
    );
  };
  // Only an answer that lands while the stage is there fades in; a stage that mounts later does not.
  const [landingsAtMount] = useState(landings);
  const view = viewOf(region);
  const photoAspect =
    photo === null ? FALLBACK_PHOTO_ASPECT : photo.width / photo.height;
  const aspect = viewAspect(view, photoAspect);
  return (
    <div className="flex w-full justify-center bg-surface">
      <div
        data-testid="stage-view"
        className="relative mx-auto max-w-full overflow-hidden bg-surface"
        style={{
          aspectRatio: String(aspect),
          width: `min(100%, calc(${SKETCH_STAGE_HEIGHT_CAP} * ${String(aspect)}))`,
        }}
      >
        <div
          data-testid="photo-layer"
          data-sketch-stage=""
          className="@container absolute"
          style={{
            left: percent(-view.x / view.width),
            top: percent(-view.y / view.height),
            width: percent(1 / view.width),
            height: percent(1 / view.height),
          }}
        >
          {imageUrl === null ? null : (
            <img
              src={imageUrl}
              alt={t.photoAlt}
              draggable={false}
              className="block size-full select-none"
              onLoad={(event) => {
                const { naturalWidth, naturalHeight } = event.currentTarget;
                if (naturalWidth > 0 && naturalHeight > 0) {
                  setPhoto({ width: naturalWidth, height: naturalHeight });
                }
              }}
            />
          )}
          <div className="absolute inset-0 text-[0.887cqw]">
            {region.shape === undefined ? (
              <div
                data-testid="frame-dim"
                className="pointer-events-none absolute"
                style={{
                  left: percent(region.x),
                  top: percent(region.y),
                  width: percent(region.width),
                  height: percent(region.height),
                  boxShadow: DIM,
                }}
              />
            ) : (
              <svg
                data-testid="frame-dim"
                viewBox="0 0 1 1"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 size-full overflow-visible"
              >
                <path
                  data-testid="frame-dim-path"
                  d={dimPath(region.shape)}
                  fillRule="evenodd"
                  fill={DIM_COLOUR}
                />
              </svg>
            )}
            <SketchPicture
              region={region}
              photo={photo ?? FALLBACK_PHOTO}
              fixtures={ghost === null ? drawn : [...drawn, ghost]}
              products={products}
              figure={collectionOf(project).figure}
              selection={selection}
              held={held}
              over={over}
              reached={reached}
              key={landings}
              fadeIn={landings !== landingsAtMount}
            />
            <FrameOverlay
              region={region}
              status="sketch"
              editable={false}
              onCommit={NOTHING}
            />
            <Sketch
              region={region}
              fixtures={fixtures}
              drawn={drawn}
              drag={drag}
              products={products}
              figure={collectionOf(project).figure}
              selection={selection}
              held={held}
              aim={aimOf(fixtures, selection, held)}
              refusal={refusal}
              locked={arranging || draft !== null}
              over={over}
              reached={reached}
              onOver={onOver}
              onHold={onHold}
              onSelect={onSelect}
              onPlace={onPlace}
              onMoveGarment={onMoveGarment}
              onClear={onClear}
              onQuantity={onQuantity}
            />
            <SignLayer
              project={project}
              region={region}
              photoAspect={photoAspect}
              disabled={arranging || draft !== null}
              passive={carrying(held)}
              onSign={onSign}
              onSelect={() => {
                onSelect(null);
              }}
            />
            {ghost === null ? null : (
              <DraftLayer
                region={region}
                ghost={ghost}
                taken={taken}
                onPointer={setPointer}
                onPlace={onPlaceDraft}
              />
            )}
            <div
              data-testid="tint-color"
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundColor: tint.color,
                opacity: tint.colorOpacity,
                mixBlendMode: "multiply",
              }}
            />
            <div
              data-testid="tint-shade"
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundColor: "rgb(0, 0, 0)",
                opacity: tint.shadeOpacity,
              }}
            />
          </div>
        </div>
        {arranging ? <ArrangeVeil onCancel={onCancelArrange} /> : null}
      </div>
    </div>
  );
}
