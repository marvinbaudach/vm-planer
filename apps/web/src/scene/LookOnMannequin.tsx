import type { Fixture, Look, Product } from "@vm-planner/core";
import { Suspense } from "react";
import type { Selection } from "../state/app-state.ts";
import { FixtureView } from "./fixtures/FixtureView.tsx";
import { AssetBoundary } from "./garments/AssetBoundary.tsx";
import { dressingFor, layerIndex } from "./garments/dressing.ts";
import { TemplateGarment } from "./garments/TemplateGarment.tsx";
import { lookModelUrl } from "./assets.ts";
import { LookModel } from "./LookModel.tsx";
import { Selectable } from "./Selectable.tsx";
import { defaultHangingTemplate } from "./garments/garment-spec.ts";
import { isLookSelected, isProductSelected } from "./selection.ts";

type DressedProps = {
  fixture: Fixture;
  products: readonly Product[];
  outlined: boolean;
  selection: Selection | null;
};

/** The procedural mannequin wearing the look's products as template garments. */
function DressedMannequin({
  fixture,
  products,
  outlined,
  selection,
}: DressedProps) {
  const layered = [...products].sort(
    (a, b) => layerIndex(a.category) - layerIndex(b.category),
  );
  // The look's Selectable above takes the pointer events; the parts must not stop them.
  return (
    <FixtureView fixture={fixture} outlined={outlined} blocking={false}>
      {layered.map((product) => {
        const { position, scale } = dressingFor(product.category);
        const templateId =
          product.assets.hanging?.templateId ??
          defaultHangingTemplate(product.category);
        return (
          <group key={product.id} position={[...position]} scale={[...scale]}>
            <TemplateGarment
              templateId={templateId}
              color={product.color.hex}
              hanger={false}
              outlined={outlined || isProductSelected(selection, product.id)}
            />
          </group>
        );
      })}
    </FixtureView>
  );
}

type Props = {
  look: Look;
  /** The look's products, in the catalog's order. */
  products: readonly Product[];
  /** The mannequin fixture the look occupies. */
  fixture: Fixture;
  selection: Selection | null;
  /** Clicking anywhere on the mannequin selects the look. */
  onSelect: (selection: Selection) => void;
};

/**
 * A look on its mannequin. The look's GLB is always tried first (`assets.ts`);
 * until it loads, and when it is missing or fails, the procedural mannequin is
 * dressed in the products' templates.
 * The fixture layer skips this mannequin (see `Fixtures`), so it is drawn once.
 */
export function LookOnMannequin({
  look,
  products,
  fixture,
  selection,
  onSelect,
}: Props) {
  const fallback = (
    <DressedMannequin
      fixture={fixture}
      products={products}
      outlined={isLookSelected(selection, look.id)}
      selection={selection}
    />
  );
  const modelUrl = lookModelUrl(look);
  return (
    <Selectable
      onSelect={() => {
        onSelect({ kind: "look", lookId: look.id });
      }}
    >
      <AssetBoundary key={modelUrl} url={modelUrl} fallback={fallback}>
        <Suspense fallback={fallback}>
          <LookModel
            url={modelUrl}
            fixture={fixture}
            fallback={fallback}
            outlined={isLookSelected(selection, look.id)}
          />
        </Suspense>
      </AssetBoundary>
    </Selectable>
  );
}
