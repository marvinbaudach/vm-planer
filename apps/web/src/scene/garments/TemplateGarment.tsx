import type { TemplateId } from "@vm-planner/core";
import { fabricMaterial } from "./fabric.ts";
import { Hanger } from "./Hanger.tsx";
import { SelectionOutline } from "./Outlined.tsx";
import { templateGeometry } from "./templates.ts";

type Props = {
  templateId: TemplateId;
  color: string;
  /** Draw the hanger; off for a garment worn on a mannequin. */
  hanger?: boolean;
  outlined?: boolean;
};

/** A procedural hanging garment, tinted with the product colour; origin at the hook point. */
export function TemplateGarment({
  templateId,
  color,
  hanger = true,
  outlined,
}: Props) {
  return (
    <group>
      <mesh
        geometry={templateGeometry(templateId)}
        material={fabricMaterial(color)}
        castShadow
        receiveShadow
        dispose={null}
      >
        <SelectionOutline active={outlined} />
      </mesh>
      {hanger ? <Hanger /> : null}
    </group>
  );
}
