import {
  ZONE_NAMES,
  type Band,
  type Fixture,
  type Reason,
  type Slot,
} from "@vm-planner/core";
import type { Selection } from "../state/app-state.ts";
import type { DerivedView, PlacedItem } from "../state/derive.ts";

/** One place an item is shown: its own slot, or the look it is part of. */
export type WhyEntry = {
  /** The slot id; unique per entry. */
  key: string;
  /** The fixture the slot belongs to, for "Look closer". */
  fixtureId: string;
  zone: string;
  fixtureType: string;
  band: string;
  /** "part of the look ‘City’ on the window mannequin", for entries via a look. */
  lookNote?: string;
  reasons: readonly Reason[];
};

/** View model of the "Why is this here?" panel. */
export type WhyView =
  | { kind: "empty"; hint: string }
  | { kind: "placed"; title: string; entries: readonly WhyEntry[] }
  | { kind: "unplaced"; title: string; message: string };

export const WHY_HINT = "Select a piece in the store to see why it is there.";

export const FIXTURE_TYPE_LABELS: Readonly<Record<Fixture["type"], string>> = {
  rail: "rail",
  wallShelf: "wall shelf",
  table: "table",
  mannequin: "mannequin",
};

const BAND_LABELS: Readonly<Record<Band, string>> = {
  high: "high",
  eye: "eye level",
  reach: "reach",
  low: "low",
};

function entryFor(
  view: DerivedView,
  item: PlacedItem,
  lookNote?: string,
): WhyEntry {
  const { slot, placement } = item;
  const fixture = view.format.fixtures.find((f) => f.id === slot.fixtureId);
  return {
    key: slot.id,
    fixtureId: slot.fixtureId,
    zone: ZONE_NAMES[slot.zone],
    fixtureType: fixture ? FIXTURE_TYPE_LABELS[fixture.type] : "fixture",
    band: BAND_LABELS[slot.band],
    ...(lookNote === undefined ? {} : { lookNote }),
    reasons: placement.reasons,
  };
}

const lookNoteFor = (name: string, slot: Slot): string =>
  `part of the look ‘${name}’ on the ${ZONE_NAMES[slot.zone]} mannequin`;

/** The solver's capacity message for an unplaced item, matched on its wording. */
function capacityMessage(
  view: DerivedView,
  prefix: string,
  name: string,
): string {
  const found = view.result.warnings.find(
    (warning) =>
      warning.kind === "capacity" && warning.message.startsWith(prefix),
  );
  return found?.message ?? `${name} is not shown in this store.`;
}

export function whyView(
  selection: Selection | null,
  view: DerivedView,
): WhyView {
  if (selection === null) return { kind: "empty", hint: WHY_HINT };

  if (selection.kind === "look") {
    const look = view.catalog.looks.find((l) => l.id === selection.lookId);
    if (!look) return { kind: "empty", hint: WHY_HINT };
    const item = view.byLook.get(look.id);
    if (!item) {
      return {
        kind: "unplaced",
        title: look.name,
        message: capacityMessage(
          view,
          `No free mannequin left for ${look.name};`,
          look.name,
        ),
      };
    }
    return {
      kind: "placed",
      title: look.name,
      entries: [entryFor(view, item)],
    };
  }

  const product = view.catalog.products.find(
    (p) => p.id === selection.productId,
  );
  if (!product) return { kind: "empty", hint: WHY_HINT };
  const own = view.byProduct.get(product.id);
  const viaLooks = view.catalog.looks
    .filter((look) => look.productIds.includes(product.id))
    .flatMap((look) => {
      const item = view.byLook.get(look.id);
      return item
        ? [entryFor(view, item, lookNoteFor(look.name, item.slot))]
        : [];
    });
  const entries = [...(own ? [entryFor(view, own)] : []), ...viaLooks];
  if (entries.length === 0) {
    return {
      kind: "unplaced",
      title: product.name,
      message: capacityMessage(
        view,
        `No free slot left for ${product.name};`,
        product.name,
      ),
    };
  }
  return { kind: "placed", title: product.name, entries };
}

/** Ids of the rules cited by any reason of the selection, via its own slot or via a look. */
export function citedRuleIds(why: WhyView): ReadonlySet<string> {
  if (why.kind !== "placed") return new Set();
  return new Set(
    why.entries.flatMap((entry) => entry.reasons.map((r) => r.ruleId)),
  );
}
