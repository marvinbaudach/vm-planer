import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { FLOOR_ROUGHNESS } from "./constants.ts";
import { createFloorTexture } from "./floor-texture.ts";

const QUARTER_TURN = Math.PI / 2;

type Props = { widthM: number; depthM: number };

/** The oak herringbone floor; the texture is built per room size and freed with it. */
export function Floor({ widthM, depthM }: Props) {
  const anisotropy = useThree((state) =>
    state.gl.capabilities.getMaxAnisotropy(),
  );
  // Building a 2048 px texture is not cheap, so it is made once per room size.
  const texture = useMemo(
    () => createFloorTexture(widthM * 100, depthM * 100, anisotropy),
    [widthM, depthM, anisotropy],
  );
  useEffect(
    () => () => {
      texture.dispose();
    },
    [texture],
  );
  return (
    <mesh rotation={[-QUARTER_TURN, 0, 0]} receiveShadow>
      <planeGeometry args={[widthM, depthM]} />
      <meshStandardMaterial map={texture} roughness={FLOOR_ROUGHNESS} />
    </mesh>
  );
}
