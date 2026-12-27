import { HANGER_GEOMETRY, HANGER_MATERIAL } from "./hanger.ts";

/** The hanger of a hanging piece; origin on the bar, shared geometry and material. */
export function Hanger() {
  return (
    <mesh
      geometry={HANGER_GEOMETRY}
      material={HANGER_MATERIAL}
      castShadow
      dispose={null}
    />
  );
}
