import {
  useState,
  type DragEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { EMPTY_STAGE_WIDTH_CAP } from "../layout-vars.ts";
import { useLang } from "../lang.ts";
import { FileButton } from "./FileButton.tsx";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "./buttons.ts";
import { STAGE_TEXT } from "./text.ts";

type Props = {
  /** The photo is being prepared by the server. */
  readonly preparing: boolean;
  readonly onFile: (file: File) => void;
  /** A click on «Beispiel laden»: the sample shop instead of an own photo. */
  readonly onSample: () => void;
  /** The photo's error, inside the box so it is in view without scrolling. */
  readonly error?: ReactNode;
};

/** The 8:5 box before a photo exists; it is also the drop target. */
export function EmptyStage({
  preparing,
  onFile,
  onSample,
  error,
}: Props): ReactElement {
  const t = STAGE_TEXT[useLang()];
  const [over, setOver] = useState(false);

  const drop = (event: DragEvent): void => {
    event.preventDefault();
    setOver(false);
    const file = event.dataTransfer.files[0];
    if (file !== undefined && !preparing) {
      onFile(file);
    }
  };

  return (
    <div
      data-testid="drop-target"
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => {
        setOver(false);
      }}
      onDrop={drop}
      className={`mx-auto grid aspect-[8/5] w-full ${EMPTY_STAGE_WIDTH_CAP} place-items-center p-6 text-center text-muted outline outline-2 transition ${over ? "bg-line outline-accent" : "bg-surface outline-transparent hover:outline-line-strong"}`}
    >
      {preparing ? (
        <p className="animate-pulse-soft">{t.preparing}</p>
      ) : (
        <div className="flex flex-col items-center gap-3">
          {error}
          <p>{t.noPhoto}</p>
          <FileButton
            label={t.choosePhoto}
            className={PRIMARY_BUTTON}
            onFile={onFile}
          />
          <p>{t.dragHere}</p>
          <button
            type="button"
            className={`${SECONDARY_BUTTON} mt-2`}
            onClick={onSample}
          >
            {t.loadExample}
          </button>
          <p className="text-xs text-muted">{t.exampleNote}</p>
          <p className="text-xs text-muted">{t.goodPhoto}</p>
        </div>
      )}
    </div>
  );
}
