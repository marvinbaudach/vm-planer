import type { ReactElement } from "react";
import { useLang } from "./lang.ts";
import { steps } from "./steps.ts";
import { STEP_BAR_TEXT } from "./text.ts";
import type { Step } from "./store.ts";

type Props = {
  readonly current: Step;
  /** The furthest step the project allows; buttons beyond it are disabled. */
  readonly reachable: number;
  readonly onSelect: (step: Step) => void;
};

export function StepBar({ current, reachable, onSelect }: Props): ReactElement {
  const t = STEP_BAR_TEXT[useLang()];
  return (
    <nav aria-label={t.steps} className="flex-auto">
      <ol className="flex flex-wrap gap-x-6 min-[1180px]:justify-center">
        {steps().map(({ step, label }) => {
          const isCurrent = step === current;
          return (
            <li key={step}>
              <button
                type="button"
                aria-current={isCurrent ? "step" : undefined}
                disabled={step > reachable}
                onClick={() => {
                  onSelect(step);
                }}
                className={`group flex min-h-9 items-center gap-2 transition enabled:active:scale-[0.98] disabled:opacity-40 ${isCurrent ? "font-semibold text-ink" : "text-muted enabled:hover:text-ink"}`}
              >
                <span
                  aria-hidden="true"
                  className={`grid size-[26px] place-items-center rounded-full border transition ${isCurrent ? "border-accent bg-accent text-ground" : "border-line-strong group-enabled:group-hover:border-accent"}`}
                >
                  {step}
                </span>
                {label}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
