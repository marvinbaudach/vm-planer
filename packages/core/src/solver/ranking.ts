import type { Product } from "../schemas/catalog.ts";
import type { Slot } from "../schemas/format.ts";
import { compareCodeUnits } from "../compare.ts";
import { FILL_ZONE_ORDER } from "../zones.ts";
import type { Band, Zone } from "../vocab.ts";
import { isFree } from "./board.ts";
import type { Ctx } from "./context.ts";

const BAND_PREFERENCE: readonly Band[] = ["eye", "reach", "high", "low"];

export type SlotQuery = {
  /** Restrict to one zone; the zone is then fixed and not balanced. */
  zone?: Zone;
  band?: Band;
};

type Key = readonly [
  zoneLoad: number,
  zoneOrder: number,
  presentation: number,
  band: number,
  fixtureLoad: number,
  fixtureId: string,
  row: string,
  order: number,
];

/** Numbers compare numerically, strings by UTF-16 code unit; lower wins. */
function compareKeys(a: Key, b: Key): number {
  return (
    a[0] - b[0] ||
    a[1] - b[1] ||
    a[2] - b[2] ||
    a[3] - b[3] ||
    a[4] - b[4] ||
    compareCodeUnits(a[5], b[5]) ||
    compareCodeUnits(a[6], b[6]) ||
    a[7] - b[7]
  );
}

function rankKey(
  ctx: Ctx,
  product: Product,
  slot: Slot,
  zoneFixed: boolean,
): Key {
  const { board } = ctx;
  return [
    zoneFixed ? 0 : (board.zoneCounts.get(slot.zone) ?? 0),
    FILL_ZONE_ORDER.indexOf(slot.zone),
    product.presentations.findIndex((p) => p === slot.kind),
    BAND_PREFERENCE.indexOf(slot.band),
    board.fixtureCounts.get(slot.fixtureId) ?? 0,
    slot.fixtureId,
    slot.row,
    slot.order,
  ];
}

function underCap(ctx: Ctx, slot: Slot): boolean {
  const cap = ctx.caps.get(slot.zone);
  if (!cap) return true;
  return (ctx.board.fixtureCounts.get(slot.fixtureId) ?? 0) < cap.max;
}

/**
 * Best free slot for a product: free, of a kind the product
 * can be presented in, on a fixture under its cap, minimal by the rank key.
 */
export function bestSlot(
  ctx: Ctx,
  product: Product,
  query: SlotQuery = {},
): Slot | undefined {
  const pool = query.zone ? (ctx.slotsByZone.get(query.zone) ?? []) : ctx.slots;
  const zoneFixed = query.zone !== undefined;
  let best: { slot: Slot; key: Key } | undefined;
  for (const slot of pool) {
    if (!isFree(ctx.board, slot)) continue;
    if (query.band && slot.band !== query.band) continue;
    if (!product.presentations.some((p) => p === slot.kind)) continue;
    if (!underCap(ctx, slot)) continue;
    const key = rankKey(ctx, product, slot, zoneFixed);
    if (!best || compareKeys(key, best.key) < 0) best = { slot, key };
  }
  return best?.slot;
}
