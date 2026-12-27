import type { Project, Region } from "@vm-planner/wall";
import { isConfirmedEmpty } from "@vm-planner/wall";
import type { ReactElement } from "react";
import type { Activity, DetectionActivity } from "../store-types.ts";
import { useLang } from "../lang.ts";
import { errorMessage } from "../messages.ts";
import { DetectedMarkers } from "./DetectedMarkers.tsx";
import { EmptyStage } from "./EmptyStage.tsx";
import { ErrorLine } from "./ErrorLine.tsx";
import { FileButton } from "./FileButton.tsx";
import { MarkerLegend } from "./MarkerLegend.tsx";
import { PhotoStage } from "./PhotoStage.tsx";
import { SECONDARY_BUTTON } from "./buttons.ts";
import type { FrameStatus } from "./frame-text.ts";
import { FRAME_TEXT, STAGE_TEXT } from "./text.ts";

type Props = {
  readonly project: Project;
  /** The object URL of what the stage shows: the photo, or the cleared photo. */
  readonly imageUrl: string | null;
  readonly photoActivity: Activity;
  /** The photo's failure came from loading the sample: its retry loads the sample again. */
  readonly failedFromSample: boolean;
  readonly detection: DetectionActivity;
  /** The entry whose area is highlighted, or `null`. */
  readonly highlighted: string | null;
  readonly onHighlight: (id: string | null) => void;
  readonly onToggleKeep: (id: string, keep: boolean) => void;
  /** The area is being cleared: the markers are shown, but no longer change the choice. */
  readonly clearing: boolean;
  /** The frame can be changed: nothing is cleared and nothing is clearing. */
  readonly editable: boolean;
  readonly onFile: (file: File) => void;
  /** Loads the sample shop instead of a photo. */
  readonly onSample: () => void;
  /** Reads the stored photo again; the retry of a failed read, which must not open the picker. */
  readonly onRetryRead: () => void;
  readonly onCommitRegion: (region: Region) => void;
};

const frameStatus = (project: Project): FrameStatus => {
  if (project.clearedPhotoUrl === null) {
    return "chosen";
  }
  return isConfirmedEmpty(project) ? "confirmedEmpty" : "cleared";
};

/** The stage of step 1: the empty drop box, or the photo with its frame, and the photo's errors. */
export function Step1Stage({
  project,
  imageUrl,
  photoActivity,
  failedFromSample,
  detection,
  highlighted,
  onHighlight,
  onToggleKeep,
  clearing,
  editable,
  onFile,
  onSample,
  onRetryRead,
  onCommitRegion,
}: Props): ReactElement {
  const lang = useLang();
  const t = STAGE_TEXT[lang];
  const preparing = photoActivity.status === "running";
  // The markers show the choice before clearing; once cleared the removed things are gone.
  const marked =
    project.region !== null &&
    project.clearedPhotoUrl === null &&
    detection.status !== "running" &&
    project.detected.length > 0;
  const failed = photoActivity.status === "failed" ? photoActivity : null;
  // A read failure has its own retry; else a failed sample is loaded again, not replaced by a pick.
  const retry =
    failed?.code === "read" ? onRetryRead : failedFromSample ? onSample : null;
  // Inside the stage, not under it: the photo takes all the height the page has.
  const failure =
    failed === null ? null : (
      <div className="pointer-events-auto mx-auto flex max-w-[640px] flex-col items-center text-center">
        <ErrorLine
          className=""
          message={errorMessage(failed.code, failed.retryAfterSeconds)}
          onRetry={retry ?? undefined}
        />
        {retry !== null ? null : (
          <FileButton
            label={t.retry}
            className={`${SECONDARY_BUTTON} mt-2`}
            onFile={onFile}
          />
        )}
      </div>
    );
  return (
    <div>
      {project.photoUrl === null ? (
        <EmptyStage
          preparing={preparing}
          onFile={onFile}
          onSample={onSample}
          error={failure}
        />
      ) : (
        <>
          <PhotoStage
            imageUrl={imageUrl}
            region={project.region}
            status={frameStatus(project)}
            editable={editable}
            onCommit={onCommitRegion}
            overlay={failure}
            markers={
              marked ? (
                <DetectedMarkers
                  entries={project.detected}
                  locked={clearing}
                  highlighted={highlighted}
                  onHighlight={onHighlight}
                  onToggle={onToggleKeep}
                />
              ) : null
            }
          />
          {editable && project.region !== null ? (
            <p className="mt-2 text-center text-sm text-muted">
              {FRAME_TEXT[lang].shapeHint}
            </p>
          ) : null}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <FileButton
              label={t.chooseAnother}
              className={SECONDARY_BUTTON}
              disabled={preparing}
              onFile={onFile}
            />
            {marked ? (
              <MarkerLegend removeUnlisted={project.removeUnlisted} />
            ) : null}
            {preparing ? (
              <p className="animate-pulse-soft text-muted">{t.preparing}</p>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
