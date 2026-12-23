/**
 * Work that runs after an HTTP response is sent (such as signed-out account deletion lookup
 * and verification email delivery). Graceful shutdown drains tracked tasks before closing pools.
 */
export interface BackgroundTasks {
  run(task: () => Promise<void>): void;
  drain(): Promise<void>;
}

export function createBackgroundTasks(onError: (cause: unknown) => void): BackgroundTasks {
  const pending = new Set<Promise<void>>();
  return {
    run(task: () => Promise<void>): void {
      const tracked: Promise<void> = Promise.resolve()
        .then(task)
        .then(
          () => undefined,
          (cause: unknown) => onError(cause),
        );
      pending.add(tracked);
      void tracked.finally(() => pending.delete(tracked));
    },
    async drain(): Promise<void> {
      while (pending.size > 0) {
        await Promise.allSettled([...pending]);
      }
    },
  };
}
