import type { StoreFormat } from "@vm-planner/core";
import { openingPlacements } from "../wall-geometry.ts";
import { frameBars } from "./frames.ts";
import { ROOM_MATERIALS } from "./materials.ts";

type Props = { format: StoreFormat };

/** Black frames in every window and door opening; the openings have no glass. */
export function OpeningFrames({ format }: Props) {
  return (
    <>
      {openingPlacements(format).map((opening, index) => (
        <group
          key={`${opening.wall}-${String(index)}`}
          position={[...opening.position]}
          rotation={[0, opening.rotationY, 0]}
        >
          {frameBars(opening.kind, opening.width, opening.height).map(
            (part, partIndex) => (
              <mesh
                key={partIndex}
                position={[...part.center]}
                material={ROOM_MATERIALS.metal}
              >
                <boxGeometry args={[...part.size]} />
              </mesh>
            ),
          )}
        </group>
      ))}
    </>
  );
}
