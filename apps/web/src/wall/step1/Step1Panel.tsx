import type { Project } from "@vm-planner/wall";
import type { ReactElement } from "react";
import type { Activity, DetectionActivity } from "../store-types.ts";
import { ClearNotes } from "./ClearNotes.tsx";
import { StepGuide } from "./StepGuide.tsx";
import { choiceLocked } from "./choice.ts";
import { guideFor } from "./guide.ts";
import { ClearControls } from "./ClearControls.tsx";
import { DetectedList } from "./DetectedList.tsx";
import { RemoveUnlistedSwitch } from "./RemoveUnlistedSwitch.tsx";
import { WidthField } from "./WidthField.tsx";

type Props = {
  readonly project: Project;
  /** What the last change cost besides what the user asked for (`noticeText`), if anything. */
  readonly notice: string | null;
  readonly photoActivity: Activity;
  readonly detection: DetectionActivity;
  readonly clearing: Activity;
  readonly showOriginal: boolean;
  readonly highlighted: string | null;
  readonly onHighlight: (id: string | null) => void;
  readonly onToggleKeep: (id: string, keep: boolean) => void;
  readonly onRemoveUnlisted: (value: boolean) => void;
  readonly onRerunDetection: () => void;
  readonly onClear: () => void;
  readonly onCancelClear: () => void;
  readonly onConfirmEmpty: () => void;
  readonly onReset: () => void;
  readonly onShowOriginal: (original: boolean) => void;
  readonly onWidthMeters: (meters: number | undefined) => void;
};

/** What step 1 adds under the sidebar's heading: the guide, the choice and the buttons. */
export function Step1Panel({
  project,
  notice,
  photoActivity,
  detection,
  clearing,
  showOriginal,
  highlighted,
  onHighlight,
  onToggleKeep,
  onRemoveUnlisted,
  onRerunDetection,
  onClear,
  onCancelClear,
  onConfirmEmpty,
  onReset,
  onShowOriginal,
  onWidthMeters,
}: Props): ReactElement {
  const locked = choiceLocked(project, clearing);
  return (
    <>
      <StepGuide
        guide={guideFor({ project, photoActivity, detection, clearing })}
      />
      {/* Always mounted, so a screen reader announces the text when it appears. */}
      <p
        role="status"
        className={notice === null ? "" : "mt-2 text-sm leading-[1.5] text-ink"}
      >
        {notice}
      </p>
      <DetectedList
        project={project}
        detection={detection}
        locked={locked}
        highlighted={highlighted}
        onHighlight={onHighlight}
        onToggle={onToggleKeep}
        onRerun={onRerunDetection}
      />
      <RemoveUnlistedSwitch
        project={project}
        locked={locked}
        onChange={onRemoveUnlisted}
      />
      <ClearNotes project={project} />
      <WidthField
        key={project.id}
        initialMeters={project.regionWidthMeters}
        onChange={onWidthMeters}
      />
      <ClearControls
        project={project}
        clearing={clearing}
        detecting={detection.status === "running"}
        showOriginal={showOriginal}
        onClear={onClear}
        onCancel={onCancelClear}
        onConfirmEmpty={onConfirmEmpty}
        onReset={onReset}
        onShowOriginal={onShowOriginal}
      />
    </>
  );
}
