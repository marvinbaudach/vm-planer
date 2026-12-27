import {
  collectionOf,
  renderKind,
  versionCollectionOf,
  versionSignOf,
  type Figure,
  type Project,
  type RenderVersion,
} from "@vm-planner/wall";
import { canonical } from "./history.ts";

type Rendered = RenderVersion["snapshot"];

/**
 * What a render shows, with the fixtures sorted by id, so that their stored order does not matter.
 * The brand counts through its figure, and only when a mannequin is drawn: a brand switch that
 * changes nothing in the sketch does not make a render stale.
 */
const key = ({ fixtures, light, sign }: Rendered, figure: Figure): string =>
  canonical({
    fixtures: [...fixtures].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    ),
    light,
    sign,
    figure: fixtures.some(({ type }) => type === "mannequin")
      ? figure
      : undefined,
  });

/**
 * The newest version that shows the live arrangement, by its snapshot (fixtures, light, sign, the
 * mannequins' figure), or `undefined`. A version stored without its wordmark (setting it in failed)
 * has no sign in its snapshot: it counts by fixtures, light and figure alone, or «Weiter» would
 * render again on every press.
 */
export function renderedVersion(project: Project): RenderVersion | undefined {
  const { fixtures, light } = project;
  const { figure } = collectionOf(project);
  const signed = key({ fixtures, light, sign: versionSignOf(project) }, figure);
  const plain = key({ fixtures, light }, figure);
  return project.versions.find(
    (version) =>
      key(
        version.snapshot,
        versionCollectionOf(version.snapshot, project).figure,
      ) === (version.plainUrl === undefined ? plain : signed),
  );
}

/**
 * Whether the arrangement can be rendered and no version shows it yet: then «Weiter» in step 2
 * starts the render.
 */
export const unrendered = (project: Project): boolean =>
  renderKind(project) !== null && renderedVersion(project) === undefined;
