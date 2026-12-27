import { currentLang } from "./lang.ts";
import type { Step } from "./store.ts";

export type StepInfo = {
  readonly step: Step;
  /** Label in the step bar and heading of the sidebar. */
  readonly label: string;
  /** Intro text under the heading; steps 1 and 2 have none: their sidebars guide by themselves. */
  readonly intro: string | null;
  readonly stageEmpty: string;
};

const stepsDe: readonly StepInfo[] = [
  {
    step: 1,
    label: "Foto vorbereiten",
    intro: null,
    stageEmpty: "Noch kein Foto.",
  },
  {
    step: 2,
    label: "Aufbau",
    intro: null,
    stageEmpty: "Noch kein Foto. Der Aufbau entsteht über dem geleerten Foto.",
  },
  {
    step: 3,
    label: "Rendern",
    intro:
      "Die Skizze wird mit ihren Positionen in den geleerten Bereich gesetzt und fotorealistisch gerendert.",
    stageEmpty: "Noch kein Render.",
  },
];

const stepsEn: typeof stepsDe = [
  {
    step: 1,
    label: "Prepare the photo",
    intro: null,
    stageEmpty: "No photo yet.",
  },
  {
    step: 2,
    label: "Layout",
    intro: null,
    stageEmpty: "No photo yet. The layout is built over the cleared photo.",
  },
  {
    step: 3,
    label: "Render",
    intro:
      "The sketch is placed in the cleared area with its positions and rendered photorealistically.",
    stageEmpty: "No render yet.",
  },
];

export const STEPS_TEXT = { de: stepsDe, en: stepsEn };

/** The three steps in the page's language. */
export const steps = (): readonly StepInfo[] => STEPS_TEXT[currentLang()];

export function stepInfo(step: Step): StepInfo {
  const info = steps().find((candidate) => candidate.step === step);
  if (info === undefined) {
    throw new Error(`Unknown step ${String(step)}`);
  }
  return info;
}
