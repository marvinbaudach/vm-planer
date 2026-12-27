import type { Region } from "@vm-planner/wall";
import type { ReactElement, ReactNode } from "react";
import { PHOTO_HEIGHT_CAP } from "../layout-vars.ts";
import { FrameOverlay } from "./FrameOverlay.tsx";
import type { FrameStatus } from "./frame-text.ts";

type Props = {
  /** An object URL; `null` while the blob loads. */
  readonly imageUrl: string | null;
  readonly region: Region | null;
  readonly status: FrameStatus;
  readonly editable: boolean;
  readonly onCommit: (region: Region) => void;
  /** A message over the photo's lower edge, in view whatever the photo's height. */
  readonly overlay?: ReactNode;
  /** Passed on into the frame. */
  readonly markers?: ReactNode;
};

/**
 * The whole photo, never cropped. The surface fills the stage; its inner wrapper shrinks to the
 * image, so the overlay box over it equals the image box exactly. The height cap
 * (`PHOTO_HEIGHT_CAP`) keeps the page from scrolling.
 */
export function PhotoStage({
  imageUrl,
  region,
  status,
  editable,
  onCommit,
  overlay,
  markers,
}: Props): ReactElement {
  return (
    <div className="flex w-full justify-center bg-surface">
      <div className="relative w-fit max-w-full">
        {imageUrl === null ? (
          <div className="aspect-[8/5] w-[min(100%,640px)]" />
        ) : (
          <img
            src={imageUrl}
            alt=""
            draggable={false}
            className={`block max-w-full select-none ${PHOTO_HEIGHT_CAP}`}
          />
        )}
        <FrameOverlay
          region={region}
          status={status}
          editable={editable}
          onCommit={onCommit}
          markers={markers}
        />
        {overlay === undefined || overlay === null ? null : (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-ground/90 px-4 py-3">
            {overlay}
          </div>
        )}
      </div>
    </div>
  );
}
