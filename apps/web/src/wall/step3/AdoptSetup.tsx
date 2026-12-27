import { useEffect, useRef, useState, type ReactElement } from "react";
import { useLang } from "../lang.ts";
import { SECONDARY_BUTTON } from "../step1/buttons.ts";
import { BAR_BUTTON } from "../step2/buttons.ts";
import { ADOPT_TEXT } from "./text.ts";

type Props = {
  readonly onAdopt: () => void;
};

/**
 * «Als Grundlage übernehmen»: the shown setup render becomes the photo. It cannot be undone, so
 * the button asks once, inline, like the header's confirm.
 */
export function AdoptSetup({ onAdopt }: Props): ReactElement {
  const t = ADOPT_TEXT[useLang()];
  const [asking, setAsking] = useState(false);
  const adoptButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  useEffect(() => {
    if (asking) {
      cancelButton.current?.focus();
    } else if (returnFocus.current) {
      returnFocus.current = false;
      adoptButton.current?.focus();
    }
  }, [asking]);

  const cancel = (): void => {
    returnFocus.current = true;
    setAsking(false);
  };

  if (!asking) {
    return (
      <button
        ref={adoptButton}
        type="button"
        onClick={() => {
          setAsking(true);
        }}
        className={`${SECONDARY_BUTTON} mt-3`}
      >
        {t.button}
      </button>
    );
  }
  return (
    <div
      role="group"
      aria-label={t.question}
      className="mt-3 animate-settle-in"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          // Handled here: the window's Escape (leave the selection) leaves it alone.
          event.preventDefault();
          cancel();
        }
      }}
    >
      <p className="font-semibold">{t.question}</p>
      <p className="mt-1 text-[13px] leading-[1.5]">{t.explanation}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={`${BAR_BUTTON} font-semibold`}
          onClick={onAdopt}
        >
          {t.confirm}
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
    </div>
  );
}
