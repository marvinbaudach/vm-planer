import type {
  AddableFixtureType,
  CollectionId,
  ColumnAnchor,
  DetectedFixture,
  Depth,
  Display,
  DraftChange,
  Finish,
  FixtureDraft,
  Light,
  Project,
  Region,
  SlotRef,
  SlotRefusal,
  Sign,
} from "@vm-planner/wall";
import { z } from "zod";
import type { StateStorage } from "zustand/middleware";
import type { WallApi } from "./api.ts";
import type { ImageStore } from "./images/image-store.ts";
import type { BrandPicture } from "./step3/brand-picture.ts";
import type { PrepareRender } from "./step3/render-inputs.ts";
import type { EditKind, History } from "./history.ts";
import type { Sample } from "./sample.ts";
import type { Point } from "./step2/draft.ts";
import type { WallErrorCode } from "./messages.ts";

export const StepSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type Step = z.infer<typeof StepSchema>;

/** The most characters of the render hint; the same limit the server takes for a note. */
export const MAX_RENDER_NOTE_CHARS = 300;

export type Failure = {
  readonly status: "failed";
  readonly code: WallErrorCode;
  readonly retryAfterSeconds?: number;
};

/** Where one call of step 1 stands. Not persisted: after a reload every activity is idle. */
export type Activity =
  { readonly status: "idle" } | { readonly status: "running" } | Failure;

/** Detection also knows `done`: it ran and its answer is stored, however short the list. */
export type DetectionActivity = Activity | { readonly status: "done" };

/** What the user has picked in the sketch: a fixture, or one slot of it. Not persisted. */
export type Selection = {
  readonly fixtureId: string;
  readonly slotIndex: number | null;
};

/** What a step-2 action took off the sketch besides what the user asked for. Not persisted. */
export type Notice =
  | {
      readonly kind: "replaced";
      readonly added: string;
      readonly removed: string;
    }
  | { readonly kind: "removed"; readonly productIds: readonly string[] }
  /**
   * A fixture went with the pieces on it: deleted in step 2, set to «Entfernen» in step 1, or
   * dropped by a new frame or a new detection.
   */
  | {
      readonly kind: "fixtureGone";
      readonly productIds: readonly string[];
      readonly cause: "deleted" | "unkept" | "frame" | "redetected";
    }
  /**
   * A garment moved to a slot that does not take its display: it got the slot's first one. In a
   * swap, the garment that went the other way can be one of them too.
   */
  | {
      readonly kind: "adjusted";
      readonly garments: readonly {
        readonly productId: string;
        readonly display: Display;
      }[];
    }
  /** A drop or a click that a slot does not take (`slotRefusal`): nothing changed. */
  | {
      readonly kind: "refused";
      readonly productId: string;
      readonly refusal: SlotRefusal;
      /** The slot that refused: it flashes. */
      readonly at: SlotRef;
      /** A new number for every refusal, so the flash starts again when the same one repeats. */
      readonly flash: number;
    }
  /**
   * A stack was dropped on a stack of the same product (`mergeStacks`): the target now holds
   * `quantity` pieces and `rest` stayed in the source (0 when it was emptied).
   */
  | {
      readonly kind: "merged";
      readonly productId: string;
      readonly quantity: number;
      readonly rest: number;
    }
  /** A stack was dropped on a stack of the same product that has no room for it: nothing changed. */
  | { readonly kind: "stackFull" }
  /** A click on a product found no empty slot that takes it. */
  | { readonly kind: "full"; readonly productId: string }
  /** The AI stocked the wall by the guideline; `count` slots are occupied. */
  | { readonly kind: "arranged"; readonly count: number }
  /** A new brand emptied `count` occupied places (never sent for 0). */
  | { readonly kind: "collection"; readonly count: number };

export type WallState = {
  readonly step: Step;
  readonly project: Project;
  readonly photoActivity: Activity;
  /** The photo's failure came from loading the sample, so its retry loads the sample again. Not persisted. */
  readonly photoFailedFromSample: boolean;
  readonly detectionActivity: DetectionActivity;
  readonly clearingActivity: Activity;
  /** The render of step 3: one at a time, not persisted. */
  readonly renderActivity: Activity;
  /** The check of a render against its plan: one at a time, not persisted. */
  readonly checkActivity: Activity;
  /** The version the check runs for, or failed for; `null` when idle. Not persisted. */
  readonly checkingVersionId: string | null;
  /** The promo clip of step 3: one at a time, independent of the render, not persisted. */
  readonly videoActivity: Activity;
  /** The hint for the render, «Hinweis fürs Rendering»: held here only, not persisted. */
  readonly renderNote: string;
  /**
   * The brand guideline the user wrote: the label's, not the wall's, so «Neu beginnen» keeps it.
   * `null` is the active collection's example (read it through `resolveGuideline`). Persisted.
   */
  readonly guideline: string | null;
  /** The stocking by the guideline: one at a time, not persisted. */
  readonly arrangeActivity: Activity;
  /** The version step 3 shows; `null` is the newest. Not persisted. */
  readonly shownVersionId: string | null;
  /** The version that has just landed and whose reveal has not played yet. Not persisted. */
  readonly revealVersionId: string | null;
  /** The render has failed and step 3 has not been shown since; the header's pill is for this. Not persisted. */
  readonly failureUnseen: boolean;
  /** Raw; read it through `resolveSelection`, the fixture may be gone. */
  readonly selection: Selection | null;
  /**
   * The fixture the user is setting up before it stands in the project: open only with nothing
   * selected, and closed by a selection, leaving step 2, a fresh start and the AI's stocking.
   * Not persisted, not in the history.
   */
  readonly draft: FixtureDraft | null;
  /** Set by the action that cost a placement; the next change or selection clears it. */
  readonly notice: Notice | null;
  /** What undo and redo take: the arrangement only. Not persisted. */
  readonly history: History;
  /** Counts the answers of the arrange run that landed; the picture fades in once for each. Not persisted. */
  readonly arrangeLandings: number;
  readonly goToStep: (step: Step) => void;
  readonly next: () => void;
  readonly back: () => void;
  readonly choosePhoto: (file: File) => Promise<void>;
  /** Starts a prepared project from the sample shop and lands in step 2; no model is called. */
  readonly loadSample: () => Promise<void>;
  readonly commitRegion: (region: Region) => Promise<void>;
  readonly runDetection: () => Promise<void>;
  readonly toggleKeep: (id: DetectedFixture["id"], keep: boolean) => void;
  /** Locked once the area is cleared or being cleared, like `toggleKeep`. */
  readonly setRemoveUnlisted: (value: boolean) => void;
  readonly clearRegion: () => Promise<void>;
  /** Stops the running clear; nothing is kept and no error is shown. */
  readonly cancelClear: () => void;
  readonly confirmEmpty: () => void;
  readonly resetCleared: () => void;
  /** Discards the project and its photos and returns to an empty step 1. */
  readonly startOver: () => void;
  readonly setWidthMeters: (value: number | undefined) => void;
  /** The image store holds no blob for this photo key: start a fresh project. */
  readonly photoMissing: (key: string) => void;
  /** The image store holds no blob for this cleared-photo key: reset it. */
  readonly clearedMissing: (key: string) => void;
  /**
   * Renders the arrangement; the result becomes the newest version. One at a time. With
   * `correct` it renders the snapshot of that version again, with the `fix` sentences of its
   * check as corrections; without findings it does nothing.
   */
  readonly render: (options?: { readonly correct: string }) => Promise<void>;
  /** Compares the version's picture with its plan; the answer goes on the version. One at a time. */
  readonly checkVersion: (versionId: string) => Promise<void>;
  /** Stops the running render; nothing is kept. */
  readonly cancelRender: () => void;
  /** Cut to `MAX_RENDER_NOTE_CHARS`. */
  readonly setRenderNote: (text: string) => void;
  /**
   * Makes the rendered setup of this version the project's photo (`adoptSetupRender`) and goes to
   * step 2. The version's image is copied; the old photos and every version go. Cannot be undone.
   */
  readonly adoptSetup: (versionId: string) => Promise<void>;
  /** Makes the promo clip of this version, which has none yet; the key goes on the version. */
  readonly makeVideo: (versionId: string) => Promise<void>;
  /** Stops the running promo video; nothing is kept. */
  readonly cancelVideo: () => void;
  readonly showVersion: (id: string) => void;
  /** The reveal of the new version is over (or skipped): clears the mark. */
  readonly revealDone: () => void;
  /** The image store holds no blob for the version with this key: drop the version. */
  readonly versionMissing: (key: string) => void;
  /** Cut to `MAX_WALL_GUIDELINE_CHARS`; the active example's own text is stored as `null`. */
  readonly setGuideline: (text: string) => void;
  /** Replaces the whole stocking with the AI's, by the guideline. One at a time. */
  readonly arrange: () => Promise<void>;
  readonly select: (selection: Selection | null) => void;
  /**
   * Opens a draft of the type, or switches the open one to it, keeping its depth and, where the
   * type can carry one, its finish; the pressed
   * type again changes nothing. Clears the selection.
   */
  readonly startDraft: (type: AddableFixtureType) => void;
  /** Changes the open draft's columns, depth, height or finish; nothing without a draft. */
  readonly changeDraft: (change: DraftChange) => void;
  readonly cancelDraft: () => void;
  /**
   * Places the draft's ghost, at `at` (a place in the region box) or at its start place, unless
   * a fixture of the same depth holds the place. One undo step; selects the new fixture's first
   * slot and closes the draft.
   */
  readonly placeDraft: (at?: Point) => void;
  readonly moveFixture: (id: string, x: number) => void;
  /** Moves the fixture's sketch box up or down; the box starts as today's when it has none. */
  readonly moveFixtureY: (id: string, y: number) => void;
  /** Sets the height of the fixture's sketch box, its bottom edge kept. */
  readonly setFixtureHeight: (id: string, height: number) => void;
  /** The width follows the column count; the fixture alone is selected afterwards. */
  readonly setFixtureColumns: (
    id: string,
    columns: number,
    anchor: ColumnAnchor,
  ) => void;
  readonly setFixtureDepth: (id: string, depth: Depth) => void;
  /** Sets the finish of an added rail, table or shelf; `null` takes it away. One undo step. */
  readonly setFixtureFinish: (id: string, finish: Finish | null) => void;
  readonly removeFixture: (id: string) => void;
  /**
   * Switches the wall to another collection: every slot empty, no proposal, one undo step, and
   * a notice when places were emptied. Nothing for the active one or while the AI stocks.
   */
  readonly chooseCollection: (id: CollectionId) => void;
  /** A product that is not in the active collection is ignored; selects the slot. */
  readonly placeProduct: (
    fixtureId: string,
    slotIndex: number,
    productId: string,
  ) => void;
  readonly setDisplay: (
    fixtureId: string,
    slotIndex: number,
    display: Display,
  ) => void;
  readonly setQuantity: (
    fixtureId: string,
    slotIndex: number,
    quantity: number,
  ) => void;
  readonly clearSlot: (fixtureId: string, slotIndex: number) => void;
  /** Moves a garment from slot to slot; an occupied target swaps with it. */
  readonly moveGarment: (from: SlotRef, to: SlotRef) => void;
  readonly setLight: (change: Partial<Light>) => void;
  /** Writes the sign (a move, a size, shown or hidden) as one undo step, `nudge`s as one. */
  readonly setSign: (sign: Sign, kind?: EditKind) => void;
  /** Places the product on the first empty slot that takes it; says so when there is none. */
  readonly placeNext: (productId: string) => void;
  /** One step back in the arrangement; nothing when there is none. */
  readonly undo: () => void;
  readonly redo: () => void;
  /**
   * Back to what step 2 starts with: the kept detected fixtures empty, the default light, no
   * proposal. One undoable edit; nothing when it is already so. Photo, frame and renders stay.
   */
  readonly resetArrangement: () => void;
  /** Stops the running arrange; the wall stays as it was. */
  readonly cancelArrange: () => void;
};

export type WallStoreOptions = {
  /** A thunk, so the store never touches `sessionStorage` before it is built. */
  readonly storage: () => StateStorage;
  readonly newId: () => string;
  readonly api: WallApi;
  readonly images: ImageStore;
  /** Draws the sketch and fetches the reference photos of a render. */
  readonly prepareRender: PrepareRender;
  /** Sets the brand's wordmark into a landed render. */
  readonly brandPicture: BrandPicture;
  /**
   * How long a changed region waits before it is sent to detection. Every detection is a paid
   * model call, so a frame adjusted corner by corner costs one call, not one per drag.
   * Missing means no wait.
   */
  readonly detectDelayMs?: number;
  /** Fetches the sample shop; missing means the page's own (`loadBrowserSample`). */
  readonly loadSample?: () => Promise<Sample>;
};

export const IDLE: Activity = { status: "idle" };
