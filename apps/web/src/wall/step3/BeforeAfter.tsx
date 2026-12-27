import {
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
} from "react";
import { useLang } from "../lang.ts";
import { STAGE_TEXT } from "./text.ts";
import { MAX_POSITION, REVEAL_MS, useDivider } from "./useDivider.ts";
import { SMALL_CAPS_LABEL } from "../small-caps.ts";

type Props = {
  /** Object URLs of the original photo and of the render; `null` while a blob loads. */
  readonly photoUrl: string | null;
  readonly renderUrl: string | null;
  /** A new render is being made: the pane is covered by the spinner. */
  readonly busy: boolean;
  /** This render has just landed: the photo covers it, then the divider travels across once. */
  readonly reveal: boolean;
  /** Show the interactive before/after comparison. */
  readonly compare: boolean;
  /** The travel is over or was skipped: the page clears its mark. */
  readonly onRevealed: () => void;
};

/** The handle is `size-8`; its centre stays this far from the edges so it is never clipped. */
const HANDLE_RADIUS_PX = 16;

/** Where a key sends the divider from `position`, or `null` for a key that does nothing. */
function keyTarget(key: string, position: number): number | null {
  switch (key) {
    case "ArrowUp":
    case "ArrowRight":
      return position + 5;
    case "ArrowDown":
    case "ArrowLeft":
      return position - 5;
    case "PageUp":
      return position + 10;
    case "PageDown":
      return position - 10;
    case "Home":
      return 0;
    case "End":
      return MAX_POSITION;
    default:
      return null;
  }
}

/**
 * The pane is a size container, so the picture takes its room whole (`cqh`, `cqw`) while the
 * box around it shrinks to the picture. The held picture stays until the new render loads.
 *
 * With compare off, `reveal` covers the render with the photo; the divider travels from 100 to
 * 0, then the photo and divider are gone. With compare on, the photo is clipped left of the
 * divider at 1:1 pixel size; the divider is dragged or keyed. A reveal travels from 100 to 50,
 * and the photo and divider stay. «Vergleichen» in Step3Stage sets `compare`.
 */
export function BeforeAfter({
  photoUrl,
  renderUrl,
  busy,
  reveal,
  compare,
  onRevealed,
}: Props): ReactElement {
  const t = STAGE_TEXT[useLang()];
  const {
    position,
    revealing,
    travelling,
    place,
    takeOver,
    pictureLoaded,
    pictureFailed,
  } = useDivider({ compare, reveal, onRevealed });
  const dragging = useRef<number | null>(null);
  const handle = useRef<HTMLDivElement>(null);
  // The last render picture that was there: kept while the next one loads.
  const [held, setHeld] = useState<string | null>(renderUrl);
  if (renderUrl !== null && renderUrl !== held) {
    setHeld(renderUrl);
  }
  const shownRender = renderUrl ?? held;
  // Present only during the travel, so a drag follows the pointer at once.
  const travel = (property: string): { transition?: string } =>
    travelling
      ? { transition: `${property} ${String(REVEAL_MS)}ms ease-in-out` }
      : {};

  const moveTo = (event: PointerEvent<HTMLDivElement>): void => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width > 0)
      place(((event.clientX - box.left) / box.width) * MAX_POSITION);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = keyTarget(event.key, position);
    if (target === null) return;
    event.preventDefault();
    takeOver();
    place(target);
  };
  const revealActive = reveal && revealing;

  return (
    <figure
      data-testid="render-view"
      aria-busy={busy}
      className="relative m-0 flex h-full items-center justify-center overflow-hidden bg-surface [container-type:size]"
    >
      <div
        data-testid="compare-area"
        className={`relative select-none ${compare ? "cursor-ew-resize touch-pan-y" : ""}`}
        onPointerDown={
          compare
            ? (event) => {
                if (!event.isPrimary || event.button !== 0) return;
                dragging.current = event.pointerId;
                try {
                  event.currentTarget.setPointerCapture(event.pointerId);
                } catch {
                  /* Pointer may already be gone. */
                }
                handle.current?.focus({ preventScroll: true });
                takeOver();
                moveTo(event);
              }
            : undefined
        }
        onPointerMove={
          compare
            ? (event) => {
                if (dragging.current === event.pointerId) moveTo(event);
              }
            : undefined
        }
        onPointerUp={() => {
          dragging.current = null;
        }}
        onPointerCancel={() => {
          dragging.current = null;
        }}
        onLostPointerCapture={() => {
          dragging.current = null;
        }}
      >
        {shownRender === null ? null : (
          <img
            src={shownRender}
            alt={t.renderAlt}
            draggable={false}
            onLoad={pictureLoaded}
            onError={pictureFailed}
            className="block max-h-[100cqh] max-w-[100cqw] object-contain"
          />
        )}
        {(compare || revealActive) && photoUrl !== null ? (
          <img
            src={photoUrl}
            alt={t.originalAlt}
            draggable={false}
            style={{
              clipPath: `inset(0 ${String(MAX_POSITION - position)}% 0 0)`,
              ...travel("clip-path"),
            }}
            className="absolute inset-0 h-full w-full object-contain"
          />
        ) : null}
        {compare || revealActive ? (
          <div
            data-testid={compare ? "compare-divider" : "reveal-divider"}
            className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-paper shadow-[0_0_0_1px_rgb(20_19_18_/_0.5)]"
            style={{
              left: `${String(position)}%`,
              ...travel("left"),
            }}
          />
        ) : null}
        {compare ? (
          <>
            <div
              ref={handle}
              role="slider"
              tabIndex={0}
              aria-label={t.compareLabel}
              aria-orientation="horizontal"
              aria-valuemin={0}
              aria-valuemax={MAX_POSITION}
              aria-valuenow={position}
              aria-valuetext={t.valueText(position)}
              onKeyDown={onKeyDown}
              className="absolute top-1/2 size-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ground bg-paper shadow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              style={{
                // Plain percentages while it travels: a `clamp()` does not animate everywhere.
                left: travelling
                  ? `${String(position)}%`
                  : `clamp(${String(HANDLE_RADIUS_PX)}px, ${String(position)}%, calc(100% - ${String(HANDLE_RADIUS_PX)}px))`,
                ...(travelling ? travel("left") : {}),
              }}
            />
            <span
              className={`${SMALL_CAPS_LABEL} pointer-events-none absolute bottom-0 left-0 bg-ground/80 px-3 py-1`}
            >
              {t.before}
            </span>
            <span
              className={`${SMALL_CAPS_LABEL} pointer-events-none absolute bottom-0 right-0 bg-ground/80 px-3 py-1`}
            >
              {t.after}
            </span>
          </>
        ) : null}
      </div>
      {busy ? (
        <div
          role="status"
          className="absolute inset-0 grid place-items-center bg-ground/60"
        >
          <span
            aria-hidden="true"
            className="size-8 animate-spin rounded-full border-2 border-accent border-t-transparent"
          />
          <span className="sr-only">{t.rendering}</span>
        </div>
      ) : null}
    </figure>
  );
}
