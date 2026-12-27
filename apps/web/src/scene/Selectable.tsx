import { useCursor } from "@react-three/drei";
import { useState, type ReactNode } from "react";
import { isClick } from "./selection.ts";

type Props = {
  onSelect: () => void;
  children: ReactNode;
};

/**
 * Makes everything below it clickable. The nearest selectable wins
 * (`stopPropagation`), and a press that travelled as an orbit drag is ignored.
 */
export function Selectable({ onSelect, children }: Props) {
  const [hovered, setHovered] = useState(false);
  useCursor(hovered);
  return (
    <group
      onClick={(event) => {
        if (!isClick(event.delta)) return;
        event.stopPropagation();
        onSelect();
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => {
        setHovered(false);
      }}
    >
      {children}
    </group>
  );
}

type OpenableProps = {
  /** Called for a double-click on anything below, unless the pointer dragged. */
  onOpen: () => void;
  children: ReactNode;
};

/**
 * Double-clicking anything below opens it. It sits outside `Selectable`
 * because a double-click bubbles on its own: the two clicks before it have
 * already selected the piece (selecting is not a toggle), and a piece whose
 * component owns its `Selectable` (a look on its mannequin) needs no change.
 */
export function Openable({ onOpen, children }: OpenableProps) {
  return (
    <group
      onDoubleClick={(event) => {
        if (!isClick(event.delta)) return;
        event.stopPropagation();
        onOpen();
      }}
    >
      {children}
    </group>
  );
}
