import { useEffect, useRef, useState } from "react";

export const START_POSITION = 50;
export const MAX_POSITION = 100;
/** How long the divider takes to reach its resting position. */
export const REVEAL_MS = 1200;

/** `waiting`: at 100 until the render picture loads; `travelling`: CSS moves it; `idle`: at rest. */
type Phase = "idle" | "waiting" | "travelling";

const clamp = (position: number): number =>
  Math.min(MAX_POSITION, Math.max(0, position));

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Input = {
  /** The mode: rests at 50 when on and 0 when off; changing it ends a reveal at the new rest. */
  readonly compare: boolean;
  /** A render has just landed. */
  readonly reveal: boolean;
  /** Called once when a reveal ends, is taken over, or is skipped. */
  readonly onRevealed: () => void;
};

export type Divider = {
  /** Whole percentages of the photo that is left of the divider. */
  readonly position: number;
  /** The phase is not idle: photo and divider are shown in compare-off mode. */
  readonly revealing: boolean;
  /** The CSS transition is on only while travelling, so a drag stays immediate. */
  readonly travelling: boolean;
  /** Whole percentages only: keys stay on the 5 grid. */
  readonly place: (target: number) => void;
  /** A pointer or a key takes over the travel. */
  readonly takeOver: () => void;
  /** The picture is decoded: travel may begin after two frames. */
  readonly pictureLoaded: () => void;
  /** Show the resting position and be done. */
  readonly pictureFailed: () => void;
};

/**
 * Keeps both modes in one phase and position: off rests at 0 with no controls; compare rests at
 * 50 with a user-controlled slider. A fresh render waits for its image, then travels to the
 * selected mode's resting position. Mode changes take over that travel immediately.
 */
export function useDivider({ compare, reveal, onRevealed }: Input): Divider {
  const resting = compare ? START_POSITION : 0;
  const [position, setPosition] = useState(
    reveal && !prefersReducedMotion() ? MAX_POSITION : resting,
  );
  const [phase, setPhase] = useState<Phase>(
    reveal && !prefersReducedMotion() ? "waiting" : "idle",
  );
  const [armed, setArmed] = useState(reveal);
  const [previousCompare, setPreviousCompare] = useState(compare);
  const pendingFrame = useRef<number | null>(null);
  const latest = useRef(onRevealed);

  // A reveal that starts later (a second render lands) starts at the photo alone again.
  if (reveal !== armed) {
    setArmed(reveal);
    if (reveal) {
      const reduced = prefersReducedMotion();
      setPosition(reduced ? resting : MAX_POSITION);
      setPhase(reduced ? "idle" : "waiting");
    } else if (phase === "waiting") {
      setPhase("idle");
      setPosition(resting);
    }
  }
  if (compare !== previousCompare) {
    setPreviousCompare(compare);
    if (phase !== "idle") {
      setPhase("idle");
    }
    setPosition(resting);
  }

  useEffect(() => {
    latest.current = onRevealed;
  });

  useEffect(
    () => () => {
      if (pendingFrame.current !== null) {
        cancelAnimationFrame(pendingFrame.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (reveal && phase === "idle") {
      latest.current();
    }
  }, [reveal, phase]);

  useEffect(() => {
    if (phase !== "waiting" && pendingFrame.current !== null) {
      cancelAnimationFrame(pendingFrame.current);
      pendingFrame.current = null;
    }
  }, [phase]);

  useEffect(() => {
    if (phase !== "travelling") {
      return undefined;
    }
    const timer = setTimeout(() => {
      setPhase("idle");
    }, REVEAL_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [phase]);

  return {
    position,
    revealing: phase !== "idle",
    travelling: phase === "travelling",
    place: (target) => {
      setPosition(Math.round(clamp(target)));
    },
    takeOver: () => {
      if (phase !== "idle") {
        setPhase("idle");
      }
    },
    pictureLoaded: () => {
      if (phase === "waiting" && pendingFrame.current === null) {
        pendingFrame.current = requestAnimationFrame(() => {
          pendingFrame.current = requestAnimationFrame(() => {
            pendingFrame.current = null;
            setPhase((current) =>
              current === "waiting" ? "travelling" : current,
            );
            setPosition(compare ? START_POSITION : 0);
          });
        });
      }
    },
    pictureFailed: () => {
      if (phase === "waiting") {
        setPhase("idle");
        setPosition(resting);
      }
    },
  };
}
