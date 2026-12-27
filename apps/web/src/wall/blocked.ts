import { renderKind, type Project } from "@vm-planner/wall";
import { currentLang } from "./lang.ts";
import { BLOCKED_TEXT } from "./text.ts";
import type { Step } from "./store-types.ts";

/**
 * Why «Weiter» is shut on this step (`maxReachableStep`), in the first thing the user can still
 * do about it; `null` when the next step is open, or there is none.
 */
export function blockedReason(project: Project, step: Step): string | null {
  const t = BLOCKED_TEXT[currentLang()];
  if (step === 1) {
    if (project.photoUrl === null) {
      return t.choosePhoto;
    }
    if (project.region === null) {
      return t.markArea;
    }
    return project.clearedPhotoUrl === null ? t.clearArea : null;
  }
  return step === 2 && renderKind(project) === null ? t.addFixture : null;
}
