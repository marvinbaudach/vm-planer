import type { StoreFormat } from "@vm-planner/core";
import { CeilingTracks } from "./room/CeilingTracks.tsx";
import { Floor } from "./room/Floor.tsx";
import { ROOM_MATERIALS } from "./room/materials.ts";
import { OpeningFrames } from "./room/OpeningFrames.tsx";
import { WallSign } from "./room/WallSign.tsx";
import { cmToM } from "./units.ts";
import { roomWalls } from "./wall-geometry.ts";

type Props = { format: StoreFormat };

const QUARTER_TURN = Math.PI / 2;

/**
 * Floor, ceiling, the built walls, the frames of their openings and the
 * ceiling tracks and the brand sign. Walls and ceiling are single-sided and face into the room,
 * so the room is see-through from outside; open walls and openings are simply
 * missing.
 */
export function Room({ format }: Props) {
  const width = cmToM(format.room.widthCm);
  const depth = cmToM(format.room.depthCm);
  const height = cmToM(format.room.heightCm);
  return (
    <group>
      <Floor widthM={width} depthM={depth} />
      {/* Rotated the other way round, so the plane faces down. */}
      <mesh
        position={[0, height, 0]}
        rotation={[QUARTER_TURN, 0, 0]}
        material={ROOM_MATERIALS.ceiling}
      >
        <planeGeometry args={[width, depth]} />
      </mesh>
      {roomWalls(format).map((piece, index) => (
        <mesh
          key={`${piece.wall}-${String(index)}`}
          position={[...piece.position]}
          rotation={[0, piece.rotationY, 0]}
          material={ROOM_MATERIALS.wall}
          receiveShadow
        >
          <planeGeometry args={[piece.width, piece.height]} />
        </mesh>
      ))}
      <OpeningFrames format={format} />
      <CeilingTracks format={format} />
      <WallSign format={format} />
    </group>
  );
}
