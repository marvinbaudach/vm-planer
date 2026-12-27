import { Suspense } from "react";
import { AssetBoundary } from "./AssetBoundary.tsx";
import { FoldedStack } from "./FoldedStack.tsx";
import type { GarmentSpec } from "./garment-spec.ts";
import { ModelGarment } from "./ModelGarment.tsx";
import { TemplateGarment } from "./TemplateGarment.tsx";

type Props = {
  spec: GarmentSpec;
  outlined?: boolean;
};

function Template({ spec, outlined }: Props) {
  return spec.mode === "folded" ? (
    <FoldedStack color={spec.color} outlined={outlined} />
  ) : (
    <TemplateGarment
      templateId={spec.templateId}
      color={spec.color}
      outlined={outlined}
    />
  );
}

/**
 * The model when the product has one, with the template while it loads and
 * when it fails; otherwise just the template.
 */
export function Garment({ spec, outlined }: Props) {
  if (!spec.modelUrl) return <Template spec={spec} outlined={outlined} />;
  const fallback = <Template spec={spec} outlined={outlined} />;
  return (
    <AssetBoundary key={spec.modelUrl} url={spec.modelUrl} fallback={fallback}>
      <Suspense fallback={fallback}>
        <ModelGarment
          url={spec.modelUrl}
          fallback={fallback}
          outlined={outlined}
        />
      </Suspense>
    </AssetBoundary>
  );
}
