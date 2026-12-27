import type { RenderVersion } from "@vm-planner/wall";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { createPortal } from "react-dom";
import type { ImageStore } from "../images/image-store.ts";
import { useImageUrl } from "../images/useImageUrl.ts";
import { useLang } from "../lang.ts";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "../step1/buttons.ts";
import { CLIP_SPEEDS, SpeedChoice } from "./SpeedChoice.tsx";
import { videoFileName } from "./summary.ts";
import { VIDEO_TEXT } from "./text.ts";

type Props = {
  /** The version whose clip plays; its `videoUrl` is set. */
  readonly version: RenderVersion;
  readonly images: ImageStore;
  readonly onClose: () => void;
};

const HEADING_ID = "video-heading";

/**
 * The promo clip in a modal dialog, like the guide's: it loops without sound, says it is an
 * impression, and offers the mp4 as a download. Escape closes it. Mount it to open it.
 */
export function VideoOverlay({
  version,
  images,
  onClose,
}: Props): ReactElement {
  const t = VIDEO_TEXT[useLang()];
  const dialogRef = useRef<HTMLDialogElement>(null);
  const clip = useImageUrl(images, version.videoUrl ?? null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [rate, setRate] = useState(CLIP_SPEEDS[0]?.rate ?? 1);

  // React has no prop for the rate. Loading a source resets `playbackRate` to the default one,
  // so both are set, and again when the source or the choice changes.
  useEffect(() => {
    const video = videoRef.current;
    if (video !== null) {
      video.defaultPlaybackRate = rate;
      video.playbackRate = rate;
    }
  }, [clip.url, rate]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) {
      return undefined;
    }
    // A modal dialog leaves the top layer when it is removed, so there is nothing to undo.
    if (!dialog.open) {
      dialog.showModal();
    }
    return undefined;
  }, []);

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby={HEADING_ID}
      // Escape closes the dialog natively and fires `close`.
      onClose={onClose}
      className="fixed inset-0 m-auto w-[min(92vw,960px)] max-w-none border border-line bg-ground p-4 text-ink backdrop:bg-black/70"
    >
      <h2 id={HEADING_ID} className="mb-3 text-lg">
        {t.heading}
      </h2>
      {clip.url === null ? (
        <p className="grid aspect-video place-items-center bg-surface text-muted">
          {clip.missing || clip.failed ? t.missing : t.loading}
        </p>
      ) : (
        <video
          ref={videoRef}
          src={clip.url}
          autoPlay
          muted
          loop
          playsInline
          controls
          className="max-h-[70vh] w-full bg-black"
        />
      )}
      {clip.url === null ? null : <SpeedChoice rate={rate} onRate={setRate} />}
      <p className="mt-3 text-xs leading-[1.4] text-muted">{t.note}</p>
      <div className="mt-4 flex justify-end gap-3">
        {clip.url === null ? null : (
          <a
            href={clip.url}
            download={videoFileName(version.createdAt)}
            className={`${PRIMARY_BUTTON} inline-flex items-center`}
          >
            {t.download}
          </a>
        )}
        {/* Closing the dialog fires `close`, as Escape does; `onClose` then runs with the page no longer inert. */}
        <button
          type="button"
          onClick={() => {
            dialogRef.current?.close();
          }}
          className={SECONDARY_BUTTON}
        >
          {t.close}
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
