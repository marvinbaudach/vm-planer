import {
  isSetupVersion,
  renderKind,
  versionCollectionOf,
  type Project,
} from "@vm-planner/wall";
import { useEffect, useRef, useState, type ReactElement } from "react";
import type { ImageStore } from "../images/image-store.ts";
import { useLang } from "../lang.ts";
import { renderErrorMessage, videoErrorMessage } from "../messages.ts";
import { ProgressEstimate } from "../ProgressEstimate.tsx";
import { SMALL_CAPS_LABEL } from "../small-caps.ts";
import { ErrorLine } from "../step1/ErrorLine.tsx";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "../step1/buttons.ts";
import { Block } from "../step2/Block.tsx";
import type { Activity } from "../store-types.ts";
import { AdoptSetup } from "./AdoptSetup.tsx";
import { CheckBlock } from "./CheckBlock.tsx";
import { GuideOverlay } from "./GuideOverlay.tsx";
import { RenderNote } from "./RenderNote.tsx";
import { arrangementText, lightText } from "./summary.ts";
import { PANEL_TEXT } from "./text.ts";
import { VersionList } from "./VersionList.tsx";
import { VideoOverlay } from "./VideoOverlay.tsx";

type Props = {
  readonly project: Project;
  readonly rendering: Activity;
  /** The promo video's run: one at a time, independent of the render. */
  readonly videoing: Activity;
  /** Where the overlay reads the shown version's clip from. */
  readonly images: ImageStore;
  /** The version on show; `null` when there is none. */
  readonly shownId: string | null;
  /** The shown version's render and the cleared photo as object URLs; `null` while they load. */
  readonly renderUrl: string | null;
  readonly clearedUrl: string | null;
  /** The cleared photo has no key, or its blob is gone or cannot be read: it will not arrive. */
  readonly clearedFailed: boolean;
  /** The check's run and the version it belongs to. */
  readonly checking: Activity;
  readonly checkingId: string | null;
  /** The render hint, «Hinweis fürs Rendering». */
  readonly note: string;
  readonly onNote: (text: string) => void;
  readonly onRender: () => void;
  readonly onCheck: (versionId: string) => void;
  readonly onRenderCorrected: (versionId: string) => void;
  readonly onCancel: () => void;
  readonly onMakeVideo: (versionId: string) => void;
  readonly onCancelVideo: () => void;
  readonly onShowVersion: (id: string) => void;
  /** Makes the shown setup render the project's photo. */
  readonly onAdopt: (versionId: string) => void;
};

const SUMMARY_ID = "arrangement-heading";

/** About how long the promo clip takes (measured 247 s); the bar slows to a crawl by then. */
const VIDEO_SECONDS = 250;

/** What step 3 adds under the sidebar's heading: the arrangement, the render button, the versions. */
export function Step3Panel({
  project,
  rendering,
  videoing,
  checking,
  checkingId,
  images,
  shownId,
  renderUrl,
  clearedUrl,
  clearedFailed,
  note,
  onNote,
  onRender,
  onCheck,
  onRenderCorrected,
  onCancel,
  onMakeVideo,
  onCancelVideo,
  onShowVersion,
  onAdopt,
}: Props): ReactElement {
  const t = PANEL_TEXT[useLang()];
  const running = rendering.status === "running";
  const setup = renderKind(project) === "setup";
  // The version the guide is open for: it closes by itself when that version is not the one shown.
  const [guideFor, setGuideFor] = useState<string | null>(null);
  const guideButton = useRef<HTMLButtonElement>(null);
  // The version the promo video is asked for or shown: the overlay opens by itself when its clip
  // arrives, and only while that version is the one shown.
  const [videoFor, setVideoFor] = useState<string | null>(null);
  const videoButton = useRef<HTMLButtonElement>(null);
  const videoRunning = videoing.status === "running";
  // «Nochmal versuchen» goes with the error line, so the focus goes to the clip's «Abbrechen»,
  // which is what stands there while the new run is going.
  const cancelVideoButton = useRef<HTMLButtonElement>(null);
  const retryingVideo = useRef(false);
  useEffect(() => {
    if (retryingVideo.current) {
      retryingVideo.current = false;
      if (videoRunning) {
        cancelVideoButton.current?.focus();
      }
    }
  }, [videoRunning]);
  const shown = project.versions.find(({ id }) => id === shownId) ?? null;
  const guideOpen = shown !== null && guideFor === shown.id;
  const videoOpen =
    shown !== null && shown.videoUrl !== undefined && videoFor === shown.id;
  return (
    <>
      <Block id={SUMMARY_ID} title={t.layout}>
        <p className="mt-3">{arrangementText(project.fixtures)}</p>
        <p className="mt-1 text-muted">{`${t.light}: ${lightText(project.light)}`}</p>
      </Block>
      <section className="mt-6 flex flex-col">
        {rendering.status === "failed" ? (
          <ErrorLine
            className="mb-3"
            message={renderErrorMessage(
              rendering.code,
              rendering.retryAfterSeconds,
            )}
          />
        ) : null}
        <div role="status">
          {running ? (
            <>
              <p className={`${SMALL_CAPS_LABEL} mb-3`}>
                <span
                  aria-hidden="true"
                  className="mr-2 inline-block size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent align-[-2px]"
                />
                {t.rendering}
              </p>
              <ProgressEstimate testId="render-progress" className="mb-3" />
              <p className="mb-3 text-xs leading-[1.4] text-muted">
                {t.renderTakes}
              </p>
            </>
          ) : null}
        </div>
        <RenderNote value={note} onChange={onNote} />
        {/* One element for both jobs, so the keyboard focus stays on it when the label changes. */}
        <button
          type="button"
          onClick={running ? onCancel : onRender}
          className={
            running || shown?.check?.verdict === "major"
              ? SECONDARY_BUTTON
              : PRIMARY_BUTTON
          }
        >
          {running ? t.cancel : setup ? t.renderLayout : t.render}
        </button>
      </section>
      {project.versions.length === 0 ? (
        <section className="mt-6">
          <h2 className={SMALL_CAPS_LABEL}>{t.versions}</h2>
          <p className="mt-3 text-muted">{t.noRender}</p>
        </section>
      ) : (
        <VersionList
          versions={project.versions}
          shownId={shownId}
          onShow={(id) => {
            // The clip is for the version it was asked for: no overlay for one that is shown later.
            setVideoFor(null);
            onShowVersion(id);
          }}
        />
      )}
      {shown === null || isSetupVersion(shown) ? null : (
        <CheckBlock
          version={shown}
          checking={checking}
          checkingId={checkingId}
          rendering={running}
          onCheck={onCheck}
          onCorrect={onRenderCorrected}
        />
      )}
      {shown === null ? null : (
        <section className="mt-6 flex flex-col">
          {isSetupVersion(shown) ? null : (
            <button
              ref={guideButton}
              type="button"
              onClick={() => {
                setGuideFor(shown.id);
              }}
              className={SECONDARY_BUTTON}
            >
              {t.guide}
            </button>
          )}
          {isSetupVersion(shown) && !running ? (
            <AdoptSetup
              // A new question for every version: the confirm belongs to the one it was opened on.
              key={shown.id}
              onAdopt={() => {
                onAdopt(shown.id);
              }}
            />
          ) : null}
          {guideOpen ? (
            <GuideOverlay
              version={shown}
              renderUrl={renderUrl}
              clearedUrl={clearedUrl}
              clearedFailed={clearedFailed}
              // The snapshot holds only fixtures and light: a region changed after the render is not reflected (accepted for the MVP).
              region={project.region}
              // The brand the shown version was made for, as its render and check use it.
              figure={versionCollectionOf(shown.snapshot, project).figure}
              onClose={() => {
                setGuideFor(null);
                guideButton.current?.focus();
              }}
            />
          ) : null}
          {videoRunning ? (
            <div role="status" className="mt-3">
              <p className={`${SMALL_CAPS_LABEL} mb-3`}>
                <span
                  aria-hidden="true"
                  className="mr-2 inline-block size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent align-[-2px]"
                />
                {t.videoRunning}
              </p>
              <ProgressEstimate
                testId="video-progress"
                className="mb-3"
                seconds={VIDEO_SECONDS}
              />
              <p className="mb-3 text-xs leading-[1.4] text-muted">
                {t.videoTakes}
              </p>
              <button
                ref={cancelVideoButton}
                type="button"
                onClick={onCancelVideo}
                className={`${SECONDARY_BUTTON} w-full`}
              >
                {t.cancel}
              </button>
            </div>
          ) : null}
          {videoing.status === "failed" &&
          videoFor === shown.id &&
          shown.videoUrl === undefined ? (
            <ErrorLine
              className="mt-3"
              message={videoErrorMessage(
                videoing.code,
                videoing.retryAfterSeconds,
              )}
              onRetry={() => {
                retryingVideo.current = true;
                onMakeVideo(shown.id);
              }}
            />
          ) : null}
          {shown.videoUrl !== undefined || !videoRunning ? (
            <button
              ref={videoButton}
              type="button"
              onClick={() => {
                setVideoFor(shown.id);
                if (shown.videoUrl === undefined) {
                  onMakeVideo(shown.id);
                }
              }}
              className={`${SECONDARY_BUTTON} mt-3`}
            >
              {shown.videoUrl === undefined ? t.createVideo : t.watchVideo}
            </button>
          ) : null}
          {videoOpen ? (
            <VideoOverlay
              version={shown}
              images={images}
              onClose={() => {
                setVideoFor(null);
                videoButton.current?.focus();
              }}
            />
          ) : null}
        </section>
      )}
    </>
  );
}
