export class QueueFullError extends Error {
  constructor() {
    super("Too many model steps are waiting.");
    this.name = "QueueFullError";
  }
}

export type RunOptions = {
  /**
   * Skip the waiting cap: for a task whose request already paid for an earlier
   * one. It still runs strictly after every earlier task, and still counts as
   * pending for the tasks that come later.
   */
  readonly bypassCap?: boolean;
};

export type Serial = {
  /**
   * Runs `task` after every earlier task has settled, one at a time. Rejects
   * with `QueueFullError` when more than `maxWaiting` tasks are already
   * running or waiting, unless `bypassCap` is set. The slot is held until
   * `task` itself settles, whatever the caller stopped waiting for.
   */
  readonly run: <T>(task: () => Promise<T>, options?: RunOptions) => Promise<T>;
};

/** One native model run at a time in the process keeps the memory peak at one run's worth. */
export function createSerial(maxWaiting: number): Serial {
  let tail: Promise<unknown> = Promise.resolve();
  let pending = 0;
  const done = (): void => {
    pending -= 1;
  };
  return {
    run: <T>(task: () => Promise<T>, options: RunOptions = {}): Promise<T> => {
      if (options.bypassCap !== true && pending > maxWaiting) {
        return Promise.reject(new QueueFullError());
      }
      pending += 1;
      const result = tail.then(task);
      tail = result.then(done, done);
      return result;
    },
  };
}
