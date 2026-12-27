import { Document, type Material, type Primitive } from "@gltf-transform/core";
import { createIO } from "./glb-io.ts";

/** Tiny glTF documents for tests, built in memory. */

export type Corner = readonly [number, number, number];

/** A mesh primitive with the given corners; two triangles for a quad, or `mode` for lines. */
export function addPrimitive(
  document: Document,
  corners: readonly Corner[],
  options: {
    material?: Material | null;
    mode?: Parameters<Primitive["setMode"]>[0];
  } = {},
): Primitive {
  const buffer = document.getRoot().listBuffers()[0] ?? document.createBuffer();
  const positions = new Float32Array(corners.flat());
  const indices =
    corners.length === 4
      ? new Uint16Array([0, 1, 2, 0, 2, 3])
      : new Uint16Array(corners.map((_, i) => i));
  const primitive = document
    .createPrimitive()
    .setAttribute(
      "POSITION",
      document
        .createAccessor()
        .setType("VEC3")
        .setArray(positions)
        .setBuffer(buffer),
    )
    .setIndices(
      document
        .createAccessor()
        .setType("SCALAR")
        .setArray(indices)
        .setBuffer(buffer),
    )
    .setMode(options.mode ?? 4);
  if (options.material) primitive.setMaterial(options.material);
  return primitive;
}

/** An upright quad `heightM` tall and 0.5 m wide, standing on y = 0. */
export function quad(heightM: number, x = 0): Corner[] {
  return [
    [x, 0, 0],
    [x + 0.5, 0, 0],
    [x + 0.5, heightM, 0],
    [x, heightM, 0],
  ];
}

/** Adds a node holding one mesh with `primitives` to `scene`. */
export function addMeshNode(
  document: Document,
  scene: ReturnType<Document["createScene"]>,
  primitives: readonly Primitive[],
): void {
  const mesh = document.createMesh("mesh");
  for (const primitive of primitives) mesh.addPrimitive(primitive);
  scene.addChild(document.createNode("node").setMesh(mesh));
}

export async function toGlb(document: Document): Promise<Uint8Array> {
  return (await createIO()).writeBinary(document);
}
