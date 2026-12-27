const WINDOW_MS = 2000;

export type FpsMeter = {
  /** Call once per rendered frame. */
  tick: (nowMs: number) => void;
  /** Frames per second averaged over the last 2 s; 0 until two frames were seen. */
  read: (nowMs: number) => number;
};

/** Rolling 2 s frame-rate meter. The frame list is private to the closure. */
export function createFpsMeter(): FpsMeter {
  let frames: number[] = [];
  return {
    tick(nowMs) {
      frames = [...frames.filter((t) => t >= nowMs - WINDOW_MS), nowMs];
    },
    read(nowMs) {
      const recent = frames.filter((t) => t >= nowMs - WINDOW_MS);
      const first = recent[0];
      const last = recent[recent.length - 1];
      if (
        first === undefined ||
        last === undefined ||
        recent.length < 2 ||
        last === first
      )
        return 0;
      return ((recent.length - 1) * 1000) / (last - first);
    },
  };
}
