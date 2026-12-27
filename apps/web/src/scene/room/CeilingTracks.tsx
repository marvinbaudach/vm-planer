import type { StoreFormat } from "@vm-planner/core";
import { Quaternion, Vector3 } from "three";
import { trackAimPoints } from "../lighting/spots.ts";
import { cmToM } from "../units.ts";
import {
  SPOT_HEAD_LENGTH_CM,
  SPOT_HEAD_RADIUS_CM,
  SPOT_LENS_RADIUS_CM,
  SPOT_LENS_THICKNESS_CM,
  SPOT_STEM_RADIUS_CM,
  TRACK_GAP_CM,
  TRACK_SECTION_CM,
} from "./constants.ts";
import { ROOM_MATERIALS } from "./materials.ts";
import { trackBars } from "./track-bars.ts";

type Props = { format: StoreFormat };

const DOWN = new Vector3(0, -1, 0);
const CYLINDER_AXIS = new Vector3(0, 1, 0);

/**
 * Ceiling tracks with spot heads. The bars come from the spot positions of the
 * format; each head hangs from its bar and looks where its light looks. None of
 * it casts or receives shadows: the lights sit inside the housings.
 */
export function CeilingTracks({ format }: Props) {
  const positions = format.ceilingTrack.positions;
  const aims = trackAimPoints(format);
  const ceilingCm = format.room.heightCm;
  const barY = ceilingCm - TRACK_GAP_CM - TRACK_SECTION_CM / 2;
  const barBottom = barY - TRACK_SECTION_CM / 2;
  return (
    <group>
      {trackBars(positions).map((bar, barIndex) => (
        <group key={barIndex}>
          <mesh
            position={[cmToM(bar.centerX), cmToM(barY), cmToM(bar.centerZ)]}
            rotation={[0, -bar.angleRad, 0]}
            material={ROOM_MATERIALS.metal}
          >
            <boxGeometry
              args={[
                cmToM(bar.lengthCm),
                cmToM(TRACK_SECTION_CM),
                cmToM(TRACK_SECTION_CM),
              ]}
            />
          </mesh>
          {bar.heads.map((head) => {
            const spot = positions[head.index];
            const aim = aims[head.index];
            if (!spot || !aim) return null;
            const pivotY = spot.y;
            const direction = new Vector3(
              aim[0] - cmToM(head.x),
              aim[1] - cmToM(pivotY),
              aim[2] - cmToM(head.z),
            ).normalize();
            const quaternion = new Quaternion().setFromUnitVectors(
              CYLINDER_AXIS,
              direction.lengthSq() > 0 ? direction : DOWN,
            );
            const stem = barBottom - pivotY;
            return (
              <group
                key={head.index}
                position={[cmToM(head.x), cmToM(pivotY), cmToM(head.z)]}
              >
                <mesh
                  position={[0, cmToM(stem / 2), 0]}
                  material={ROOM_MATERIALS.metal}
                >
                  <cylinderGeometry
                    args={[
                      cmToM(SPOT_STEM_RADIUS_CM),
                      cmToM(SPOT_STEM_RADIUS_CM),
                      cmToM(stem),
                      12,
                    ]}
                  />
                </mesh>
                <group quaternion={quaternion}>
                  <mesh
                    position={[0, cmToM(SPOT_HEAD_LENGTH_CM / 2), 0]}
                    material={ROOM_MATERIALS.metal}
                  >
                    <cylinderGeometry
                      args={[
                        cmToM(SPOT_HEAD_RADIUS_CM),
                        cmToM(SPOT_HEAD_RADIUS_CM * 0.8),
                        cmToM(SPOT_HEAD_LENGTH_CM),
                        16,
                      ]}
                    />
                  </mesh>
                  <mesh
                    position={[
                      0,
                      cmToM(SPOT_HEAD_LENGTH_CM + SPOT_LENS_THICKNESS_CM / 2),
                      0,
                    ]}
                    material={ROOM_MATERIALS.lens}
                  >
                    <cylinderGeometry
                      args={[
                        cmToM(SPOT_LENS_RADIUS_CM),
                        cmToM(SPOT_LENS_RADIUS_CM),
                        cmToM(SPOT_LENS_THICKNESS_CM),
                        16,
                      ]}
                    />
                  </mesh>
                </group>
              </group>
            );
          })}
        </group>
      ))}
    </group>
  );
}
