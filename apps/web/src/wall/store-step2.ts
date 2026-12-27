import {
  changeDraft,
  clearSlot,
  collectionOf,
  floorLine,
  hasSlot,
  mergeStacks,
  moveFixture,
  moveFixtureY,
  moveGarment,
  moveRefusal,
  newDraft,
  placeFixture,
  placeProduct,
  removeFixture,
  setColumns,
  setDepth,
  setDisplay,
  setFinish,
  setFixtureHeight,
  setLight,
  setQuantity,
  slotRefusal,
  standsOnFloor,
  toFloor,
  updateFixture,
  type CollectionId,
  type Fixture,
  type Placement,
  type Project,
  type SlotRef,
} from "@vm-planner/wall";
import {
  arrangementOf,
  record,
  redo,
  sameArrangement,
  startingArrangement,
  undo,
  withArrangement,
  type EditKind,
} from "./history.ts";
import { cutStep, productsOn } from "./store-step1.ts";
import { firstFreeSlotFor, slotAfterPlacing } from "./step2/dressing.ts";
import { ghostOf, takenBy } from "./step2/draft.ts";
import { withDrawnBox } from "./step2/geometry.ts";
import type {
  Notice,
  Selection,
  WallState,
  WallStoreOptions,
} from "./store-types.ts";

type Set = (
  partial: Partial<WallState> | ((state: WallState) => Partial<WallState>),
) => void;
type Get = () => WallState;

type Step2Actions = Pick<
  WallState,
  | "select"
  | "startDraft"
  | "changeDraft"
  | "cancelDraft"
  | "placeDraft"
  | "moveFixture"
  | "moveFixtureY"
  | "setFixtureHeight"
  | "setFixtureColumns"
  | "setFixtureDepth"
  | "setFixtureFinish"
  | "removeFixture"
  | "chooseCollection"
  | "placeProduct"
  | "setDisplay"
  | "setQuantity"
  | "clearSlot"
  | "moveGarment"
  | "setLight"
  | "setSign"
  | "placeNext"
  | "undo"
  | "redo"
  | "resetArrangement"
>;

/** Whether the product is one of the collection the wall shows now. */
const inActiveCollection = (project: Project, productId: string): boolean =>
  collectionOf(project).products.some(({ id }) => id === productId);

const placedCount = (project: Project): number =>
  project.fixtures.reduce(
    (total, fixture) => total + productsOn(fixture).length,
    0,
  );

const FIRST_SLOT = 0;

/** The placements of `before` that `after` no longer has, counted by product. */
function lostProducts(before: Fixture, after: Fixture): readonly string[] {
  const kept = [...productsOn(after)];
  return productsOn(before).filter((productId) => {
    const at = kept.indexOf(productId);
    if (at === -1) {
      return true;
    }
    kept.splice(at, 1);
    return false;
  });
}

const fixtureOf = (project: Project, id: string): Fixture | undefined =>
  project.fixtures.find((fixture) => fixture.id === id);

const slotOf = (project: Project, ref: SlotRef): Placement | null =>
  fixtureOf(project, ref.fixtureId)?.slots[ref.slotIndex] ?? null;

const sameSelection = (a: Selection | null, b: Selection | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.fixtureId === b.fixtureId &&
    a.slotIndex === b.slotIndex);

/**
 * The selection as far as the project still has it: a fixture that is gone gives `null`, a
 * slot that is gone gives the fixture alone. A valid selection comes back as the same object.
 */
export function resolveSelection(
  project: Project,
  selection: Selection | null,
): Selection | null {
  if (selection === null) {
    return null;
  }
  const fixture = project.fixtures.find(({ id }) => id === selection.fixtureId);
  if (fixture === undefined) {
    return null;
  }
  const { slotIndex } = selection;
  return slotIndex === null || hasSlot(fixture, slotIndex)
    ? selection
    : { fixtureId: fixture.id, slotIndex: null };
}

/**
 * The actions of step 2. Every one asks a model rule for the new project and writes nothing
 * when the rule returns the project it was given. The selection is state, never persisted.
 */
export function createStep2Actions(
  options: WallStoreOptions,
  set: Set,
  get: Get,
): Step2Actions {
  /** While the AI stocks the wall nothing else changes the arrangement; its answer replaces it whole. */
  const locked = (): boolean => get().arrangeActivity.status === "running";

  /**
   * Writes a changed project, or nothing; the step is cut back if the gate closed. The
   * arrangement it replaces goes to the history, `light` edits and `nudge`s one after the
   * other as one.
   */
  const commit = (
    next: Project,
    selection?: Selection | null,
    notice: Notice | null = null,
    kind: EditKind = "edit",
  ): boolean => {
    if (next === get().project || locked()) {
      return false;
    }
    set((state) => ({
      project: next,
      step: cutStep(state.step, next),
      notice,
      history: record(state.history, arrangementOf(state.project), kind),
      ...(selection === undefined ? {} : { selection }),
      // A draft is open only with nothing selected.
      ...(selection === undefined || selection === null ? {} : { draft: null }),
    }));
    return true;
  };

  let refusals = 0;

  /** Shows what a drag-and-drop or a click was refused, and nothing else. */
  const refuse = (notice: Notice): void => {
    if (!locked()) {
      set({ notice });
    }
  };

  /** A refusal of a slot; each one gets its own flash. */
  const refuseSlot = (
    refused: Pick<
      Extract<Notice, { kind: "refused" }>,
      "productId" | "refusal"
    >,
    at: SlotRef,
  ): void => {
    refusals += 1;
    refuse({ kind: "refused", ...refused, at, flash: refusals });
  };

  /** Writes the arrangement an undo or a redo hands back. */
  const travel = (move: typeof undo | typeof redo): void => {
    const { project, history } = get();
    const taken = locked() ? null : move(history, arrangementOf(project));
    if (taken === null) {
      return;
    }
    const next = withArrangement(project, taken.arrangement);
    set((state) => ({
      project: next,
      step: cutStep(state.step, next),
      history: taken.history,
      selection: null,
      notice: null,
    }));
  };

  const select = (selection: Selection | null): void => {
    if (!sameSelection(selection, get().selection)) {
      set({
        selection,
        notice: null,
        ...(selection === null ? {} : { draft: null }),
      });
      return;
    }
    // A refusal changed nothing, so a click on the slot that is already selected ends it too.
    if (get().notice?.kind === "refused") {
      set({ notice: null });
    }
  };

  const place = (
    fixtureId: string,
    slotIndex: number,
    productId: string,
  ): void => {
    if (!inActiveCollection(get().project, productId) || locked()) {
      return;
    }
    const fixture = fixtureOf(get().project, fixtureId);
    // Trousers on a mannequin's top, a top on its bottom: nothing changes, not even the
    // selection, but the notice says why.
    const refusal =
      fixture === undefined
        ? null
        : slotRefusal(fixture.type, slotIndex, productId);
    if (refusal !== null) {
      refuseSlot({ productId, refusal }, { fixtureId, slotIndex });
      return;
    }
    const next = updateFixture(get().project, fixtureId, (f) =>
      placeProduct(f, slotIndex, productId),
    );
    const slot = { fixtureId, slotIndex };
    const replaced =
      fixtureOf(get().project, fixtureId)?.slots[slotIndex] ?? null;
    // The slot is selected even when it already holds the product; a slot that is not
    // there is ignored.
    if (resolveSelection(next, slot) !== slot) {
      return;
    }
    const notice: Notice | null =
      replaced === null || replaced.productId === productId
        ? null
        : { kind: "replaced", added: productId, removed: replaced.productId };
    // The selection moves on to the next empty slot when this placement filled an empty one;
    // a replacement keeps this slot.
    const target = slotAfterPlacing(next.fixtures, slot, replaced === null);
    if (!commit(next, target, notice)) {
      select(target);
    }
  };

  return {
    select,
    startDraft: (type) => {
      const { draft } = get();
      if (locked() || draft?.type === type) {
        return;
      }
      set({
        draft: newDraft(type, draft?.depth, draft?.finish),
        selection: null,
        notice: null,
      });
    },
    changeDraft: (change) => {
      const { draft } = get();
      if (draft !== null) {
        set({ draft: changeDraft(draft, change) });
      }
    },
    cancelDraft: () => {
      if (get().draft !== null) {
        set({ draft: null });
      }
    },
    placeDraft: (at) => {
      const { draft, project } = get();
      if (draft === null || locked()) {
        return;
      }
      const id = options.newId();
      const ghost = ghostOf(project.fixtures, id, draft, at);
      if (takenBy(project.fixtures, ghost) === undefined) {
        commit(placeFixture(project, ghost), {
          fixtureId: id,
          slotIndex: FIRST_SLOT,
        });
      }
    },
    moveFixture: (id, x) => {
      commit(
        updateFixture(get().project, id, (f) => moveFixture(f, x)),
        undefined,
        null,
        "nudge",
      );
    },
    moveFixtureY: (id, y) => {
      commit(
        updateFixture(get().project, id, (f) => {
          const start = withDrawnBox(f);
          const moved = moveFixtureY(start, y);
          return moved === start ? f : moved;
        }),
        undefined,
        null,
        "nudge",
      );
    },
    setFixtureHeight: (id, height) => {
      commit(
        updateFixture(get().project, id, (f) => {
          const start = withDrawnBox(f);
          const resized = setFixtureHeight(start, height);
          return resized === start ? f : resized;
        }),
      );
    },
    setFixtureColumns: (id, columns, anchor) => {
      const before = fixtureOf(get().project, id);
      const next = updateFixture(get().project, id, (f) =>
        setColumns(f, columns, anchor),
      );
      const after = fixtureOf(next, id);
      const lost =
        before === undefined || after === undefined
          ? []
          : lostProducts(before, after);
      commit(
        next,
        { fixtureId: id, slotIndex: null },
        lost.length === 0 ? null : { kind: "removed", productIds: lost },
      );
    },
    setFixtureDepth: (id, depth) => {
      const { fixtures } = get().project;
      commit(
        updateFixture(get().project, id, (f) => {
          const next = setDepth(f, depth);
          // An added rail or shelf that comes forward stands on the floor line, in the same step.
          return f.origin === "added" &&
            f.depth !== depth &&
            !standsOnFloor(f) &&
            standsOnFloor(next)
            ? toFloor(next, floorLine(fixtures))
            : next;
        }),
      );
    },
    setFixtureFinish: (id, finish) => {
      commit(updateFixture(get().project, id, (f) => setFinish(f, finish)));
    },
    removeFixture: (id) => {
      const { selection } = get();
      const before = fixtureOf(get().project, id);
      const lost = before === undefined ? [] : productsOn(before);
      commit(
        removeFixture(get().project, id),
        selection?.fixtureId === id ? null : undefined,
        lost.length === 0
          ? null
          : { kind: "fixtureGone", productIds: lost, cause: "deleted" },
      );
    },
    chooseCollection: (id: CollectionId) => {
      const { project } = get();
      if (locked() || id === collectionOf(project).id) {
        return;
      }
      const emptied = placedCount(project);
      // One step: the brand, every place empty and the proposal gone go back together.
      commit(
        {
          ...project,
          collectionId: id,
          proposal: undefined,
          fixtures: project.fixtures.map((fixture) => ({
            ...fixture,
            slots: fixture.slots.map(() => null),
          })),
        },
        undefined,
        emptied === 0 ? null : { kind: "collection", count: emptied },
      );
    },
    placeProduct: place,
    placeNext: (productId) => {
      if (!inActiveCollection(get().project, productId) || locked()) {
        return;
      }
      const at = firstFreeSlotFor(get().project.fixtures, productId);
      if (at === null) {
        refuse({ kind: "full", productId });
        return;
      }
      place(at.fixtureId, at.slotIndex, productId);
    },
    setDisplay: (fixtureId, slotIndex, display) => {
      commit(
        updateFixture(get().project, fixtureId, (f) =>
          setDisplay(f, slotIndex, display),
        ),
      );
    },
    setQuantity: (fixtureId, slotIndex, quantity) => {
      commit(
        updateFixture(get().project, fixtureId, (f) =>
          setQuantity(f, slotIndex, quantity),
        ),
      );
    },
    clearSlot: (fixtureId, slotIndex) => {
      commit(
        updateFixture(get().project, fixtureId, (f) => clearSlot(f, slotIndex)),
      );
    },
    moveGarment: (from, to) => {
      const { project } = get();
      const next = moveGarment(project, from, to);
      const refused = next === project ? moveRefusal(project, from, to) : null;
      if (refused !== null) {
        // The slot that refuses: the target, or the one the displaced garment would go back to.
        const at =
          slotOf(project, from)?.productId === refused.productId ? to : from;
        refuseSlot(refused, at);
        return;
      }
      const moving = slotOf(project, from);
      const displaced = slotOf(project, to);
      const merge =
        moving === null || displaced === null
          ? null
          : mergeStacks(moving, displaced);
      if (merge !== null && next === project) {
        // The same slot twice, or a missing fixture, is no merge: only a stack with no room is.
        if (
          merge.kind === "full" &&
          !(from.fixtureId === to.fixtureId && from.slotIndex === to.slotIndex)
        ) {
          refuse({ kind: "stackFull" });
        }
        return;
      }
      if (merge?.kind === "merged") {
        commit(next, to, {
          kind: "merged",
          productId: merge.target.productId,
          quantity: merge.target.quantity,
          rest: merge.rest?.quantity ?? 0,
        });
        return;
      }
      // The garment that went to `to`, and the one that was there and went to `from`.
      const garments = [
        { before: slotOf(project, from), after: slotOf(next, to) },
        { before: slotOf(project, to), after: slotOf(next, from) },
      ].flatMap(({ before, after }) =>
        before !== null && after !== null && after.display !== before.display
          ? [{ productId: before.productId, display: after.display }]
          : [],
      );
      commit(
        next,
        to,
        garments.length === 0 ? null : { kind: "adjusted", garments },
      );
    },
    setLight: (change) => {
      commit(setLight(get().project, change), undefined, null, "light");
    },
    setSign: (sign, kind = "edit") => {
      const { project } = get();
      const { sign: now } = project;
      if (
        now !== undefined &&
        now.x === sign.x &&
        now.y === sign.y &&
        now.size === sign.size &&
        now.shown === sign.shown
      ) {
        return;
      }
      commit({ ...project, sign }, undefined, null, kind);
    },
    undo: () => {
      travel(undo);
    },
    redo: () => {
      travel(redo);
    },
    resetArrangement: () => {
      const { project } = get();
      const start = startingArrangement(project);
      // One edit like any other, so one undo brings the whole arrangement back.
      commit(
        sameArrangement(arrangementOf(project), start)
          ? project
          : withArrangement(project, start),
        null,
      );
    },
  };
}
