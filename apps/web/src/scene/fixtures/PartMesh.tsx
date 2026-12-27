import { useThree } from "@react-three/fiber";
import { SelectionOutline } from "../garments/Outlined.tsx";
import type { FixturePart } from "./parts.ts";
import { blockingHandlers } from "./part-events.ts";
import { PART_MATERIALS, partGeometry } from "./resources.ts";
import { cmToM } from "../units.ts";

type Props = {
  part: FixturePart;
  outlined?: boolean;
  /**
   * Stop pointer events here, so a click or hover on a fixture never reaches a
   * piece behind it; a click also clears the selection, like one on empty space.
   * Off where an ancestor wants the events (a look's mannequin).
   */
  blocking?: boolean;
};

/** One primitive of a fixture; geometry and material are shared, hence `dispose={null}`. */
export function PartMesh({ part, outlined, blocking = true }: Props) {
  const [x, y, z] = part.positionCm;
  const onPointerMissed = useThree((state) => state.onPointerMissed);
  const handlers = blocking ? blockingHandlers(onPointerMissed) : undefined;
  return (
    <mesh
      geometry={partGeometry(part.shape)}
      material={PART_MATERIALS[part.material]}
      position={[cmToM(x), cmToM(y), cmToM(z)]}
      rotation={part.rotation ? [...part.rotation] : undefined}
      scale={part.scale ? [...part.scale] : undefined}
      castShadow
      receiveShadow
      dispose={null}
      onClick={handlers?.onClick}
      onDoubleClick={handlers?.onDoubleClick}
      onPointerOver={handlers?.onPointerOver}
    >
      <SelectionOutline active={outlined} />
    </mesh>
  );
}
