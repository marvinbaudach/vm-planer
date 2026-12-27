import type { Document, Primitive, Scene } from "@gltf-transform/core";

const GL_TRIANGLES = 4;
const GL_TRIANGLE_STRIP = 5;
const GL_TRIANGLE_FAN = 6;

export type Vec3Tuple = [number, number, number];
export type Bounds = { min: Vec3Tuple; max: Vec3Tuple };

/** Only triangle primitives are garment surface; points and lines (modes 0 to 3) are not. */
export function isTrianglePrimitive(prim: Primitive): boolean {
  const mode = prim.getMode();
  return mode >= GL_TRIANGLES && mode <= GL_TRIANGLE_FAN;
}

/** Triangle count of one primitive; non-triangle modes count as zero. */
export function primitiveTriangles(prim: Primitive): number {
  if (!isTrianglePrimitive(prim)) return 0;
  const count =
    prim.getIndices()?.getCount() ??
    prim.getAttribute("POSITION")?.getCount() ??
    0;
  return prim.getMode() === GL_TRIANGLES
    ? Math.floor(count / 3)
    : Math.max(count - 2, 0);
}

/** The scene a viewer would show: the default one, else the first. */
export function defaultScene(document: Document): Scene | null {
  const root = document.getRoot();
  return root.getDefaultScene() ?? root.listScenes()[0] ?? null;
}

/** Triangle primitives as rendered: a mesh referenced by several nodes appears once per node. */
export function trianglePrimitives(
  scene: Scene | null,
): { worldMatrix: readonly number[]; prim: Primitive }[] {
  const found: { worldMatrix: readonly number[]; prim: Primitive }[] = [];
  scene?.traverse((node) => {
    const mesh = node.getMesh();
    if (!mesh) return;
    for (const prim of mesh.listPrimitives()) {
      if (isTrianglePrimitive(prim))
        found.push({ worldMatrix: node.getWorldMatrix(), prim });
    }
  });
  return found;
}

/** World-space bounds of the triangle primitives only; all zeros when there is no geometry. */
export function triangleBounds(scene: Scene | null): Bounds {
  const min: Vec3Tuple = [Infinity, Infinity, Infinity];
  const max: Vec3Tuple = [-Infinity, -Infinity, -Infinity];
  for (const { worldMatrix: m, prim } of trianglePrimitives(scene)) {
    const position = prim.getAttribute("POSITION");
    if (!position) continue;
    const indices = prim.getIndices();
    const local: number[] = [0, 0, 0];
    const count = indices ? indices.getCount() : position.getCount();
    for (let i = 0; i < count; i++) {
      position.getElement(indices ? indices.getScalar(i) : i, local);
      const [x = 0, y = 0, z = 0] = local;
      const world = [
        (m[0] ?? 0) * x + (m[4] ?? 0) * y + (m[8] ?? 0) * z + (m[12] ?? 0),
        (m[1] ?? 0) * x + (m[5] ?? 0) * y + (m[9] ?? 0) * z + (m[13] ?? 0),
        (m[2] ?? 0) * x + (m[6] ?? 0) * y + (m[10] ?? 0) * z + (m[14] ?? 0),
      ];
      for (let axis = 0; axis < 3; axis++) {
        const value = world[axis] ?? 0;
        min[axis] = Math.min(min[axis] ?? Infinity, value);
        max[axis] = Math.max(max[axis] ?? -Infinity, value);
      }
    }
  }
  return min.every(Number.isFinite) && max.every(Number.isFinite)
    ? { min, max }
    : { min: [0, 0, 0], max: [0, 0, 0] };
}
