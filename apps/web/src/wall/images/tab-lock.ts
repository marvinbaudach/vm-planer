const LOCK_PREFIX = "wall-tab-";

/**
 * Marks this tab as alive for as long as it is open: a Web Lock that is never released, so the
 * browser drops it when the tab closes. Without the Web Locks API nothing is marked.
 */
export function holdTabLock(
  locks: LockManager | undefined,
  tabId: string,
): void {
  if (locks === undefined) {
    return;
  }
  locks
    .request(
      `${LOCK_PREFIX}${tabId}`,
      () => new Promise<never>(() => undefined),
    )
    .catch(() => undefined);
}

/**
 * Whether another tab of the wall app is open right now. When that cannot be told (no Web
 * Locks API, or the query fails) the answer is yes: the safe side for photos that may be in use.
 */
export async function otherTabsAlive(
  locks: LockManager | undefined,
  ownTabId: string,
): Promise<boolean> {
  if (locks === undefined) {
    return true;
  }
  try {
    const { held = [] } = await locks.query();
    const own = `${LOCK_PREFIX}${ownTabId}`;
    return held.some(
      (lock) =>
        lock.name?.startsWith(LOCK_PREFIX) === true && lock.name !== own,
    );
  } catch {
    return true;
  }
}
