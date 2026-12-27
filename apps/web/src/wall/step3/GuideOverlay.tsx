import type { Figure, Region, RenderVersion } from "@vm-planner/wall";
import { useEffect, useRef, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { useLang } from "../lang.ts";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "../step1/buttons.ts";
import { GuideSheet } from "./GuideSheet.tsx";
import { GUIDE_SHEET_TEXT } from "./text-guide.ts";
import { useGuideSketch } from "./useGuideSketch.ts";

type Props = {
  readonly version: RenderVersion;
  readonly renderUrl: string | null;
  /** The cleared photo as an object URL; `null` while it loads. */
  readonly clearedUrl: string | null;
  readonly clearedFailed: boolean;
  readonly region: Region | null;
  /** The figure of the mannequins: the brand's. */
  readonly figure?: Figure;
  readonly onClose: () => void;
};

const HEADING_ID = "guide-heading";

/**
 * The guide as a full-screen modal dialog with «Drucken / als PDF» and «Schliessen» on top; Escape
 * closes it too. It lives on `document.body`, outside the app, so printing can hide the app and
 * print the sheet alone (`styles.css`). Mount it to open it.
 */
export function GuideOverlay({
  version,
  renderUrl,
  clearedUrl,
  clearedFailed,
  region,
  figure,
  onClose,
}: Props): ReactElement {
  const t = GUIDE_SHEET_TEXT[useLang()];
  const dialogRef = useRef<HTMLDialogElement>(null);
  const sketch = useGuideSketch(
    clearedUrl,
    clearedFailed,
    region,
    version.snapshot.fixtures,
    figure,
  );
  const loading = renderUrl === null || sketch.status === "loading";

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
      className="guide-dialog fixed inset-0 m-0 size-full max-h-none max-w-none overflow-y-auto bg-ground p-0 text-ink"
    >
      <div className="sticky top-0 z-10 flex justify-end gap-3 bg-ground/95 p-3 print:hidden">
        <button
          type="button"
          onClick={() => {
            window.print();
          }}
          disabled={loading}
          className={PRIMARY_BUTTON}
        >
          {t.print}
        </button>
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
      <div className="px-3 pb-8 print:p-0">
        <GuideSheet
          version={version}
          renderUrl={renderUrl}
          sketch={sketch}
          headingId={HEADING_ID}
        />
      </div>
    </dialog>,
    document.body,
  );
}
