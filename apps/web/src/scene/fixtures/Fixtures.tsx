import type { StoreFormat } from "@vm-planner/core";
import { FixtureView } from "./FixtureView.tsx";

type Props = {
  format: StoreFormat;
  /** Fixtures drawn elsewhere, e.g. mannequins that wear a look. */
  skip?: ReadonlySet<string>;
};

/** Every fixture of the format, procedural from core's parameters. */
export function Fixtures({ format, skip }: Props) {
  return (
    <>
      {format.fixtures
        .filter((fixture) => !skip?.has(fixture.id))
        .map((fixture) => (
          <FixtureView key={fixture.id} fixture={fixture} />
        ))}
    </>
  );
}
