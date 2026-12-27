import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { SECONDARY_BUTTON } from "./buttons.ts";
import { STAGE_TEXT } from "./text.ts";

type Props = {
  readonly message: string;
  /** The "Nochmal versuchen" button; a caller with its own retry passes its own element. */
  readonly onRetry?: () => void;
  /** The spacing around the line; the default leaves a gap above it. */
  readonly className?: string;
};

/** One error line with its retry button; it is marked as an error and settles in. */
export function ErrorLine({
  message,
  onRetry,
  className = "mt-3",
}: Props): ReactElement {
  const t = STAGE_TEXT[useLang()];
  return (
    <div
      role="alert"
      className={`${className} animate-settle-in border-l-2 border-danger bg-danger/10 py-2 pl-3 pr-2 text-left`}
    >
      <p>
        <span aria-hidden="true" className="mr-2 font-semibold text-danger">
          !
        </span>
        {message}
      </p>
      {onRetry === undefined ? null : (
        <button
          type="button"
          onClick={onRetry}
          className={`${SECONDARY_BUTTON} mt-2`}
        >
          {t.retry}
        </button>
      )}
    </div>
  );
}
