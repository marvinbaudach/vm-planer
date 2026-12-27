import { MANNEQUIN_ZONE_ORDER } from "../zones.ts";
import {
  addReason,
  isFree,
  lookKey,
  placeLook,
  placeProduct,
  productKey,
} from "./board.ts";
import { warn, type Ctx } from "./context.ts";
import { bestSlot } from "./ranking.ts";
import { defaultLookReason, defaultProductReason } from "./reasons.ts";
import { mannequinSlots } from "./step-looks.ts";

const DEFAULT_FILL = "default-fill";

/** Step 4: unplaced products, then unplaced looks, fill what is left. */
export function defaultFill(ctx: Ctx): void {
  const { board } = ctx;
  for (const product of ctx.products) {
    if (board.productSlot.has(product.id)) continue;
    const slot = bestSlot(ctx, product);
    if (!slot) {
      warn(ctx, {
        kind: "capacity",
        message: `No free slot left for ${product.name}; it is not shown.`,
      });
      continue;
    }
    placeProduct(board, product.id, slot);
    addReason(board, productKey(product.id), {
      ruleId: DEFAULT_FILL,
      text: defaultProductReason(slot.zone),
    });
  }
  for (const look of ctx.looks) {
    if (board.lookSlot.has(look.id)) continue;
    const slot = MANNEQUIN_ZONE_ORDER.flatMap((zone) =>
      mannequinSlots(ctx, zone),
    ).find((s) => isFree(board, s));
    if (!slot) {
      warn(ctx, {
        kind: "capacity",
        message: `No free mannequin left for ${look.name}; it is not shown.`,
      });
      continue;
    }
    placeLook(board, look.id, slot);
    addReason(board, lookKey(look.id), {
      ruleId: DEFAULT_FILL,
      text: defaultLookReason(slot.zone),
    });
  }
}
