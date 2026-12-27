import { fabricMaterial } from "./fabric.ts";
import { SelectionOutline } from "./Outlined.tsx";
import { templateGeometry } from "./templates.ts";

type Props = {
  color: string;
  outlined?: boolean;
};

/** A folded stack standing on the slot point, tinted with the product colour. */
export function FoldedStack({ color, outlined }: Props) {
  return (
    <mesh
      geometry={templateGeometry("folded-stack")}
      material={fabricMaterial(color)}
      castShadow
      receiveShadow
      dispose={null}
    >
      <SelectionOutline active={outlined} />
    </mesh>
  );
}
