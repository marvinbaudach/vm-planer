import {
  MAX_ARRANGED_FIXTURES,
  type ArrangedFixture,
  type ArrangedPiece,
  type Arrangement,
  type Fixture,
  type Product,
} from "@vm-planner/wall";

/** A mannequin has one column and three rows: slot 0 is the top, slot 1 the bottom, slot 2 the head. */
const MANNEQUIN_POSITIONS = ["top", "bottom", "head"] as const;

function pieceAt(
  fixture: Fixture,
  index: number,
  products: readonly Product[],
): readonly ArrangedPiece[] {
  const slot = fixture.slots[index] ?? null;
  const product = products.find(
    (candidate) => candidate.id === slot?.productId,
  );
  if (slot === null || product === undefined) {
    return [];
  }
  const position =
    fixture.type === "mannequin" ? MANNEQUIN_POSITIONS[index] : undefined;
  return [
    {
      product: product.name,
      display: slot.display,
      quantity: slot.quantity,
      ...(position === undefined ? {} : { position }),
    },
  ];
}

/**
 * Every fixture of the region, left to right, as the words the render prompt needs: the occupied
 * slots with their product's name, products without a photo included; a fixture without a piece
 * has `pieces: []` and stays empty. A product the collection does not know is left out. A
 * fixture's finish goes with it. With more fixtures than the server takes, the fixtures with
 * pieces are kept first and the places left go to fixtures without, the leftmost of them; the
 * result is left to right either way.
 */
export function buildArrangement(
  fixtures: readonly Fixture[],
  products: readonly Product[],
): Arrangement {
  const entries = [...fixtures]
    .sort((a, b) => a.x - b.x)
    .map((fixture): ArrangedFixture => ({
      type: fixture.type,
      origin: fixture.origin,
      ...(fixture.finish === undefined ? {} : { finish: fixture.finish }),
      pieces: fixture.slots.flatMap((_, index) =>
        pieceAt(fixture, index, products),
      ),
    }));
  if (entries.length <= MAX_ARRANGED_FIXTURES) {
    return entries;
  }
  const stocked = entries.filter((entry) => entry.pieces.length > 0);
  const emptyRoom = Math.max(MAX_ARRANGED_FIXTURES - stocked.length, 0);
  let emptyKept = 0;
  const kept = entries.filter((entry) => {
    if (entry.pieces.length > 0) {
      return true;
    }
    emptyKept += 1;
    return emptyKept <= emptyRoom;
  });
  return kept.slice(0, MAX_ARRANGED_FIXTURES);
}
