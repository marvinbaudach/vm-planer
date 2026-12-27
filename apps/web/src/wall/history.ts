import { DEFAULT_LIGHT, adoptDetected, type Project } from "@vm-planner/wall";

/**
 * What undo takes back: the arrangement and the brand it stocks from, never the photo, the
 * frame, the detection or the renders.
 */
export type Arrangement = Pick<
  Project,
  "fixtures" | "light" | "proposal" | "collectionId" | "sign"
>;

/** `light` edits and `nudge`s that follow one another are one step each; every other edit is its own. */
export type EditKind = "edit" | "light" | "nudge";

/** Not persisted. `past` has the oldest entry first, `future` the next redo first. */
export type History = {
  readonly past: readonly Arrangement[];
  readonly future: readonly Arrangement[];
  /** The kind of the last recorded edit; `null` after an undo, a redo or a reset. */
  readonly lastKind: EditKind | null;
};

export const EMPTY_HISTORY: History = {
  past: [],
  future: [],
  lastKind: null,
};

export const HISTORY_LIMIT = 50;

export const arrangementOf = ({
  fixtures,
  light,
  proposal,
  collectionId,
  sign,
}: Project): Arrangement => ({ fixtures, light, proposal, collectionId, sign });

/** The project with another arrangement; everything else of it stays. */
export const withArrangement = (
  project: Project,
  { fixtures, light, proposal, collectionId, sign }: Arrangement,
): Project => ({ ...project, fixtures, light, proposal, collectionId, sign });

/**
 * What step 2 starts with: the kept detected fixtures as leaving step 1 adopts them (empty, at
 * their detected place), the default light and no proposal; the brand stays. A loaded sample's
 * added fixtures follow them, empty, as the sample put them.
 */
export function startingArrangement(project: Project): Arrangement {
  const { fixtures } = adoptDetected({ ...project, fixtures: [] });
  return {
    fixtures: [...fixtures, ...(project.sampleAdded ?? [])],
    light: { ...DEFAULT_LIGHT },
    proposal: undefined,
    collectionId: project.collectionId,
    sign: project.sign,
  };
}

/** Plain data as JSON with the keys sorted, so that the key order of an object does not matter. */
export const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    typeof item !== "object" || item === null || Array.isArray(item)
      ? item
      : Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => a.localeCompare(b)),
        ),
  );

/** The arrangement with its fixtures sorted by id; a copy, the stored order stays. */
const byFixtureId = (arrangement: Arrangement): Arrangement => ({
  ...arrangement,
  fixtures: [...arrangement.fixtures].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  ),
});

/**
 * Whether two arrangements hold the same data, whatever the order of their fixtures (adopting a
 * detected entry again appends it); an absent proposal equals an undefined one.
 */
export const sameArrangement = (a: Arrangement, b: Arrangement): boolean =>
  canonical(byFixtureId(a)) === canonical(byFixtureId(b));

/** Notes the arrangement an edit replaces. A new edit ends the redo line. */
export function record(
  history: History,
  before: Arrangement,
  kind: EditKind,
): History {
  if (kind !== "edit" && history.lastKind === kind) {
    return history;
  }
  return {
    past: [...history.past, before].slice(-HISTORY_LIMIT),
    future: [],
    lastKind: kind,
  };
}

/** What an undo or a redo hands back: the arrangement to show and the history that goes with it. */
export type HistoryMove = {
  readonly history: History;
  readonly arrangement: Arrangement;
};

/** One step back from `current`, or `null` when there is nothing to take back. */
export function undo(
  history: History,
  current: Arrangement,
): HistoryMove | null {
  const arrangement = history.past.at(-1);
  if (arrangement === undefined) {
    return null;
  }
  return {
    arrangement,
    history: {
      past: history.past.slice(0, -1),
      future: [current, ...history.future],
      lastKind: null,
    },
  };
}

/** One step forward from `current`, or `null` when there is nothing to take again. */
export function redo(
  history: History,
  current: Arrangement,
): HistoryMove | null {
  const [arrangement, ...future] = history.future;
  if (arrangement === undefined) {
    return null;
  }
  return {
    arrangement,
    history: {
      past: [...history.past, current].slice(-HISTORY_LIMIT),
      future,
      lastKind: null,
    },
  };
}
