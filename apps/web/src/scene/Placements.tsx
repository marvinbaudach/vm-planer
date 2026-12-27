import type { Selection } from "../state/app-state.ts";
import type { DerivedView } from "../state/derive.ts";
import { Garment } from "./garments/Garment.tsx";
import { garmentSpecFor } from "./garments/garment-spec.ts";
import { LookOnMannequin } from "./LookOnMannequin.tsx";
import { fixtureOfSlot, placementTransform } from "./placement.ts";
import { Openable, Selectable } from "./Selectable.tsx";
import {
  isProductOutlined,
  lookSelectionFor,
  selectionFor,
  type Emphasis,
} from "./selection.ts";

type Props = {
  view: DerivedView;
  selection: Selection | null;
  /** The pieces of the hovered or pinned rule, outlined like the selection. */
  emphasis: Emphasis;
  onSelect: (selection: Selection) => void;
  /** Double-clicking a piece asks for the detail view of its fixture. */
  onOpenFixture: (fixtureId: string) => void;
};

/** Every placed product and look of the solved arrangement. */
export function Placements({
  view,
  selection,
  emphasis,
  onSelect,
  onOpenFixture,
}: Props) {
  const { catalog, format } = view;
  const productsById = new Map(catalog.products.map((p) => [p.id, p]));

  return (
    <>
      {[...view.byProduct.values()].map((item) => {
        const { placement, slot } = item;
        if (placement.kind !== "product" || slot.kind === "mannequin") {
          return null;
        }
        const product = productsById.get(placement.productId);
        const fixture = fixtureOfSlot(format, slot);
        if (!product || !fixture) return null;
        const { position, rotationY } = placementTransform(slot, fixture);
        return (
          <Openable
            key={`product:${placement.productId}`}
            onOpen={() => {
              onOpenFixture(slot.fixtureId);
            }}
          >
            <Selectable
              onSelect={() => {
                onSelect(selectionFor(placement));
              }}
            >
              <group position={[...position]} rotation={[0, rotationY, 0]}>
                <Garment
                  spec={garmentSpecFor(product, slot.kind)}
                  outlined={isProductOutlined(
                    selection,
                    emphasis,
                    placement.productId,
                  )}
                />
              </group>
            </Selectable>
          </Openable>
        );
      })}
      {[...view.byLook.values()].map(({ placement, slot }) => {
        if (placement.kind !== "look") return null;
        const look = catalog.looks.find((l) => l.id === placement.lookId);
        const fixture = fixtureOfSlot(format, slot);
        if (!look || !fixture) return null;
        const products = look.productIds.flatMap((id) => {
          const product = productsById.get(id);
          return product ? [product] : [];
        });
        return (
          <Openable
            key={`look:${look.id}`}
            onOpen={() => {
              onOpenFixture(slot.fixtureId);
            }}
          >
            <LookOnMannequin
              look={look}
              products={products}
              fixture={fixture}
              selection={lookSelectionFor(selection, emphasis, look.id)}
              onSelect={onSelect}
            />
          </Openable>
        );
      })}
    </>
  );
}
