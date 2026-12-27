import type { Box } from "../step2/geometry.ts";
import { placementMarks } from "../step2/geometry.ts";
import { hangGroup, type HangPiece } from "../step2/hang-group.ts";
import {
  ACCESSORY_SLOT_CM,
  HEAD_FIT,
  WARE_FIT,
  type WareFit,
} from "../step2/ware-fit.ts";
import {
  ACCESSORY_BOX,
  MANNEQUIN_HEAD_SLOT,
  foldsTrousers,
  isAccessory,
  type AccessoryCategory,
  type Fixture,
  type Product,
} from "@vm-planner/wall";
import {
  METAL,
  at,
  plain,
  type DrawOp,
  type ImageFit,
  type Ink,
  type Rect,
} from "./sketch-ops.ts";

/**
 * A hanging garment is as high as this fraction of the slot, from the hook down. Its width and
 * place across the slot are `hangGroup`'s.
 */
export const HANGING_FILL = 0.9;
/** The hook, as a fraction of the slot's height: a hanging garment starts one hook below the slot's top. */
export const HOOK_LENGTH = 0.08;
/**
 * Where along the photo a garment seen from the side is cut (0 left, 1 right): the middle, but a
 * pair of trousers from one leg, for the gap between the legs is not fabric.
 */
const SIDE_CUT = 0.5;
const SIDE_CUT_TROUSERS = 0.3;
/** A hook is at most this fraction of the room between two hooks wide, so close hooks stay apart. */
const HOOK_ROOM = 0.7;
/**
 * The photo's middle that fills a parcel, as fractions of the cut-out: wide and high enough to
 * hold a pattern's repeat (a striped knit shows several stripes), squeezed into the flat parcel.
 */
export const PARCEL_CROP: Box = {
  left: 0.225,
  top: 0.35,
  width: 0.55,
  height: 0.3,
};
/**
 * The photo's middle that a hat is cut from, as fractions of the cut-out: the trimmed bounds of
 * the three hat photos together span 0.048 to 0.948 across and 0.191 to 0.767 down.
 */
export const HAT_CROP: Box = {
  left: 0.03,
  top: 0.17,
  width: 0.94,
  height: 0.62,
};
/**
 * Trousers a brand folds over the bar hang at half the length of a jacket: the upper half of their
 * cut-out, drawn half as high as a jacket in the same frame, so the collage does not show them at
 * full length against the brand's standard.
 */
export const FOLDED_TROUSERS_HEIGHT = 0.5;
const FOLDED_TROUSERS_CROP: Box = { left: 0, top: 0, width: 1, height: 0.5 };
/**
 * How high a hanging jacket's cut-out is against its width (the brands' photos run 1.32 to 1.38).
 * A photo is fitted to its frame by the smaller of the two ratios, so in a narrow frame a jacket is
 * as high as the frame is wide times this, far below the frame's own height; half the frame's
 * height would then not make trousers any shorter than the jacket.
 */
export const GARMENT_ASPECT = 1.35;
/** How high the upper-half crop of the trousers' cut-outs is against its width (1672 / 2 over 624 and alike). */
const FOLDED_CROP_ASPECT = 1.34;
/** The bar a folded piece hangs over, as a fraction of the slot's height. */
const FOLD_BAR = 0.012;
/** A parcel's corner radius as a fraction of its height. */
export const PARCEL_RADIUS = 0.3;
/** The darker line along a parcel's bottom, as a fraction of its height. */
export const PARCEL_LINE = 0.12;
const PARCEL_SHADE = "rgba(20, 19, 18, 0.35)";
/** The hook as a path in a 10 by 20 view box: a shaft with a curl at the top. */
export const HOOK_VIEW = { width: 10, height: 20 } as const;
export const HOOK_PATH =
  "M4 20V7C4 3 6 1 8 1C9.5 1 10 2 10 3H8.6C8.3 2.8 8.2 2.6 8 2.6C6.6 2.6 5.4 4 5.4 7V20Z";

/** The crop is squeezed into the parcel whole: a flat parcel is far wider than any crop of a garment. */
const PARCEL_FIT: ImageFit = { fit: "stretch" };
const WORN_FIT: WareFit = { fit: "contain", x: 0.5, y: 0.5 };
const HANGING_FIT: WareFit = { fit: "contain", x: 0.5, y: 0 };
const MIN_PART = 1;

/**
 * The box of an accessory that stands in its slot: its real size (`ACCESSORY_BOX`) at the scale
 * of `ACCESSORY_SLOT_CM` across the slot, taken down to the slot's height where it would be taller,
 * centred, its bottom edge on the slot's floor line.
 */
export function standingRect(slot: Rect, category: AccessoryCategory): Rect {
  const { width, height } = ACCESSORY_BOX[category];
  const scale = Math.min(slot.width / ACCESSORY_SLOT_CM, slot.height / height);
  return {
    x: slot.x + (slot.width - width * scale) / 2,
    y: slot.y + slot.height - height * scale,
    width: width * scale,
    height: height * scale,
  };
}

/** The hook of one hanging garment, from the slot's top down to its cut-out, on the line `centre`. */
function hook(slot: Rect, centre: number, width: number): DrawOp {
  const height = slot.height * HOOK_LENGTH;
  return {
    kind: "path",
    rect: {
      x: centre - width / 2,
      y: slot.y,
      width,
      height,
    },
    view: HOOK_VIEW,
    d: HOOK_PATH,
    fill: METAL,
  };
}

/**
 * The pieces of a hanging section, `quantity` of them, back to front (`hangGroup`): side pieces
 * from the right, the frontal piece, if any, last, so it lies over its neighbour. Each has its own
 * hook and cut-out. The frontal piece is its cut-out `contain`ed in the frame below the hook; a
 * piece seen from the side is a strip from the middle of the same cut-out at the same scale, so it
 * hangs from the same line and is as long (`strip`). The group stays inside the slot.
 */
function hangingOps(
  slot: Rect,
  product: Product,
  quantity: number,
  display: "hanging_front" | "hanging_side",
): DrawOp[] {
  const group = hangGroup(display, quantity);
  const folded = foldedOnRail(product);
  const top = slot.y + slot.height * HOOK_LENGTH;
  const garment = slot.height * HANGING_FILL - slot.height * HOOK_LENGTH;
  const width = group.frame.width * slot.width;
  const frame: Rect = {
    x: slot.x + group.frame.left * slot.width,
    y: top,
    width,
    // Half of what a jacket takes in this frame, not half of the frame (`GARMENT_ASPECT`).
    height: folded
      ? Math.min(garment, width * GARMENT_ASPECT) * FOLDED_TROUSERS_HEIGHT
      : garment,
  };
  const barHeight = Math.max(slot.height * FOLD_BAR, MIN_PART);
  const cut = product.category === "trousers" ? SIDE_CUT_TROUSERS : SIDE_CUT;
  const centres = group.pieces.map(
    ({ left, width }) => slot.x + (left + width / 2) * slot.width,
  );
  const room = Math.min(
    ...centres.flatMap((centre, index) =>
      index === 0 ? [] : [Math.abs(centre - (centres[index - 1] ?? centre))],
    ),
    Infinity,
  );
  const hookWidth = Math.max(
    Math.min((slot.height * HOOK_LENGTH) / 2, room * HOOK_ROOM),
    MIN_PART,
  );
  return group.pieces.flatMap((piece: HangPiece, index) => {
    const centre = centres[index] ?? frame.x;
    const front = piece.facing === "front";
    const rect: Rect = {
      x: slot.x + piece.left * slot.width,
      y: frame.y,
      width: piece.width * slot.width,
      height: frame.height,
    };
    return [
      hook(slot, centre, hookWidth),
      {
        kind: "image",
        rect,
        url: product.imageUrl,
        fit: front ? HANGING_FIT : { fit: "strip", frame, x: cut },
        crop: folded ? FOLDED_TROUSERS_CROP : null,
        radius: 0,
        cutout: true,
        opaque: false,
      },
      // The hanger's bar the trousers go over, on the line they hang from; a frontal piece is
      // height-bound and centred, so its bar is only as wide as its cloth.
      ...(folded
        ? [plain(barRect(rect, barHeight, front, frame.height), METAL)]
        : []),
    ];
  });
}

/** The fold bar on top of a folded piece: the piece's width, a frontal piece's as wide as its cloth only (`FOLDED_CROP_ASPECT`). */
function barRect(
  rect: Rect,
  height: number,
  front: boolean,
  frameHeight: number,
): Rect {
  const width = front
    ? Math.min(rect.width, frameHeight / FOLDED_CROP_ASPECT)
    : rect.width;
  return { x: rect.x + (rect.width - width) / 2, y: rect.y, width, height };
}

/** Whether the brand of this product folds its trousers over the bar. */
const foldedOnRail = (product: Product): boolean =>
  product.category === "trousers" && foldsTrousers(product.id);

/** A parcel of folded fabric: a rounded box in the product's swatch, its middle's fabric, a darker bottom line. */
function parcelOps(rect: Rect, product: Product): DrawOp[] {
  const radius = rect.height * PARCEL_RADIUS;
  const line = Math.max(rect.height * PARCEL_LINE, MIN_PART);
  return [
    plain(rect, product.swatch, radius),
    {
      kind: "image",
      rect,
      url: product.imageUrl,
      fit: PARCEL_FIT,
      crop: PARCEL_CROP,
      radius,
      cutout: true,
      // The swatch lies under it: a cleared ecru stripe would show the swatch instead.
      opaque: true,
    },
    plain(
      {
        x: rect.x + radius / 2,
        y: rect.y + rect.height - line,
        width: rect.width - radius,
        height: line,
      },
      PARCEL_SHADE,
    ),
  ];
}

/**
 * What a slot's placement is drawn as. A hanging piece is its cut-out hung one hook below the
 * slot's top, with a thin hook up to it; a quantity above 1 draws that many pieces, the first facing
 * front and the others side-on as narrow strips of the cut-out (`hangingOps`); trousers a brand
 * folds over the bar get a thin metal fold bar on each piece's top edge. A folded or flat piece is a parcel per mark of `placementMarks`: a rounded box in the
 * product's swatch filled with fabric from the middle of the cut-out. A worn piece is its cut-out
 * over the figure, no box; on a mannequin's head it is the hat's crop standing on the head box's
 * lower edge. A standing accessory is its cut-out alone, no swatch box and no hook, in the box of
 * `standingRect`. A placement without a product in the collection draws nothing, and a
 * photo that does not load leaves a parcel as its swatch and a hanging, worn or standing piece out.
 */
export function wareOps(
  fixture: Fixture,
  slot: Rect,
  slotIndex: number,
  ink: Ink,
): DrawOp[] {
  const placement = fixture.slots[slotIndex] ?? null;
  const product =
    placement === null ? undefined : ink.products.get(placement.productId);
  if (placement === null || product === undefined) {
    return [];
  }
  switch (placement.display) {
    case "hanging_front":
    case "hanging_side":
      return hangingOps(slot, product, placement.quantity, placement.display);
    case "worn": {
      const hat =
        fixture.type === "mannequin" && slotIndex === MANNEQUIN_HEAD_SLOT;
      return [
        {
          kind: "image",
          rect: slot,
          url: product.imageUrl,
          fit: hat ? HEAD_FIT : WORN_FIT,
          crop: hat ? HAT_CROP : null,
          radius: 0,
          cutout: true,
          opaque: false,
        },
      ];
    }
    case "standing":
      return isAccessory(product.category)
        ? [
            {
              kind: "image",
              rect: standingRect(slot, product.category),
              url: product.imageUrl,
              fit: WARE_FIT.standing,
              crop: null,
              radius: 0,
              cutout: true,
              opaque: false,
            },
          ]
        : [];
    case "folded_single":
    case "folded_stack":
    case "flat":
      return placementMarks(placement).flatMap((mark) =>
        parcelOps(at(slot, mark), product),
      );
  }
}
