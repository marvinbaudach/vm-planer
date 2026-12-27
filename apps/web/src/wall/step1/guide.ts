import { isConfirmedEmpty, type Project } from "@vm-planner/wall";
import { currentLang } from "../lang.ts";
import type { Activity, DetectionActivity } from "../store-types.ts";
import { GUIDE_TEXT } from "./text-guide.ts";

export type GuideStepId = "photo" | "frame" | "choice" | "clear";
export type GuideStatus = "done" | "current" | "later";

export type GuideStep = {
  readonly id: GuideStepId;
  readonly label: string;
  readonly status: GuideStatus;
};

export type Guide = {
  readonly steps: readonly GuideStep[];
  /** The one sentence for the current step (or the closing sentence once everything is done). */
  readonly instruction: string;
};

export type GuideInput = {
  readonly project: Project;
  readonly photoActivity: Activity;
  readonly detection: DetectionActivity;
  readonly clearing: Activity;
};

const ORDER: readonly GuideStepId[] = ["photo", "frame", "choice", "clear"];

/** The step the user is on, or `null` once everything is done. */
function currentStep(input: GuideInput): GuideStepId | null {
  const { project, detection, clearing } = input;
  if (project.photoUrl === null) {
    return "photo";
  }
  if (project.region === null) {
    return "frame";
  }
  if (project.clearedPhotoUrl !== null) {
    return null;
  }
  if (clearing.status === "running" || clearing.status === "failed") {
    return "clear";
  }
  const choosing =
    detection.status === "running" ||
    detection.status === "failed" ||
    project.detected.length > 0;
  return choosing ? "choice" : "clear";
}

function instructionFor(step: GuideStepId | null, input: GuideInput): string {
  const { project, photoActivity, detection, clearing } = input;
  const t = GUIDE_TEXT[currentLang()];
  switch (step) {
    case "photo":
      return photoActivity.status === "running" ? t.preparing : t.choosePhoto;
    case "frame":
      return t.drawFrame;
    case "choice":
      if (detection.status === "running") {
        return t.detecting;
      }
      return detection.status === "failed" ? t.detectionFailed : t.chooseEach;
    case "clear":
      if (clearing.status === "running") {
        return t.clearing;
      }
      if (clearing.status === "failed") {
        return t.clearingFailed;
      }
      // Idle with an empty list is a project loaded from storage: whether anything was ever
      // detected is not kept, so it must not be told as "nothing there".
      return detection.status === "idle"
        ? t.notDetected(project.removeUnlisted)
        : t.nothingDetected(project.removeUnlisted);
    case null:
      return isConfirmedEmpty(project) ? t.acceptedEmpty : t.cleared;
  }
}

/** Where the user is in step 1, derived from the state alone: done, current and later steps. */
export function guideFor(input: GuideInput): Guide {
  const current = currentStep(input);
  const currentIndex = current === null ? ORDER.length : ORDER.indexOf(current);
  return {
    steps: ORDER.map((id, index) => ({
      id,
      label: GUIDE_TEXT[currentLang()].labels[id],
      status:
        index < currentIndex
          ? "done"
          : index === currentIndex
            ? "current"
            : "later",
    })),
    instruction: instructionFor(current, input),
  };
}
