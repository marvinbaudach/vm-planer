import { Document } from "@gltf-transform/core";
import sharp from "sharp";
import { createIO } from "./glb-io.ts";
import type { Vec3 } from "./matrix.ts";

export type SyntheticGarmentOptions = {
  /** Quads around the circumference; the triangle count is 2 * columns * rows. */
  columns: number;
  rows: number;
  /** Edge length of the square base-colour texture. */
  texturePx: number;
  /** Placement given as node transform, to exercise the normaliser. */
  offsetM: Vec3;
  scale: number;
  /** Base colour, linear RGB 0..1. */
  color: Vec3;
  /** Garment height in metres before placement. */
  heightM: number;
  /** Half-width in metres at the chest and how much it widens towards the hem (1 = twice as wide). */
  halfWidthM: number;
  flare: number;
};

const SHOULDER_SHARE = 0.12;
const DEPTH_RATIO = 0.45;

/** Weave-like stripes, deterministic, so fixtures and tests are reproducible. */
async function stripeTexture(px: number, color: Vec3): Promise<Uint8Array> {
  const data = Buffer.alloc(px * px * 3);
  const period = Math.max(4, Math.floor(px / 64));
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      const shade =
        (Math.floor(x / period) + Math.floor(y / period)) % 2 === 0 ? 1 : 0.85;
      const offset = (y * px + x) * 3;
      for (let c = 0; c < 3; c++) {
        data[offset + c] = Math.round(
          Math.min(1, (color[c] ?? 0) * shade) ** (1 / 2.2) * 255,
        );
      }
    }
  }
  return sharp(data, { raw: { width: px, height: px, channels: 3 } })
    .png()
    .toBuffer();
}

/** A lofted, open tube hanging from y = 0 downwards: a stand-in for a garment, not a realistic one. */
function buildTube(o: SyntheticGarmentOptions) {
  const vertexCount = (o.columns + 1) * (o.rows + 1);
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  for (let row = 0; row <= o.rows; row++) {
    const t = row / o.rows;
    const shoulder = Math.min(1, t / SHOULDER_SHARE);
    const halfWidth =
      o.halfWidthM * (0.35 + 0.65 * Math.sqrt(shoulder)) * (1 + o.flare * t);
    const halfDepth = halfWidth * DEPTH_RATIO;
    for (let col = 0; col <= o.columns; col++) {
      const angle = (col / o.columns) * Math.PI * 2;
      const index = row * (o.columns + 1) + col;
      positions.set(
        [
          Math.cos(angle) * halfWidth,
          -t * o.heightM,
          Math.sin(angle) * halfDepth,
        ],
        index * 3,
      );
      const [nx, nz] = [
        Math.cos(angle) / halfWidth,
        Math.sin(angle) / halfDepth,
      ];
      const length = Math.hypot(nx, nz);
      normals.set([nx / length, 0, nz / length], index * 3);
      uvs.set([col / o.columns, t], index * 2);
    }
  }
  const indices = new Uint32Array(o.columns * o.rows * 6);
  let cursor = 0;
  for (let row = 0; row < o.rows; row++) {
    for (let col = 0; col < o.columns; col++) {
      const a = row * (o.columns + 1) + col;
      const b = a + 1;
      const c = a + o.columns + 1;
      const d = c + 1;
      indices.set([a, b, c, b, d, c], cursor);
      cursor += 6;
    }
  }
  return { positions, normals, uvs, indices };
}

/** Builds a synthetic garment GLB in memory, with deliberate offset, scale and texture size. */
export async function buildSyntheticGarment(
  options: SyntheticGarmentOptions,
): Promise<Uint8Array> {
  const document = new Document();
  const buffer = document.createBuffer();
  const tube = buildTube(options);
  const accessor = (
    array: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>,
    type: "VEC3" | "VEC2" | "SCALAR",
  ) =>
    document.createAccessor().setArray(array).setType(type).setBuffer(buffer);

  const texture = document
    .createTexture("base-colour")
    .setImage(await stripeTexture(options.texturePx, options.color))
    .setMimeType("image/png");
  const material = document
    .createMaterial("fabric")
    .setBaseColorTexture(texture)
    .setMetallicFactor(0.8)
    .setRoughnessFactor(0.2)
    .setDoubleSided(true);
  const primitive = document
    .createPrimitive()
    .setIndices(accessor(tube.indices, "SCALAR"))
    .setAttribute("POSITION", accessor(tube.positions, "VEC3"))
    .setAttribute("NORMAL", accessor(tube.normals, "VEC3"))
    .setAttribute("TEXCOORD_0", accessor(tube.uvs, "VEC2"))
    .setMaterial(material);
  const mesh = document.createMesh("garment").addPrimitive(primitive);
  const node = document
    .createNode("garment")
    .setMesh(mesh)
    .setTranslation([...options.offsetM])
    .setScale([options.scale, options.scale, options.scale]);
  document.createScene("scene").addChild(node);

  return (await createIO()).writeBinary(document);
}
