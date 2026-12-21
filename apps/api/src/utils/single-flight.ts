/**
 * Shares one in-flight load per key among the concurrent callers of this process. Nothing is
 * cached: the entry goes away when the load settles, so the next call loads again, also after
 * a failure. Callers receive the same value and must not mutate it.
 */
export class SingleFlight<T> {
  private readonly inFlight = new Map<string, Promise<T>>();

  /** `onJoin` runs for a caller that waits for a load another one started. */
  run(key: string, load: () => Promise<T>, onJoin?: () => void): Promise<T> {
    const current = this.inFlight.get(key);
    if (current) {
      onJoin?.();
      return current;
    }
    const started = this.settle(key, load);
    this.inFlight.set(key, started);
    return started;
  }

  private async settle(key: string, load: () => Promise<T>): Promise<T> {
    // Yields first, so the entry is always stored before `finally` removes it.
    await Promise.resolve();
    try {
      return await load();
    } finally {
      this.inFlight.delete(key);
    }
  }
}
