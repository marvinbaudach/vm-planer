import type { DetectedFixture, Project } from "@vm-planner/wall";
import type { ReactElement } from "react";
import { currentLang, useLang } from "../lang.ts";
import { SMALL_CAPS_LABEL } from "../small-caps.ts";
import { errorMessage } from "../messages.ts";
import type { DetectionActivity } from "../store-types.ts";
import { ErrorLine } from "./ErrorLine.tsx";
import { KeepToggle } from "./KeepToggle.tsx";
import { SECONDARY_BUTTON } from "./buttons.ts";
import { detectedNames } from "./detected-labels.ts";
import { highlightHandlers } from "./highlight.ts";
import { DETECTED_LIST_TEXT } from "./text.ts";

type Props = {
  readonly project: Project;
  readonly detection: DetectionActivity;
  /** The list is locked: the area is cleared or being cleared. */
  readonly locked: boolean;
  /** The entry whose area is highlighted on the photo, or `null`. */
  readonly highlighted: string | null;
  readonly onHighlight: (id: string | null) => void;
  readonly onToggle: (id: string, keep: boolean) => void;
  readonly onRerun: () => void;
};

type EntryProps = {
  readonly entry: DetectedFixture;
  readonly name: string;
  readonly highlighted: boolean;
  readonly onHighlight: (id: string | null) => void;
  readonly onToggle: (id: string, keep: boolean) => void;
};

function Entry({
  entry,
  name,
  highlighted,
  onHighlight,
  onToggle,
}: EntryProps): ReactElement {
  return (
    <div
      data-detected={entry.id}
      data-keep={String(entry.keep)}
      {...highlightHandlers(entry.id, onHighlight)}
      className={`mt-1 flex min-h-11 animate-fade-in items-center gap-2 px-3 py-1 outline outline-1 transition ${highlighted ? "bg-line outline-accent" : "bg-surface outline-transparent"}`}
    >
      <span
        className={`min-w-0 flex-1 ${entry.keep ? "" : "text-muted line-through"}`}
        data-name=""
      >
        {name}
      </span>
      <KeepToggle
        keep={entry.keep}
        label={name}
        onChange={(keep) => {
          onToggle(entry.id, keep);
        }}
      />
    </div>
  );
}

function body(props: Props): ReactElement {
  const { project, detection, onToggle, onRerun } = props;
  const t = DETECTED_LIST_TEXT[currentLang()];
  if (detection.status === "running") {
    return <p className="mt-2 animate-pulse-soft text-muted">{t.detecting}</p>;
  }
  if (detection.status === "failed") {
    return (
      <ErrorLine
        message={errorMessage(detection.code, detection.retryAfterSeconds)}
        onRetry={onRerun}
      />
    );
  }
  if (project.detected.length > 0) {
    const names = detectedNames(project.detected);
    return (
      <>
        {project.detected.map((entry) => (
          <Entry
            key={entry.id}
            entry={entry}
            name={names.get(entry.id)?.name ?? ""}
            highlighted={props.highlighted === entry.id}
            onHighlight={props.onHighlight}
            onToggle={onToggle}
          />
        ))}
        {project.detected.length > 1 && project.clearedPhotoUrl === null ? (
          <div className="mt-1 flex animate-fade-in gap-4 text-xs">
            {(
              [
                [t.keepAll, true],
                [t.removeAll, false],
              ] as const
            ).map(([label, keep]) => (
              <button
                key={label}
                type="button"
                className="text-muted underline underline-offset-2 transition-colors enabled:hover:text-ink enabled:active:text-accent"
                onClick={() => {
                  project.detected.forEach((entry) => {
                    onToggle(entry.id, keep);
                  });
                }}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
      </>
    );
  }
  if (detection.status === "done") {
    return (
      <p className="mt-2 animate-fade-in text-muted">{t.nothingDetected}</p>
    );
  }
  return (
    <div className="mt-2">
      <p className="text-muted">{t.noneDetected}</p>
      {project.clearedPhotoUrl !== null ? null : (
        <button
          type="button"
          onClick={onRerun}
          className={`${SECONDARY_BUTTON} mt-2`}
        >
          {t.detectAgain}
        </button>
      )}
    </div>
  );
}

/** What the heading asks while the choice is open, and what it says once the area is cleared. */
const heading = (project: Project): string => {
  const t = DETECTED_LIST_TEXT[currentLang()];
  return project.clearedPhotoUrl === null ? t.headingOpen : t.headingCleared;
};

const hint = (project: Project): string | null =>
  project.clearedPhotoUrl === null && project.detected.length > 0
    ? DETECTED_LIST_TEXT[currentLang()].keepHint
    : null;

/** The question and one choice per detected entry, or the line that says why there is none. */
export function DetectedList(props: Props): ReactElement | null {
  useLang();
  const note = hint(props.project);
  if (props.project.region === null) {
    return null;
  }
  return (
    <fieldset disabled={props.locked} className="mt-4 min-w-0 border-0 p-0">
      <legend className={SMALL_CAPS_LABEL}>{heading(props.project)}</legend>
      {note === null ? null : <p className="mt-1 text-xs text-muted">{note}</p>}
      {body(props)}
    </fieldset>
  );
}
