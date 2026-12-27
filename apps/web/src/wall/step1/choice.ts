import type { DetectedFixture, Project } from "@vm-planner/wall";
import { currentLang } from "../lang.ts";
import type { Activity } from "../store-types.ts";
import { CHOICE_TEXT } from "./text-guide.ts";

/**
 * The choice (the frame, the list, the switch) is locked once the area is cleared or being
 * cleared: the next change is a reset.
 */
export const choiceLocked = (project: Project, clearing: Activity): boolean =>
  project.clearedPhotoUrl !== null || clearing.status === "running";

type ChoiceCounts = { readonly kept: number; readonly removed: number };

function choiceCounts(entries: readonly DetectedFixture[]): ChoiceCounts {
  const kept = entries.filter((entry) => entry.keep).length;
  return { kept, removed: entries.length - kept };
}

/**
 * The one line over the pinned buttons: what clearing will do with the current choice. By default
 * only the merchandise and the fixtures set to «Entfernen» go; with `removeUnlisted` everything
 * else in the frame goes as well.
 */
export function choiceSummary(
  entries: readonly DetectedFixture[],
  removeUnlisted = false,
): string {
  const t = CHOICE_TEXT[currentLang()];
  const { kept, removed } = choiceCounts(entries);
  if (removeUnlisted) {
    if (entries.length === 0) {
      return t.everythingInFrame;
    }
    if (kept === 0) {
      return t.everythingGone(removed);
    }
    return removed === 0
      ? t.staysAndEverything(t.stays(kept))
      : t.staysRemovedAndEverything(t.stays(kept), removed);
  }
  if (entries.length === 0) {
    return t.onlyProducts;
  }
  if (removed === 0) {
    return t.onlyProductsAllStay(kept);
  }
  const gone = t.productsAndFixtures(kept, removed);
  return kept === 0 ? `${gone}.` : `${gone}, ${t.stays(kept)}.`;
}
