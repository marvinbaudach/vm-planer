import {
  MAX_SIGN_SIZE,
  MIN_SIGN_SIZE,
  collectionOf,
  moveSign,
  signBox,
  type Project,
  type Region,
  type Sign,
} from "@vm-planner/wall";
import {
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
} from "react";
import type { EditKind } from "../history.ts";
import { useLang } from "../lang.ts";
import { percent } from "./css.ts";
import { SIGN_TOGGLE_ID } from "./SignBlock.tsx";
import { SignPlate } from "./SignPlate.tsx";
import { SIGN_TEXT } from "./text.ts";

/** What an arrow key moves the sign by, as a fraction of the photo. */
export const SIGN_STEP = 0.005;
/** What plus and minus scale the size by. */
const SIZE_FACTOR = 1.1;
/** A pointer that stays within this many pixels of where it went down has clicked, not dragged. */
const DRAG_THRESHOLD_PX = 4;
const PRIMARY_BUTTON = 0;
const HINT_ID = "sign-hint";

type Props = {
  readonly project: Project;
  readonly region: Region;
  /** The photo's width over its height. */
  readonly photoAspect: number;
  /** The AI stocks the wall or a fixture draft is open: the sign takes no pointer and no key. */
  readonly disabled: boolean;
  /** A piece is carried over the sketch: the sign stays in the way of no drop, but keeps its key. */
  readonly passive: boolean;
  readonly onSign: (sign: Sign, kind?: EditKind) => void;
  /** Pressing the sign clears the fixture selection. */
  readonly onSelect: () => void;
};

type Drag = {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  /** The drawn sign the drag started from. */
  readonly from: Sign;
  /** The stored sign it started with: a store change since then ends the drag. */
  readonly base: Sign;
  /** The place the sign was last moved to; `null` until the pointer has gone past the threshold. */
  readonly last: Sign | null;
};

const clampSize = (size: number): number =>
  Math.min(MAX_SIGN_SIZE, Math.max(MIN_SIGN_SIZE, size));

/**
 * The sign's own keys: the arrows move it, plus and minus scale it, Delete and Backspace hide
 * it. `sign` is the sign as it is drawn (`moveSign` of the stored one onto itself), so a key
 * starts from the visible centre even where the stored one lies outside the box. `move` is
 * `moveSign` for this wall; a size change goes through it too, so that the stored centre stays
 * the centre that is drawn.
 */
function signAfterKey(
  sign: Sign,
  key: string,
  move: (sign: Sign, to: { x: number; y: number }) => Sign,
): { readonly sign: Sign; readonly kind: EditKind } | null {
  const scaled = (size: number): Sign =>
    move({ ...sign, size: clampSize(size) }, { x: sign.x, y: sign.y });
  switch (key) {
    case "ArrowLeft":
      return {
        sign: move(sign, { x: sign.x - SIGN_STEP, y: sign.y }),
        kind: "nudge",
      };
    case "ArrowRight":
      return {
        sign: move(sign, { x: sign.x + SIGN_STEP, y: sign.y }),
        kind: "nudge",
      };
    case "ArrowUp":
      return {
        sign: move(sign, { x: sign.x, y: sign.y - SIGN_STEP }),
        kind: "nudge",
      };
    case "ArrowDown":
      return {
        sign: move(sign, { x: sign.x, y: sign.y + SIGN_STEP }),
        kind: "nudge",
      };
    case "+":
    case "=":
      return { sign: scaled(sign.size * SIZE_FACTOR), kind: "nudge" };
    case "-":
      return { sign: scaled(sign.size / SIZE_FACTOR), kind: "nudge" };
    case "Delete":
    case "Backspace":
      return { sign: { ...sign, shown: false }, kind: "edit" };
    default:
      return null;
  }
}

type ButtonProps = Props & { readonly sign: Sign };

/**
 * The brand's wordmark on the wall, in the layer that is laid out in photo fractions: flat, in
 * the brand's ink (a CSS mask over the ink colour on an inner span, so that the button's focus
 * ring is not cut by it), at `signBox`. It is one focusable element, dragged by the pointer and
 * moved, scaled and hidden by keys; a brand with a plate has it behind the wordmark (the box for
 * the pointer stays the wordmark's); the preview of a drag is local and one `onSign` is committed
 * when the pointer goes up. The state lives in `SignButton`, which a hidden sign unmounts.
 */
export function SignLayer(props: Props): ReactElement | null {
  const { sign } = props.project;
  if (sign === undefined || !sign.shown) {
    return null;
  }
  return <SignButton {...props} sign={sign} />;
}

function SignButton({
  project,
  region,
  photoAspect,
  disabled,
  passive,
  sign,
  onSign,
  onSelect,
}: ButtonProps): ReactElement {
  const t = SIGN_TEXT[useLang()];
  const [preview, setPreview] = useState<Sign | null>(null);
  const drag = useRef<Drag | null>(null);
  const { brand, wordmark } = collectionOf(project);
  const move = (from: Sign, to: { x: number; y: number }): Sign =>
    moveSign(from, to, region, wordmark.aspect, photoAspect);
  // Where the sign is drawn: the stored centre can lie outside the box after a size, brand or frame change.
  const drawn = move(sign, sign);
  const box = signBox(preview ?? sign, region, wordmark.aspect, photoAspect);
  const maskUrl = `url(${wordmark.imageUrl})`;

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    if (disabled || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const next = signAfterKey(drawn, event.key, move);
    if (next !== null) {
      event.preventDefault();
      if (!next.sign.shown) {
        // Hiding unmounts this button: the focus goes to the tick box, not to the page.
        document.getElementById(SIGN_TOGGLE_ID)?.focus();
      }
      onSign(next.sign, next.kind);
    }
  };
  const onPointerDown = (event: PointerEvent<HTMLButtonElement>): void => {
    if (disabled || event.button !== PRIMARY_BUTTON) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      from: drawn,
      base: sign,
      last: null,
    };
    onSelect();
  };
  /** The drag that is running, unless the store has changed the sign since it began; that one ends. */
  const runningDrag = (event: PointerEvent<HTMLButtonElement>): Drag | null => {
    const active = drag.current;
    if (active?.pointerId !== event.pointerId) {
      return null;
    }
    if (active.base !== sign) {
      drag.current = null;
      setPreview(null);
      return null;
    }
    return active;
  };
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>): void => {
    const active = runningDrag(event);
    if (active === null) {
      return;
    }
    const dx = event.clientX - active.startX;
    const dy = event.clientY - active.startY;
    if (active.last === null && Math.hypot(dx, dy) <= DRAG_THRESHOLD_PX) {
      return;
    }
    const layer = event.currentTarget.parentElement?.getBoundingClientRect();
    if (layer === undefined || layer.width === 0 || layer.height === 0) {
      return;
    }
    const last = move(active.from, {
      x: active.from.x + dx / layer.width,
      y: active.from.y + dy / layer.height,
    });
    drag.current = { ...active, last };
    setPreview(last);
  };
  const onPointerUp = (event: PointerEvent<HTMLButtonElement>): void => {
    const active = runningDrag(event);
    if (active === null) {
      return;
    }
    drag.current = null;
    setPreview(null);
    const { last } = active;
    // Against the stored sign: a drag that ends at the drawn centre commits the resync.
    if (last !== null && (last.x !== sign.x || last.y !== sign.y)) {
      onSign(last);
    }
  };
  const onPointerCancel = (event: PointerEvent<HTMLButtonElement>): void => {
    if (drag.current?.pointerId === event.pointerId) {
      drag.current = null;
      setPreview(null);
    }
  };

  return (
    <>
      <button
        type="button"
        aria-label={t.label(brand)}
        aria-describedby={HINT_ID}
        data-testid="sign"
        data-wordmark={wordmark.imageUrl}
        tabIndex={disabled ? -1 : 0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        className={`absolute touch-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${disabled || passive ? "pointer-events-none" : "cursor-move"}`}
        style={{
          left: percent(box.left),
          top: percent(box.top),
          width: percent(box.width),
          height: percent(box.height),
        }}
      >
        {wordmark.plate === undefined ? null : (
          <SignPlate colour={wordmark.plate} aspect={wordmark.aspect} />
        )}
        <span
          aria-hidden="true"
          className="absolute inset-0 block"
          style={{
            backgroundColor: wordmark.ink,
            maskImage: maskUrl,
            WebkitMaskImage: maskUrl,
            maskSize: "100% 100%",
            WebkitMaskSize: "100% 100%",
            maskRepeat: "no-repeat",
            WebkitMaskRepeat: "no-repeat",
          }}
        />
      </button>
      <span id={HINT_ID} hidden>
        {t.hint}
      </span>
    </>
  );
}
