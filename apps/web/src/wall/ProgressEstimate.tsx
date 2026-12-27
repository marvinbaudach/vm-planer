import type { ReactElement } from "react";

type Props = {
  readonly testId: string;
  readonly className?: string;
  /** How long the bar takes to slow to a crawl; the CSS default is 90 s. */
  readonly seconds?: number;
};

/**
 * The bar of a model run that answers once, after about a minute. It is an estimate drawn by
 * CSS alone (`render-estimate`): it slows and never fills. Reduced motion hides it, the status
 * text beside it stays.
 */
export function ProgressEstimate({
  testId,
  className,
  seconds,
}: Props): ReactElement {
  return (
    <div
      aria-hidden="true"
      data-testid={testId}
      className={`h-1 overflow-hidden rounded-full bg-line motion-reduce:hidden ${className ?? ""}`}
    >
      <div
        className="h-full origin-left animate-render-estimate rounded-full bg-accent"
        style={
          seconds === undefined
            ? undefined
            : { animationDuration: `${String(seconds)}s` }
        }
      />
    </div>
  );
}
