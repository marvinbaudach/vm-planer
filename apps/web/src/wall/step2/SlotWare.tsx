import { ACCESSORY_BOX, isAccessory } from "@vm-planner/wall";
import type { Placement, Product } from "@vm-planner/wall";
import { useState, type ReactElement } from "react";
import { percent } from "./css.ts";
import { markIn, placementMarks, type Box } from "./geometry.ts";
import { hangGroup } from "./hang-group.ts";
import {
  ACCESSORY_SLOT_CM,
  HEAD_FIT,
  PHOTO_GROUND,
  WARE_FIT,
} from "./ware-fit.ts";

type Props = {
  readonly placement: Placement;
  /** `undefined` for a product the collection does not know. */
  readonly product: Product | undefined;
  /** `ghost`: where the product would land, not what lies there; `lifted`: being carried away. */
  readonly tone: "lifted" | "ghost";
  /** The slot is a mannequin's head: the piece stands in it as a hat, not as a worn garment. */
  readonly head?: boolean;
  /** The pointer's cell and the slot used by the placement marks. */
  readonly place?: Box;
  readonly slot?: Box;
};

const MARK_BORDER = "max(1px, 0.1em)";
const TONE_CLASS = {
  lifted: "opacity-40",
  ghost: "opacity-70",
} as const;

/**
 * The product in its slot, while it is carried away or as the ghost of where it would land (a
 * placed piece is drawn by the picture under the sketch): the photo in each bar of the placement, or, for a garment worn by a
 * mannequin, over the whole slot (which has the swatch behind it). Without a photo, or when it
 * does not load, the bars are the product's swatch. A standing accessory is its photo alone, in
 * a box of its real proportions on the slot's floor, without a bar or a swatch. It takes no pointer events. The caller keys
 * it by product, so a photo that failed is tried again for another.
 */
export function SlotWare({
  placement,
  product,
  tone,
  head = false,
  place = { left: 0, top: 0, width: 1, height: 1 },
  slot = { left: 0, top: 0, width: 1, height: 1 },
}: Props): ReactElement {
  const [failed, setFailed] = useState(false);
  const photo = product === undefined || failed ? null : product.imageUrl;
  const { fit, x, y } = head ? HEAD_FIT : WARE_FIT[placement.display];
  const image = (side = false): ReactElement | null =>
    photo === null ? null : (
      <img
        src={photo}
        alt=""
        draggable={false}
        className={`size-full ${fit === "contain" && !side ? "object-contain" : "object-cover"}`}
        style={{
          objectPosition: side ? "50% 0%" : `${percent(x)} ${percent(y)}`,
        }}
        onError={() => {
          setFailed(true);
        }}
      />
    );
  const marks = placementMarks(placement);
  // A piece of a hanging group seen from the side shows a strip of the photo, as the sketch draws it.
  const sides =
    placement.display === "hanging_front" ||
    placement.display === "hanging_side"
      ? hangGroup(placement.display, placement.quantity).pieces.map(
          ({ facing }) => facing === "side",
        )
      : [];
  if (placement.display === "standing") {
    const category = product?.category;
    const { width, height } = isAccessory(category)
      ? ACCESSORY_BOX[category]
      : { width: 0, height: 0 };
    const wide = (width / ACCESSORY_SLOT_CM) * (slot.width / place.width);
    return (
      <span
        data-ware={tone}
        className={`pointer-events-none absolute inset-0 block ${TONE_CLASS[tone]}`}
      >
        {width === 0 ? null : (
          <span
            data-standing=""
            className="absolute block"
            style={{
              left: percent((1 - wide) / 2),
              bottom: 0,
              width: percent(wide),
              aspectRatio: `${String(width)} / ${String(height)}`,
              maxHeight: percent(slot.height / place.height),
            }}
          >
            {image()}
          </span>
        )}
      </span>
    );
  }
  return (
    <span
      data-ware={tone}
      className={`pointer-events-none absolute inset-0 block ${TONE_CLASS[tone]}`}
      style={{ borderRadius: "inherit" }}
    >
      {marks.length === 0 ? (
        <span
          className="absolute inset-0 block overflow-hidden"
          style={{ borderRadius: "inherit" }}
        >
          {image()}
        </span>
      ) : (
        marks.map((mark, index) => {
          const placed = markIn(place, slot, mark);
          return (
            <span
              // The bars of one placement never reorder.
              key={index}
              className="absolute block overflow-hidden border-solid border-sketch"
              style={{
                left: percent(placed.left),
                top: percent(placed.top),
                width: percent(placed.width),
                height: percent(placed.height),
                borderWidth: MARK_BORDER,
                backgroundColor:
                  photo !== null && fit === "contain" && sides[index] !== true
                    ? PHOTO_GROUND
                    : product?.swatch,
              }}
            >
              {image(sides[index] === true)}
            </span>
          );
        })
      )}
    </span>
  );
}
