import type { Document, Material, Texture } from "@gltf-transform/core";
import { KHRMaterialsSheen } from "@gltf-transform/extensions";
import sharp from "sharp";
import {
  FABRIC_METALNESS,
  FABRIC_ROUGHNESS,
  SHEEN_COLOR_SCALE,
  SHEEN_ROUGHNESS,
} from "./budget.ts";
import { defaultScene, isTrianglePrimitive } from "./geometry.ts";

type Rgb = [number, number, number];

const SHEEN_EXTENSION = "KHR_materials_sheen";
const MAX_CHANNEL_VALUE = 255;

/** sRGB-encoded 0..1 to linear 0..1. */
function srgbToLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/**
 * Average colour of a base-colour texture, as linear RGB. sharp averages the stored (sRGB)
 * values; the mean is then converted to linear, which is what `sheenColorFactor` expects.
 * Returns null for an image sharp cannot decode (for example KTX2).
 */
async function averageTextureColor(texture: Texture): Promise<Rgb | null> {
  const image = texture.getImage();
  if (!image) return null;
  try {
    const { channels } = await sharp(image).stats();
    // 1 or 2 channels are grey (and alpha): replicate the first. 3 or 4 are RGB (and alpha).
    const grey = channels.length < 3;
    const r = channels[0];
    const g = grey ? r : channels[1];
    const b = grey ? r : channels[2];
    if (!r || !g || !b) return null;
    const linear = (channel: { mean: number }): number =>
      srgbToLinear(channel.mean / MAX_CHANNEL_VALUE);
    return [linear(r), linear(g), linear(b)];
  } catch {
    return null;
  }
}

/** Sheen colour: the base colour (texture average, if any, times the factor) scaled down. */
async function sheenColor(
  material: Material,
  averages: Map<Texture, Promise<Rgb | null>>,
): Promise<Rgb> {
  const texture = material.getBaseColorTexture();
  let average: Rgb | null = null;
  if (texture) {
    const pending = averages.get(texture) ?? averageTextureColor(texture);
    averages.set(texture, pending);
    average = await pending;
  }
  const [r, g, b] = material.getBaseColorFactor();
  const [ar, ag, ab] = average ?? [1, 1, 1];
  return [
    ar * r * SHEEN_COLOR_SCALE,
    ag * g * SHEEN_COLOR_SCALE,
    ab * b * SHEEN_COLOR_SCALE,
  ];
}

/** Gives every triangle primitive that has no material one shared fabric material. */
function assignMissingMaterials(document: Document): void {
  const scene = defaultScene(document);
  let fallback: Material | null = null;
  scene?.traverse((node) => {
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      if (!isTrianglePrimitive(prim) || prim.getMaterial()) continue;
      fallback ??= document.createMaterial("fabric");
      prim.setMaterial(fallback);
    }
  });
}

/**
 * Fabric look for every material: rough, non-metallic, opaque, no emissive, with a sheen derived
 * from the base colour. Every other material extension (transmission, clearcoat, specular,
 * volume, iridescence, ior, unlit, ...) is dropped, since the planner shows fabric only.
 */
export async function applyFabricMaterials(document: Document): Promise<void> {
  assignMissingMaterials(document);
  const root = document.getRoot();
  const sheenExtension =
    root
      .listExtensionsUsed()
      .find(
        (ext): ext is KHRMaterialsSheen => ext instanceof KHRMaterialsSheen,
      ) ?? document.createExtension(KHRMaterialsSheen);
  const averages = new Map<Texture, Promise<Rgb | null>>();
  const dropped = new Set<string>();
  for (const material of root.listMaterials()) {
    const color = await sheenColor(material, averages);
    for (const extension of material.listExtensions()) {
      material.setExtension(extension.extensionName, null);
      dropped.add(extension.extensionName);
    }
    material
      .setAlphaMode("OPAQUE")
      .setRoughnessFactor(FABRIC_ROUGHNESS)
      .setMetallicFactor(FABRIC_METALNESS)
      .setMetallicRoughnessTexture(null)
      .setOcclusionTexture(null)
      .setEmissiveTexture(null)
      .setEmissiveFactor([0, 0, 0])
      .setExtension(
        SHEEN_EXTENSION,
        sheenExtension
          .createSheen()
          .setSheenColorFactor(color)
          .setSheenRoughnessFactor(SHEEN_ROUGHNESS),
      );
  }
  // Without this the file would still announce the dropped extensions in `extensionsUsed`.
  dropped.delete(SHEEN_EXTENSION);
  for (const extension of root.listExtensionsUsed()) {
    if (dropped.has(extension.extensionName)) extension.dispose();
  }
}
