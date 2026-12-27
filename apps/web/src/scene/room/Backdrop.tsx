import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { Color } from "three";
import { GROUND_DROP_M, GROUND_SIZE_M } from "../lighting/constants.ts";

const QUARTER_TURN = Math.PI / 2;

type Props = {
  /** The sky behind the store, sRGB hex. */
  sky: string;
  /** The colour the ground glows with, sRGB hex. */
  ground: string;
};

/**
 * What surrounds the store: a light sky-grey background and a large pale ground
 * plane, so the room does not float; the mood sets both colours. The canvas is transparent by default, so the
 * background is set on the scene itself, and put back when this unmounts.
 */
export function Backdrop({ sky, ground }: Props) {
  const getState = useThree((state) => state.get);
  useEffect(() => {
    const { scene } = getState();
    const previous = scene.background;
    scene.background = new Color(sky);
    return () => {
      scene.background = previous;
    };
  }, [getState, sky]);
  return (
    <mesh position={[0, -GROUND_DROP_M, 0]} rotation={[-QUARTER_TURN, 0, 0]}>
      <planeGeometry args={[GROUND_SIZE_M, GROUND_SIZE_M]} />
      <meshPhysicalMaterial
        color="#000000"
        emissive={ground}
        roughness={1}
        specularIntensity={0}
      />
    </mesh>
  );
}
