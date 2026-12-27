import { isConfirmedEmpty, type Project } from "@vm-planner/wall";
import { useEffect, useRef, type ReactElement } from "react";
import { useLang } from "../lang.ts";
import { clearErrorMessage } from "../messages.ts";
import type { Activity } from "../store-types.ts";
import { ProgressEstimate } from "../ProgressEstimate.tsx";
import { ErrorLine } from "./ErrorLine.tsx";
import { PRIMARY_BUTTON, SECONDARY_BUTTON, toggleButton } from "./buttons.ts";
import { choiceSummary } from "./choice.ts";
import { CLEAR_CONTROLS_TEXT } from "./text.ts";

type Props = {
  readonly project: Project;
  readonly clearing: Activity;
  /** The detection is still running, so the list is not final. */
  readonly detecting: boolean;
  readonly showOriginal: boolean;
  readonly onClear: () => void;
  /** Stops the running clear. */
  readonly onCancel: () => void;
  readonly onConfirmEmpty: () => void;
  readonly onReset: () => void;
  readonly onShowOriginal: (original: boolean) => void;
};

/**
 * The block is pinned to the bottom of the sidebar while it scrolls inside itself (from 960 px),
 * so the actions stay in view whatever the list's length; the negative margins cancel the
 * sidebar's padding, so the list scrolls cleanly under its top border; the sticky offset is
 * -24 px because it counts from inside that padding.
 */
const PINNED =
  "-mx-6 -mb-6 mt-6 flex flex-col gap-3 border-t border-line bg-ground px-6 pb-6 pt-4 min-[960px]:sticky min-[960px]:-bottom-6";

const lineClass = "text-xs leading-[1.4] text-muted";

/** The buttons under the list: clear or confirm, and after that the comparison and the reset. */
export function ClearControls({
  project,
  clearing,
  detecting,
  showOriginal,
  onClear,
  onCancel,
  onConfirmEmpty,
  onReset,
  onShowOriginal,
}: Props): ReactElement {
  const t = CLEAR_CONTROLS_TEXT[useLang()];
  const running = clearing.status === "running";
  const noFrame = project.region === null;
  const blocked = noFrame || running || detecting;
  // «Abbrechen» goes with the run, so the focus goes to the button that is enabled again.
  const startButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  useEffect(() => {
    if (returnFocus.current && !running) {
      returnFocus.current = false;
      startButton.current?.focus();
    }
  }, [running]);

  if (project.clearedPhotoUrl !== null) {
    const empty = isConfirmedEmpty(project);
    return (
      <div className={PINNED}>
        <p className={lineClass}>{empty ? t.acceptedEmpty : t.resetToChange}</p>
        {empty ? null : (
          <div role="group" className="flex">
            <button
              type="button"
              aria-pressed={showOriginal}
              onClick={() => {
                onShowOriginal(true);
              }}
              className={toggleButton(showOriginal)}
            >
              {t.original}
            </button>
            <button
              type="button"
              aria-pressed={!showOriginal}
              onClick={() => {
                onShowOriginal(false);
              }}
              className={toggleButton(!showOriginal)}
            >
              {t.cleared}
            </button>
          </div>
        )}
        <button type="button" onClick={onReset} className={SECONDARY_BUTTON}>
          {t.reset}
        </button>
      </div>
    );
  }

  return (
    <div className={PINNED}>
      {/* Above the button that was pressed: the pinned block is what is always in view. */}
      {clearing.status === "failed" ? (
        <ErrorLine
          className=""
          message={clearErrorMessage(clearing.code, clearing.retryAfterSeconds)}
          onRetry={onClear}
        />
      ) : null}
      <button
        ref={startButton}
        type="button"
        disabled={blocked}
        onClick={onClear}
        // Without a frame this is not the next step yet, so it must not look like one.
        className={noFrame ? SECONDARY_BUTTON : PRIMARY_BUTTON}
      >
        {running ? (
          <span
            aria-hidden="true"
            className="mr-2 inline-block size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent align-[-2px]"
          />
        ) : null}
        {running ? t.clearing : t.clear}
      </button>
      {running ? <ProgressEstimate testId="clear-progress" /> : null}
      {noFrame || detecting ? null : (
        <p className={lineClass}>
          {running
            ? t.takesAMinute
            : choiceSummary(project.detected, project.removeUnlisted)}
        </p>
      )}
      {running ? (
        <button
          type="button"
          onClick={() => {
            returnFocus.current = true;
            onCancel();
          }}
          className={SECONDARY_BUTTON}
        >
          {t.cancel}
        </button>
      ) : null}
      <button
        type="button"
        disabled={blocked}
        onClick={onConfirmEmpty}
        className={SECONDARY_BUTTON}
      >
        {t.alreadyEmpty}
      </button>
    </div>
  );
}
