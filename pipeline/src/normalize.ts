import type { Document, Scene } from "@gltf-transform/core";
import {
  dedup,
  flatten,
  getBounds,
  prune,
  simplify,
  textureCompress,
  transformMesh,
  weld,
} from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { MAX_TEXTURE_PX, MAX_TRIANGLES, categoryHeightM } from "./budget.ts";
import { defaultScene, isTrianglePrimitive } from "./geometry.ts";
import { createIO } from "./glb-io.ts";
import {
  countTriangles,
  inspectGlb,
  readDocument,
  type GlbStats,
} from "./inspect.ts";
import {
  multiply,
  rotationXyzDeg,
  translation,
  uniformScale,
  type Mat4,
  type Vec3,
} from "./matrix.ts";
import { applyFabricMaterials } from "./materials.ts";
import { GLB_META_KEY, type GlbMeta } from "./schemas/glb-meta.ts";

export type NormalizeOptions = GlbMeta & {
  /** Per-asset rotation in degrees (X, then Y, then Z). The input is assumed Y-up. */
  rotateDeg?: Vec3;
};

export type NormalizeSummary = GlbMeta &
  Pick<GlbStats, "triangles" | "bboxCm" | "textures"> & { bytes: number };

export type NormalizeResult = { glb: Uint8Array; summary: NormalizeSummary };

/** Error limits tried in turn; the last one is unconstrained, so the triangle budget always wins. */
const SIMPLIFY_ERROR_LADDER = [0.001, 0.01, 0.1, 1] as const;
/** Aim a little under the budget, because the simplifier only approximates the requested ratio. */
const SIMPLIFY_TARGET_MARGIN = 0.95;

/**
 * The scene a viewer would show (the default one, else the first). Every other scene is removed,
 * so nothing outside it ends up in the output.
 */
function keepDefaultScene(document: Document): Scene {
  const scene = defaultScene(document);
  if (!scene) throw new Error("GLB has no scene");
  for (const other of document.getRoot().listScenes()) {
    if (other !== scene) other.dispose();
  }
  document.getRoot().setDefaultScene(scene);
  return scene;
}

/** Points and lines are not garment surface and would distort the bounds, so they are removed. */
function dropNonTrianglePrimitives(document: Document): void {
  for (const mesh of document.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (isTrianglePrimitive(prim)) continue;
      mesh.removePrimitive(prim);
      prim.dispose();
    }
    if (mesh.listPrimitives().length === 0) mesh.dispose();
  }
}

/** Nodes that carry a mesh; after `flatten` these are direct children of the scene. */
function meshNodes(scene: Scene) {
  const nodes: ReturnType<Scene["listChildren"]> = [];
  scene.traverse((node) => {
    if (node.getMesh()) nodes.push(node);
  });
  return nodes;
}

/**
 * Bakes each mesh node's transform, preceded by `matrix`, into its vertices and resets the node.
 * The mesh is cloned per node first, so meshes shared between nodes stay independent.
 */
function bakeMeshNodes(
  scene: Scene,
  matrix: Mat4 | ((nodeMatrix: Mat4) => Mat4),
): void {
  for (const node of meshNodes(scene)) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const nodeMatrix = node.getMatrix() as Mat4;
    const baked = mesh.clone();
    transformMesh(
      baked,
      typeof matrix === "function"
        ? matrix(nodeMatrix)
        : multiply(matrix, nodeMatrix),
    );
    node
      .setMesh(baked)
      .setTranslation([0, 0, 0])
      .setRotation([0, 0, 0, 1])
      .setScale([1, 1, 1]);
  }
}

/** Rotate, scale uniformly to the category length, centre in x/z and put the bbox top at y = 0. */
function placeAtHookPoint(scene: Scene, options: NormalizeOptions): void {
  const rotation = rotationXyzDeg(options.rotateDeg ?? [0, 0, 0]);
  bakeMeshNodes(scene, (nodeMatrix) => multiply(rotation, nodeMatrix));

  const { min, max } = getBounds(scene);
  const height = (max[1] ?? 0) - (min[1] ?? 0);
  if (!(height > 0))
    throw new Error("Model has no height after rotation, nothing to scale");
  const scale = categoryHeightM(options.category) / height;
  const centreX = (((min[0] ?? 0) + (max[0] ?? 0)) / 2) * scale;
  const centreZ = (((min[2] ?? 0) + (max[2] ?? 0)) / 2) * scale;
  const top = (max[1] ?? 0) * scale;
  const toHookPoint = multiply(
    translation([-centreX, -top, -centreZ]),
    uniformScale(scale),
  );
  bakeMeshNodes(scene, (nodeMatrix) => multiply(toHookPoint, nodeMatrix));
}

async function simplifyToBudget(document: Document): Promise<void> {
  await MeshoptSimplifier.ready;
  for (const error of SIMPLIFY_ERROR_LADDER) {
    const current = countTriangles(document);
    if (current <= MAX_TRIANGLES) return;
    const ratio = (MAX_TRIANGLES * SIMPLIFY_TARGET_MARGIN) / current;
    await document.transform(
      simplify({ simplifier: MeshoptSimplifier, ratio, error }),
    );
  }
  const reached = countTriangles(document);
  if (reached > MAX_TRIANGLES) {
    throw new Error(
      `Could not simplify below ${MAX_TRIANGLES} triangles, stuck at ${reached}`,
    );
  }
}

/**
 * Normalises a GLB for the planner: category length, hook point at the origin, at most
 * 30,000 triangles, textures at most 2048 px as WebP, fabric material with sheen.
 * Takes and returns bytes; the input is never touched.
 */
export async function normalizeGlb(
  input: Uint8Array,
  options: NormalizeOptions,
): Promise<NormalizeResult> {
  const document = await readDocument(input);
  const scene = keepDefaultScene(document);
  if (document.getRoot().listSkins().length > 0)
    throw new Error("Skinned models are not supported");
  for (const animation of document.getRoot().listAnimations())
    animation.dispose();
  dropNonTrianglePrimitives(document);
  if (countTriangles(document) === 0)
    throw new Error("Model has no triangle geometry, nothing to normalise");

  await document.transform(flatten());
  placeAtHookPoint(scene, options);
  await document.transform(weld());
  await simplifyToBudget(document);
  await document.transform(prune(), dedup());

  await applyFabricMaterials(document);
  // Dropped texture slots and extensions are only unused now, so prune again before encoding.
  await document.transform(prune());
  await document.transform(
    textureCompress({
      encoder: sharp,
      targetFormat: "webp",
      resize: [MAX_TEXTURE_PX, MAX_TEXTURE_PX],
    }),
  );

  const root = document.getRoot();
  root.setExtras({
    ...root.getExtras(),
    [GLB_META_KEY]: { id: options.id, category: options.category },
  });

  const glb = await (await createIO()).writeBinary(document);
  const { triangles, bboxCm, textures } = await inspectGlb(glb);
  return {
    glb,
    summary: {
      id: options.id,
      category: options.category,
      triangles,
      bboxCm,
      textures,
      bytes: glb.byteLength,
    },
  };
}
