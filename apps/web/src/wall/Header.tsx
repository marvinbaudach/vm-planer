import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { HEADER_BUTTON } from "./step2/buttons.ts";
import { LangSwitch } from "./LangSwitch.tsx";
import { useLang } from "./lang.ts";
import { DOCUMENT_TITLE, HEADER_TEXT } from "./text.ts";

type Props = {
  /** A photo is loaded: there is something to start over from. */
  readonly canStartOver: boolean;
  /** A photo is being replaced; starting over now would be overwritten by it. */
  readonly busy: boolean;
  readonly onStartOver: () => void;
  /** The step bar: in the middle between the title and the button on one row, on a row of their own below. */
  readonly children?: ReactNode;
  /** The render pill: after the steps, but not while the question is asked (the row would not fit). */
  readonly aside?: ReactNode;
};

export function Header({
  canStartOver,
  busy,
  onStartOver,
  children,
  aside,
}: Props): ReactElement {
  const lang = useLang();
  const t = HEADER_TEXT[lang];
  const [asking, setAsking] = useState(false);
  const startButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  // The photo went away by other means: the question has no subject any more.
  if (asking && !canStartOver) {
    setAsking(false);
  }

  useEffect(() => {
    if (asking) {
      cancelButton.current?.focus();
    } else if (returnFocus.current) {
      returnFocus.current = false;
      startButton.current?.focus();
    }
  }, [asking]);

  const cancel = (): void => {
    returnFocus.current = true;
    setAsking(false);
  };

  return (
    // From 1180 px the title, the steps and the button share one row (the steps and the button are
    // 36 px high and set it), as a grid whose side columns are equal, so the steps stay in the
    // middle of the header whatever the sides hold; a side that needs more room than its share
    // keeps it, and the other column gives way. Below, the title has a row and the steps and the
    // button the next.
    <header className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-line px-5 py-2 min-[1180px]:grid min-[1180px]:grid-cols-[1fr_auto_1fr]">
      <div className="flex basis-full items-center gap-3 whitespace-nowrap min-[1180px]:basis-auto">
        <svg
          aria-hidden="true"
          width="24"
          height="24"
          viewBox="0 0 32 32"
          className="shrink-0 text-accent"
        >
          <path
            d="M16 8.5a2.5 2.5 0 1 1 2.5 2.5c-1.4 0-2.5 1-2.5 2.2V15"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M16 15 5.5 22.5h21z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
        <span className="font-display text-[22px] font-semibold tracking-[0.08em]">
          {DOCUMENT_TITLE[lang]}
        </span>
      </div>
      {children}
      {/* The right column from 1180 px; below it the row's items sit in the header's own row. */}
      <div className="contents min-[1180px]:flex min-[1180px]:items-center min-[1180px]:justify-end min-[1180px]:gap-4">
        <LangSwitch />
        {canStartOver && asking ? null : aside}
        {canStartOver && asking ? (
          <div
            role="group"
            aria-label={t.discardQuestion}
            className="flex animate-settle-in items-center gap-3"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                // Handled here: the window's Escape (leave the selection) leaves it alone.
                event.preventDefault();
                cancel();
              }
            }}
          >
            <span className="whitespace-nowrap">{t.discardQuestion}</span>
            <button
              type="button"
              className={`${HEADER_BUTTON} whitespace-nowrap font-semibold`}
              onClick={() => {
                setAsking(false);
                onStartOver();
              }}
            >
              {t.discard}
            </button>
            <button
              ref={cancelButton}
              type="button"
              className={`${HEADER_BUTTON} whitespace-nowrap`}
              onClick={cancel}
            >
              {t.cancel}
            </button>
          </div>
        ) : null}
        {canStartOver && !asking ? (
          <button
            ref={startButton}
            type="button"
            disabled={busy}
            className={`${HEADER_BUTTON} whitespace-nowrap`}
            onClick={() => {
              setAsking(true);
            }}
          >
            {t.startOver}
          </button>
        ) : null}
      </div>
    </header>
  );
}
