import { Outlines } from "@react-three/drei";

/** The accent of the UI's highlight, so a selection reads the same in panel and scene. */
export const SELECTION_OUTLINE_COLOR = "#e9b949";
/** Metres in the mesh's own space; the screen-space mode smears faces that look straight at the camera. */
const SELECTION_OUTLINE_THICKNESS = 0.025;

type Props = { active: boolean | undefined };

/** Child of a mesh: draws the selection outline while `active`. */
export function SelectionOutline({ active }: Props) {
  if (!active) return null;
  return (
    <Outlines
      color={SELECTION_OUTLINE_COLOR}
      thickness={SELECTION_OUTLINE_THICKNESS}
      screenspace
      toneMapped={false}
    />
  );
}
