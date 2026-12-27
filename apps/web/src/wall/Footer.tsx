import type { ReactElement } from "react";
import { useLang } from "./lang.ts";
import { steps } from "./steps.ts";
import { FOOTER_TEXT } from "./text.ts";
import type { Step } from "./store.ts";

type Props = {
  readonly step: Step;
  /** The next step is open: step 2 needs a cleared photo, step 3 also something to render (a placed product or an added fixture). */
  readonly canNext: boolean;
  /** A line between the buttons, or `null`; a shut «Weiter» says here why. */
  readonly hint?: string | null;
  /** What the next step is called on the button, when it is not the step's own label. */
  readonly nextLabel?: string;
  readonly onBack: () => void;
  readonly onNext: () => void;
};

const HINT_ID = "footer-hint";

const buttonClass = "h-11 rounded-[2px] px-6";

export function Footer({
  step,
  canNext,
  hint = null,
  nextLabel,
  onBack,
  onNext,
}: Props): ReactElement {
  const t = FOOTER_TEXT[useLang()];
  const all = steps();
  const nextStep = all.find((info) => info.step === step + 1);
  return (
    <footer className="flex justify-between border-t border-line px-5 py-3">
      <button
        type="button"
        disabled={step === all[0]?.step}
        onClick={onBack}
        className={`${buttonClass} border border-line-strong bg-transparent text-ink transition enabled:hover:border-accent enabled:hover:bg-ink/5 enabled:active:scale-[0.98] disabled:opacity-40`}
      >
        {t.back}
      </button>
      {/* Always mounted, so a screen reader announces the text when it appears. */}
      <p
        id={HINT_ID}
        role="status"
        className={`self-center text-ink ${hint === null ? "" : "px-4"}`}
      >
        <span key={hint} className="animate-fade-in">
          {hint}
        </span>
      </p>
      {nextStep === undefined ? null : (
        <button
          type="button"
          disabled={!canNext}
          aria-describedby={!canNext && hint !== null ? HINT_ID : undefined}
          onClick={onNext}
          className={`${buttonClass} border transition enabled:active:scale-[0.98] ${canNext ? "border-transparent bg-ink font-semibold text-ground enabled:hover:brightness-90 enabled:hover:shadow-[0_2px_12px_rgb(238_234_227/0.2)]" : "border-line-strong bg-transparent text-muted"}`}
        >
          {t.next(nextLabel ?? nextStep.label)}
        </button>
      )}
    </footer>
  );
}
