import {
  collectionOf,
  collectionText,
  MAX_WALL_GUIDELINE_CHARS,
  type Project,
} from "@vm-planner/wall";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { resolveGuideline } from "../guideline.ts";
import { useLang } from "../lang.ts";
import { errorMessage } from "../messages.ts";
import { SMALL_CAPS_LABEL } from "../small-caps.ts";
import { ErrorLine } from "../step1/ErrorLine.tsx";
import { PRIMARY_BUTTON } from "../step1/buttons.ts";
import type { Activity } from "../store-types.ts";
import { Block } from "./Block.tsx";
import { BAR_BUTTON } from "./buttons.ts";
import { GUIDELINE_TEXT } from "./text.ts";

type Props = {
  readonly project: Project;
  /** The user's own text, or `null` for the active collection's example. */
  readonly guideline: string | null;
  readonly activity: Activity;
  readonly onGuideline: (text: string) => void;
  readonly onArrange: () => void;
};

const HEADING_ID = "guideline-heading";
const TEXT_ID = "guideline-text";
const HINT_ID = "guideline-hint";

const hasSlots = (project: Project): boolean =>
  project.fixtures.some((fixture) => fixture.slots.length > 0);

const hasPlacements = (project: Project): boolean =>
  project.fixtures.some((fixture) =>
    fixture.slots.some((slot) => slot !== null),
  );

/**
 * "Markenvorgabe": the guideline to read and change, and the button that lets the AI stock the
 * wall by it. Replacing a stocking that is there asks once, inline, like the header's confirm.
 */
export function GuidelineBlock({
  project,
  guideline,
  activity,
  onGuideline,
  onArrange,
}: Props): ReactElement {
  const lang = useLang();
  const t = GUIDELINE_TEXT[lang];
  const running = activity.status === "running";
  const canArrange = hasSlots(project);
  const occupied = hasPlacements(project);
  const [asking, setAsking] = useState(false);
  const arrangeButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  // The stocking went away, or a run began: the question has no subject any more.
  if (asking && (!occupied || running)) {
    setAsking(false);
  }

  useEffect(() => {
    if (asking) {
      cancelButton.current?.focus();
    } else if (returnFocus.current) {
      returnFocus.current = false;
      arrangeButton.current?.focus();
    }
  }, [asking]);

  const cancel = (): void => {
    returnFocus.current = true;
    setAsking(false);
  };

  const text = resolveGuideline(guideline, project);

  return (
    <Block id={HEADING_ID} title={t.title}>
      <details className="group mt-3">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
          <span
            aria-hidden="true"
            className="inline-block transition-transform group-open:rotate-90"
          >
            ›
          </span>
          {t.read}
        </summary>
        <label htmlFor={TEXT_ID} className={`${SMALL_CAPS_LABEL} mt-1 block`}>
          {t.textLabel}
        </label>
        <textarea
          id={TEXT_ID}
          value={text}
          maxLength={MAX_WALL_GUIDELINE_CHARS}
          rows={12}
          onChange={(event) => {
            onGuideline(event.target.value);
          }}
          className="mt-2 w-full resize-y rounded-[2px] border border-line bg-surface p-2 text-[13px] leading-[1.5] text-ink"
        />
        {guideline === null ? null : (
          <button
            type="button"
            onClick={() => {
              onGuideline(
                collectionText(collectionOf(project), lang).guideline,
              );
            }}
            className={`${BAR_BUTTON} mt-2`}
          >
            {t.reset}
          </button>
        )}
      </details>
      {activity.status === "failed" ? (
        <ErrorLine
          message={errorMessage(activity.code, activity.retryAfterSeconds)}
          onRetry={onArrange}
        />
      ) : null}
      {asking ? (
        <div
          role="group"
          aria-label={t.replaceQuestion}
          className="mt-3 flex animate-settle-in flex-wrap items-center gap-3"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              // Handled here: the window's Escape (leave the selection) leaves it alone.
              event.preventDefault();
              cancel();
            }
          }}
        >
          <span>{t.replaceQuestion}</span>
          <button
            type="button"
            className={`${BAR_BUTTON} font-semibold`}
            onClick={() => {
              setAsking(false);
              onArrange();
            }}
          >
            {t.replace}
          </button>
          <button
            ref={cancelButton}
            type="button"
            className={BAR_BUTTON}
            onClick={cancel}
          >
            {t.cancel}
          </button>
        </div>
      ) : (
        <button
          ref={arrangeButton}
          type="button"
          disabled={running || !canArrange}
          aria-describedby={canArrange ? undefined : HINT_ID}
          onClick={() => {
            if (occupied) {
              setAsking(true);
            } else {
              onArrange();
            }
          }}
          className={`${PRIMARY_BUTTON} mt-3 w-full`}
        >
          {running ? t.running : t.arrange}
        </button>
      )}
      {canArrange ? null : (
        <p id={HINT_ID} className="mt-2 text-xs text-muted">
          {t.needFixture}
        </p>
      )}
    </Block>
  );
}
