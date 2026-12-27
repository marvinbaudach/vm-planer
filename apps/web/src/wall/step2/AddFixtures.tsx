import {
  ADDABLE_FIXTURE_TYPES,
  type AddableFixtureType,
} from "@vm-planner/wall";
import type { ReactElement } from "react";
import { fixtureTypeName } from "../fixture-names.ts";
import { useLang } from "../lang.ts";
import { Block } from "./Block.tsx";
import { ADD_FIXTURES_TEXT } from "./text.ts";

type Props = {
  /** The type of the open draft, if there is one. */
  readonly drafted: AddableFixtureType | null;
  readonly onAdd: (type: AddableFixtureType) => void;
};

const HEADING_ID = "add-fixture-heading";

/**
 * "Möbel hinzufügen": one button per fixture type that can be added. A press opens a draft of
 * the type (it is the pressed one while the draft is open), it does not add anything.
 */
export function AddFixtures({ drafted, onAdd }: Props): ReactElement {
  const t = ADD_FIXTURES_TEXT[useLang()];
  return (
    <Block id={HEADING_ID} title={t.title}>
      <div
        role="group"
        aria-labelledby={HEADING_ID}
        className="mt-3 grid grid-cols-2 gap-3"
      >
        {ADDABLE_FIXTURE_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            aria-pressed={drafted === type}
            onClick={() => {
              onAdd(type);
            }}
            className={`min-h-11 rounded-[2px] border px-2 transition enabled:active:scale-[0.98] ${drafted === type ? "border-accent bg-accent font-semibold text-ground enabled:hover:brightness-110" : "border-line bg-surface text-ink enabled:hover:border-accent enabled:hover:bg-line"}`}
          >
            {fixtureTypeName(type)}
          </button>
        ))}
      </div>
    </Block>
  );
}
