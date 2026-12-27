import type {
  AddableFixtureType,
  Collection as CollectionData,
  CollectionId,
  DraftChange,
  FixtureDraft,
  Light,
  Product,
  Project,
  Sign,
} from "@vm-planner/wall";
import type { ReactElement } from "react";
import type { EditKind } from "../history.ts";
import { useLang } from "../lang.ts";
import { SECONDARY_BUTTON } from "../step1/buttons.ts";
import type { Activity, Selection } from "../store-types.ts";
import { AddFixtures } from "./AddFixtures.tsx";
import { BrandBlock } from "./BrandBlock.tsx";
import { Collection } from "./Collection.tsx";
import { clickTarget } from "./dressing.ts";
import { DraftPanel } from "./DraftPanel.tsx";
import type { Held } from "./held.ts";
import { overviewRows } from "./labels.ts";
import { GuidelineBlock } from "./GuidelineBlock.tsx";
import { LightControls } from "./LightControls.tsx";
import { Overview } from "./Overview.tsx";
import { PANEL_TEXT } from "./text.ts";
import { ProposalNotes } from "./ProposalNotes.tsx";
import { BLOCK_GAP } from "./Block.tsx";
import { SignBlock } from "./SignBlock.tsx";

type Props = {
  readonly project: Project;
  /** Every product of every collection: what a placed piece is looked up in. */
  readonly products: readonly Product[];
  /** The collection the wall shows: its products are the ones offered. */
  readonly collection: CollectionData;
  readonly onCollection: (id: CollectionId) => void;
  /** The selection as far as the project still has it. */
  readonly selection: Selection | null;
  /** The user's own guideline, or `null` for the active example. */
  readonly guideline: string | null;
  readonly arrangeActivity: Activity;
  readonly onGuideline: (text: string) => void;
  readonly onArrange: () => void;
  /** The fixture being set up, if any (`WallState.draft`). */
  readonly draft: FixtureDraft | null;
  readonly onAdd: (type: AddableFixtureType) => void;
  readonly onDraftChange: (change: DraftChange) => void;
  readonly onDraftPlace: () => void;
  readonly onDraftCancel: () => void;
  readonly onPlace: (
    fixtureId: string,
    slotIndex: number,
    productId: string,
  ) => void;
  /** A click on a product with no slot selected. */
  readonly onPlaceNext: (productId: string) => void;
  readonly onSelect: (selection: Selection) => void;
  readonly onHold: (held: Held | null) => void;
  readonly onLight: (change: Partial<Light>) => void;
  readonly onSign: (sign: Sign, kind?: EditKind) => void;
  /** The arrangement differs from what step 2 starts with. */
  readonly canReset: boolean;
  readonly onReset: () => void;
};

/** What step 2 adds under the sidebar's heading, in this order: brand, guideline, collection, the AI's notes, add fixtures, light, reset, overview. */
export function Step2Panel({
  project,
  products,
  collection,
  onCollection,
  selection,
  guideline,
  arrangeActivity,
  onGuideline,
  onArrange,
  draft,
  onAdd,
  onDraftChange,
  onDraftPlace,
  onDraftCancel,
  onPlace,
  onPlaceNext,
  onSelect,
  onHold,
  onLight,
  onSign,
  canReset,
  onReset,
}: Props): ReactElement {
  const t = PANEL_TEXT[useLang()];
  const slotIndex = selection?.slotIndex ?? null;
  // While the AI stocks the wall, only the guideline, its button and the overview react.
  const locked = arrangeActivity.status === "running";
  return (
    <>
      <div inert={locked}>
        <BrandBlock active={collection.id} onChoose={onCollection} />
      </div>
      <GuidelineBlock
        project={project}
        guideline={guideline}
        activity={arrangeActivity}
        onGuideline={onGuideline}
        onArrange={onArrange}
      />
      <div inert={locked}>
        <Collection
          brand={collection.brand}
          products={collection.products}
          slotSelected={slotIndex !== null}
          onHold={onHold}
          onPlace={(productId) => {
            const target = clickTarget(project.fixtures, selection, productId);
            if (target === null) {
              onPlaceNext(productId);
            } else {
              onPlace(target.fixtureId, target.slotIndex, productId);
            }
          }}
        />
        <ProposalNotes notes={project.proposal?.notes ?? []} />
        <AddFixtures drafted={draft?.type ?? null} onAdd={onAdd} />
        {draft === null ? null : (
          <DraftPanel
            draft={draft}
            fixtures={project.fixtures}
            onChange={onDraftChange}
            onPlace={onDraftPlace}
            onCancel={onDraftCancel}
          />
        )}
        <LightControls light={project.light} onChange={onLight} />
        <SignBlock project={project} disabled={locked} onSign={onSign} />
        <button
          type="button"
          disabled={!canReset}
          onClick={onReset}
          className={`${SECONDARY_BUTTON} ${BLOCK_GAP} w-full`}
        >
          {t.resetLayout}
        </button>
      </div>
      <Overview rows={overviewRows(project, products)} onSelect={onSelect} />
    </>
  );
}
