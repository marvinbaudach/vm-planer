import {
  ExtrudeGeometry,
  MeshStandardMaterial,
  Shape,
  type BufferGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { StoreFormat } from "@vm-planner/core";
import {
  SIGN_COLOR,
  SIGN_DEPTH_M,
  SIGN_METALNESS,
  SIGN_ROUGHNESS,
} from "./constants.ts";
import { signLayout, type PlacedLetter, type Point } from "./sign-letters.ts";
import { signPlacement } from "./sign-placement.ts";

const SIGN_MATERIAL = new MeshStandardMaterial({
  color: SIGN_COLOR,
  roughness: SIGN_ROUGHNESS,
  metalness: SIGN_METALNESS,
});

const pathOf = (shape: Shape, points: readonly Point[]): void => {
  points.forEach(([x, y], index) => {
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
};

function letterGeometry(letter: PlacedLetter, depth: number): BufferGeometry {
  const shape = new Shape();
  pathOf(shape, letter.outer);
  for (const hole of letter.holes) {
    const path = new Shape();
    pathOf(path, hole);
    shape.holes.push(path);
  }
  const geometry = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geometry.translate(letter.x, 0, 0);
  return geometry;
}

/**
 * All letters as one geometry: x and y in capital heights (0 to the sign's
 * width, 0 to 1), z in metres towards the room. The component scales x and y.
 */
const SIGN_GEOMETRY = mergeGeometries(
  signLayout().letters.map((letter) => letterGeometry(letter, SIGN_DEPTH_M)),
);

type Props = { format: StoreFormat };

/**
 * The brand sign on the back wall, flat extruded letters in a plain
 * material, lit by the room's own lights. Left out when the format has no free
 * band of back wall (see `signPlacement`).
 */
export function WallSign({ format }: Props) {
  const placement = signPlacement(format);
  if (!placement) return null;
  const [x, y, z] = placement.position;
  return (
    <mesh
      geometry={SIGN_GEOMETRY}
      material={SIGN_MATERIAL}
      position={[x - placement.widthM / 2, y, z]}
      scale={[placement.capHeightM, placement.capHeightM, 1]}
      castShadow
      receiveShadow
      dispose={null}
    />
  );
}
