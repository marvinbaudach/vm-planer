import { ExtrudeGeometry, Shape, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { TEMPLATE_IDS, type TemplateId } from "@vm-planner/core";

/**
 * Template garments, in metres. Hanging templates face +Z with their origin at
 * the hook point on the bar and hang downwards; the folded stack stands on
 * y = 0. Built once at import and shared by every instance.
 */

/** The hanger's shoulder bar, below the bar; the garment's shoulder line sits here. */
export const SHOULDER_DROP_M = 0.1;

const GARMENT_THICKNESS_M = 0.05;
const BEVEL_M = 0.006;

type Point = readonly [number, number];

/** Mirrors the right half of a symmetric outline (x >= 0, top to bottom) to the left; points on x = 0 are not doubled. */
function symmetric(rightHalf: readonly Point[]): Point[] {
  const left = rightHalf
    .filter(([x]) => x !== 0)
    .reverse()
    .map(([x, y]): Point => [-x, y]);
  return [...rightHalf, ...left];
}

function extrudeOutline(points: readonly Point[]): BufferGeometry {
  const [first, ...rest] = points;
  if (!first) throw new Error("A template outline needs points.");
  const shape = new Shape();
  shape.moveTo(first[0], first[1]);
  for (const [x, y] of rest) shape.lineTo(x, y);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: GARMENT_THICKNESS_M,
    bevelEnabled: true,
    bevelThickness: BEVEL_M,
    bevelSize: BEVEL_M,
    bevelSegments: 1,
  });
  // Centre the thickness on z = 0.
  geometry.translate(0, 0, -GARMENT_THICKNESS_M / 2);
  return geometry;
}

const S = -SHOULDER_DROP_M;

/** Right half, from the neck point at the shoulder line clockwise down to the centre line. */
const OUTLINES: Readonly<Record<Exclude<TemplateId, "folded-stack">, Point[]>> =
  {
    "hanging-top": symmetric([
      [0.07, S],
      [0.2, S - 0.03],
      [0.27, S - 0.28],
      [0.21, S - 0.31],
      [0.185, S - 0.2],
      [0.2, S - 0.6],
      [0, S - 0.6],
    ]),
    "hanging-jacket": symmetric([
      [0.08, S],
      [0.24, S - 0.03],
      [0.31, S - 0.66],
      [0.24, S - 0.68],
      [0.22, S - 0.22],
      [0.25, S - 0.78],
      [0, S - 0.78],
    ]),
    "hanging-trousers": [
      [-0.19, S],
      [0.19, S],
      [0.21, S - 0.78],
      [0.04, S - 0.78],
      [0, S - 0.28],
      [-0.04, S - 0.78],
      [-0.21, S - 0.78],
    ],
    "hanging-dress": symmetric([
      [0.1, S],
      [0.17, S - 0.04],
      [0.15, S - 0.26],
      [0.31, S - 0.82],
      [0, S - 0.82],
    ]),
  };

/** Four layers a little askew; rounded edges and the creases between layers still read at 1.5 m. */
const FOLDED_LAYERS: readonly {
  size: readonly [number, number, number];
  dx: number;
  dz: number;
}[] = [
  { size: [0.34, 0.034, 0.26], dx: 0, dz: 0 },
  { size: [0.33, 0.034, 0.25], dx: 0.007, dz: -0.005 },
  { size: [0.34, 0.034, 0.26], dx: -0.005, dz: 0.006 },
  { size: [0.325, 0.034, 0.245], dx: 0.004, dz: -0.004 },
];
const FOLD_EDGE_RADIUS_M = 0.011;
const FOLD_EDGE_SEGMENTS = 2;

function foldedStack(): BufferGeometry {
  const layers = FOLDED_LAYERS.map(({ size, dx, dz }, index) => {
    const [width, height, depth] = size;
    const box = new RoundedBoxGeometry(
      width,
      height,
      depth,
      FOLD_EDGE_SEGMENTS,
      FOLD_EDGE_RADIUS_M,
    );
    box.translate(dx, height * index + height / 2, dz);
    return box;
  });
  const merged = mergeGeometries(layers);
  for (const layer of layers) layer.dispose();
  return merged;
}

function buildTemplate(id: TemplateId): BufferGeometry {
  return id === "folded-stack" ? foldedStack() : extrudeOutline(OUTLINES[id]);
}

const GEOMETRIES: Readonly<Record<TemplateId, BufferGeometry>> =
  Object.fromEntries(
    TEMPLATE_IDS.map((id) => [id, buildTemplate(id)]),
  ) as Record<TemplateId, BufferGeometry>;

/** The shared geometry of a template; never mutate or dispose it. */
export function templateGeometry(id: TemplateId): BufferGeometry {
  return GEOMETRIES[id];
}
