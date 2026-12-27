import { z } from "zod";
import { displaysFor } from "./accessories.ts";
import { quantityRange, raiseHangingQuantity } from "./fixture-kinds.ts";
import { productById } from "./collections/index.ts";
import type { SlotRef } from "./garment-move.ts";
import { hasSlot } from "./placements.ts";
import { slotTakes } from "./slot-rules.ts";
import type { Fixture, Placement, Project } from "./schemas.ts";
import { DisplaySchema } from "./vocab.ts";
import { withSlot } from "./with-slot.ts";

export const MAX_PROPOSED_PLACEMENTS = 60;
export const MAX_REASON_CHARS = 140;
export const MAX_NOTES = 6;
export const MAX_NOTE_CHARS = 240;

/** One placement of the AI's stocking, with the one sentence that says why. */
export const ProposedPlacementSchema = z
  .object({
    fixtureId: z.string().min(1),
    slotIndex: z.number().int().min(0),
    productId: z.string().min(1),
    display: DisplaySchema,
    quantity: z.number().int(),
    reason: z.string().min(1).max(MAX_REASON_CHARS),
  })
  // A stored proposal from before a rail section held several pieces says 1 for a hanging piece;
  // it reads as the slot it produced (`raiseHangingQuantity`), so `reasonFor` still answers.
  .transform((p) => ({
    ...p,
    quantity: raiseHangingQuantity(p.display, p.quantity),
  }));
export type ProposedPlacement = z.infer<typeof ProposedPlacementSchema>;

/** The answer of `POST /api/wall/arrange`: placements, and notes on what could not be met. */
export const ProposalSchema = z.object({
  placements: z
    .array(ProposedPlacementSchema)
    .min(1)
    .max(MAX_PROPOSED_PLACEMENTS),
  notes: z.array(z.string().min(1).max(MAX_NOTE_CHARS)).max(MAX_NOTES),
});
export type Proposal = z.infer<typeof ProposalSchema>;

const slotKey = (fixtureId: string, slotIndex: number): string =>
  `${fixtureId}\u0000${String(slotIndex)}`;

// This file must not import `schemas.ts` at runtime: `ProjectSchema` there uses `ProposalSchema`.

/** The placement the proposal asks for here, or `null` when this fixture cannot hold it (also: a piece its slot does not take). */
function placementFor(
  fixture: Fixture | undefined,
  proposed: ProposedPlacement,
): Placement | null {
  const product = productById(proposed.productId);
  if (
    fixture === undefined ||
    product === undefined ||
    !hasSlot(fixture, proposed.slotIndex) ||
    !displaysFor(fixture.type, product.category).includes(proposed.display) ||
    !slotTakes(fixture.type, proposed.slotIndex, proposed.productId)
  ) {
    return null;
  }
  const { productId, display, quantity } = proposed;
  const { min, max } = quantityRange(display);
  return quantity >= min && quantity <= max
    ? { productId, display, quantity }
    : null;
}

/**
 * The project with the whole stocking replaced: every slot is emptied, then each proposed
 * placement that fits its fixture is set (the first wins on a doubled slot). The result carries
 * the proposal, so `reasonFor` can answer. The input is left alone.
 */
export function applyProposal(project: Project, proposal: Proposal): Project {
  const taken = new Set<string>();
  const emptied = project.fixtures.map((fixture): Fixture => ({
    ...fixture,
    slots: fixture.slots.map(() => null),
  }));
  const fixtures = proposal.placements.reduce((current, proposed) => {
    const key = slotKey(proposed.fixtureId, proposed.slotIndex);
    const fixture = current.find(({ id }) => id === proposed.fixtureId);
    const placement = placementFor(fixture, proposed);
    if (fixture === undefined || placement === null || taken.has(key)) {
      return current;
    }
    taken.add(key);
    return current.map((candidate) =>
      candidate === fixture
        ? withSlot(candidate, proposed.slotIndex, placement)
        : candidate,
    );
  }, emptied);
  return { ...project, fixtures, proposal };
}

/**
 * The reason the AI gave for this slot, only while the slot still holds what was proposed for
 * it (product, display and quantity); a slot changed by hand has none.
 */
export function reasonFor(project: Project, slot: SlotRef): string | undefined {
  const held = project.fixtures.find(({ id }) => id === slot.fixtureId)?.slots[
    slot.slotIndex
  ];
  if (held === undefined || held === null) {
    return undefined;
  }
  return project.proposal?.placements.find(
    (proposed) =>
      proposed.fixtureId === slot.fixtureId &&
      proposed.slotIndex === slot.slotIndex &&
      proposed.productId === held.productId &&
      proposed.display === held.display &&
      proposed.quantity === held.quantity,
  )?.reason;
}
