import type { ReactElement } from "react";
import type { Guide, GuideStatus } from "./guide.ts";

type Props = { readonly guide: Guide };

const STATUS_CLASS: Readonly<Record<GuideStatus, string>> = {
  done: "border-transparent text-muted",
  current: "border-accent font-semibold text-ink",
  later: "border-transparent text-muted opacity-70",
};

/**
 * Four sub-steps in one row and the one sentence for the current one. The numbers are plain
 * text, not circles, so they are not mistaken for the step bar's.
 */
export function StepGuide({ guide }: Props): ReactElement {
  return (
    <div className="mt-3">
      <ol className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {guide.steps.map((step, index) => (
          <li
            key={step.id}
            data-guide={step.id}
            data-status={step.status}
            aria-current={step.status === "current" ? "step" : undefined}
            className={`border-b-2 pb-0.5 transition ${STATUS_CLASS[step.status]}`}
          >
            {step.status === "done" ? "✓" : String(index + 1)} {step.label}
          </li>
        ))}
      </ol>
      <p
        role="status"
        className="mt-2 leading-[1.5] text-ink"
        data-guide-instruction=""
      >
        <span key={guide.instruction} className="animate-fade-in">
          {guide.instruction}
        </span>
      </p>
    </div>
  );
}
