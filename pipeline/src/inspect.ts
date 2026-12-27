import type { Document, Material } from "@gltf-transform/core";
import { KHRDracoMeshCompression } from "@gltf-transform/extensions";
import {
  defaultScene,
  primitiveTriangles,
  triangleBounds,
  trianglePrimitives,
  type Vec3Tuple,
} from "./geometry.ts";
import {
  GLB_META_KEY,
  GlbMetaSchema,
  type GlbMeta,
} from "./schemas/glb-meta.ts";
import { createIO } from "./glb-io.ts";

const CM_PER_M = 100;

export type GlbStats = {
  triangles: number;
  textures: { name: string; width: number; height: number; mimeType: string }[];
  bboxCm: {
    min: Vec3Tuple;
    max: Vec3Tuple;
    size: Vec3Tuple;
    center: Vec3Tuple;
  };
  /** Distinct materials used by the triangle primitives of the default scene. */
  materialCount: number;
  materialsWithSheen: number;
  /** Triangle primitives of the default scene that reference no material at all. */
  primitivesWithoutMaterial: number;
  meta: GlbMeta | null;
};

/** Triangles as rendered, in the default scene only: a mesh referenced by several nodes counts once per node. */
export function countTriangles(document: Document): number {
  return trianglePrimitives(defaultScene(document)).reduce(
    (total, { prim }) => total + primitiveTriangles(prim),
    0,
  );
}

export function readMeta(document: Document): GlbMeta | null {
  const raw = document.getRoot().getExtras()[GLB_META_KEY];
  const parsed = GlbMetaSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function readStats(document: Document): GlbStats {
  const scene = defaultScene(document);
  const { min, max } = triangleBounds(scene);
  const toCm = (v: Vec3Tuple): Vec3Tuple => [
    v[0] * CM_PER_M,
    v[1] * CM_PER_M,
    v[2] * CM_PER_M,
  ];
  const [minCm, maxCm] = [toCm(min), toCm(max)];
  const used = new Set<Material>();
  let primitivesWithoutMaterial = 0;
  for (const { prim } of trianglePrimitives(scene)) {
    const material = prim.getMaterial();
    if (material) used.add(material);
    else primitivesWithoutMaterial += 1;
  }
  return {
    triangles: countTriangles(document),
    textures: document
      .getRoot()
      .listTextures()
      .map((texture) => {
        // An unreadable size stays 0 x 0, which `check` reports as a violation.
        const [width, height] = texture.getSize() ?? [0, 0];
        return {
          name: texture.getName() || texture.getURI() || "texture",
          width,
          height,
          mimeType: texture.getMimeType(),
        };
      }),
    bboxCm: {
      min: minCm,
      max: maxCm,
      size: [maxCm[0] - minCm[0], maxCm[1] - minCm[1], maxCm[2] - minCm[2]],
      center: [
        (minCm[0] + maxCm[0]) / 2,
        (minCm[1] + maxCm[1]) / 2,
        (minCm[2] + maxCm[2]) / 2,
      ],
    },
    materialCount: used.size,
    materialsWithSheen: [...used].filter(
      (m) => m.getExtension("KHR_materials_sheen") !== null,
    ).length,
    primitivesWithoutMaterial,
    meta: readMeta(document),
  };
}

/**
 * Parses a GLB. Draco-compressed geometry is decoded, and the extension is dropped from the
 * document so that it is written uncompressed (the pipeline registers a decoder only).
 */
export async function readDocument(glb: Uint8Array): Promise<Document> {
  const document = await (await createIO()).readBinary(glb);
  for (const extension of document.getRoot().listExtensionsUsed()) {
    if (extension instanceof KHRDracoMeshCompression) extension.dispose();
  }
  return document;
}

export async function inspectGlb(glb: Uint8Array): Promise<GlbStats> {
  return readStats(await readDocument(glb));
}
