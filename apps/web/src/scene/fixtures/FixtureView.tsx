import type { Fixture } from "@vm-planner/core";
import type { ReactNode } from "react";
import { fixtureTransform } from "../units.ts";
import { fixtureParts } from "./layout.ts";
import { PartMesh } from "./PartMesh.tsx";

type Props = {
  fixture: Fixture;
  /** Draw the selection outline on every part. */
  outlined?: boolean;
  /** Stop pointer events on the parts (the default); off when an ancestor handles them. */
  blocking?: boolean;
  /** Rendered in the fixture's frame, e.g. a dressed mannequin's garments. */
  children?: ReactNode;
};

/** A fixture's procedural parts in its own frame, placed like core places it. */
export function FixtureView({
  fixture,
  outlined,
  blocking = true,
  children,
}: Props) {
  const { position, rotationY } = fixtureTransform(fixture);
  return (
    <group position={[...position]} rotation={[0, rotationY, 0]}>
      {fixtureParts(fixture).map((part, index) => (
        <PartMesh
          key={index}
          part={part}
          outlined={outlined}
          blocking={blocking}
        />
      ))}
      {children}
    </group>
  );
}
