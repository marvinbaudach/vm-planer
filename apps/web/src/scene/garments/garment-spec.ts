import type { Category, Product, SlotKind, TemplateId } from "@vm-planner/core";

/** What to draw for a product in a slot: a template, optionally preceded by a model attempt. */
export type GarmentSpec = {
  mode: "hanging" | "folded";
  /** The template, also the fallback when `modelUrl` fails to load. */
  templateId: TemplateId;
  modelUrl?: string;
  color: string;
};

const HANGING_BY_CATEGORY: Readonly<Record<Category, TemplateId>> = {
  outerwear: "hanging-jacket",
  knit: "hanging-top",
  top: "hanging-top",
  trousers: "hanging-trousers",
  dress: "hanging-dress",
};

export function defaultHangingTemplate(category: Category): TemplateId {
  return HANGING_BY_CATEGORY[category];
}

/** The garment for `product` in a slot of `kind`; mannequin slots dress looks, not products. */
export function garmentSpecFor(
  product: Product,
  kind: Exclude<SlotKind, "mannequin">,
): GarmentSpec {
  const color = product.color.hex;
  if (kind === "folded") {
    const templateId = product.assets.folded?.templateId ?? "folded-stack";
    return { mode: "folded", templateId, color };
  }
  const asset = product.assets.hanging;
  const fallback = defaultHangingTemplate(product.category);
  if (asset?.kind === "model") {
    return {
      mode: "hanging",
      templateId: asset.templateId ?? fallback,
      modelUrl: asset.url,
      color,
    };
  }
  return {
    mode: "hanging",
    templateId: asset?.templateId ?? fallback,
    color,
  };
}
