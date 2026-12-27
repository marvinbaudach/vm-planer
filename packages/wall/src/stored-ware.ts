import { productById } from "./collections/index.ts";
import type { Proposal } from "./proposal.ts";
import type { Fixture } from "./schemas.ts";

// This file must not import `schemas.ts` at runtime: `ProjectSchema` there reads a project through it.

const knows = (productId: string): boolean =>
  productById(productId) !== undefined;

/** The fixture with every slot whose product is in no collection emptied; the same object when none is. */
function withoutUnknown(fixture: Fixture): Fixture {
  const known = fixture.slots.every(
    (slot) => slot === null || knows(slot.productId),
  );
  return known
    ? fixture
    : {
        ...fixture,
        slots: fixture.slots.map((slot) =>
          slot !== null && !knows(slot.productId) ? null : slot,
        ),
      };
}

/** The proposal without the placements of unknown products; `undefined` when none is left. */
function proposalWithout(proposal: Proposal): Proposal | undefined {
  const placements = proposal.placements.filter(({ productId }) =>
    knows(productId),
  );
  if (placements.length === proposal.placements.length) {
    return proposal;
  }
  return placements.length === 0 ? undefined : { ...proposal, placements };
}

/**
 * A project read from storage after a brand has left the catalogue: a slot whose `productId` is in
 * no collection is emptied, in the fixtures and in the fixtures a sample added; the AI's stocking
 * loses the placements of such products (all gone: no stocking). A version's snapshot is history
 * and stays as it was (the page leaves out a product it does not know). The input is left alone.
 */
export function withoutUnknownWare<
  T extends {
    readonly fixtures: readonly Fixture[];
    readonly sampleAdded?: readonly Fixture[] | undefined;
    readonly proposal?: Proposal | undefined;
  },
>(project: T): T {
  return {
    ...project,
    fixtures: project.fixtures.map(withoutUnknown),
    ...(project.sampleAdded === undefined
      ? {}
      : { sampleAdded: project.sampleAdded.map(withoutUnknown) }),
    ...(project.proposal === undefined
      ? {}
      : { proposal: proposalWithout(project.proposal) }),
  };
}
