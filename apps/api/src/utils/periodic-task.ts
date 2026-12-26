/** A running timer; `stop` waits for a run in progress. */
export interface PeriodicTask {
  stop(): Promise<void>;
}

/**
 * Runs `run` every `intervalMs` until stopped. A run still in progress skips the next tick instead
 * of overlapping it. The timer does not keep the process alive. A long run can ask `shouldStop`
 * between steps to end early on shutdown.
 */
export function schedulePeriodicTask(
  input: Readonly<{
    run: (shouldStop: () => boolean) => Promise<void>;
    intervalMs: number;
    onError: (error: Error) => void;
  }>,
): PeriodicTask {
  let running: Promise<void> | null = null;
  let stopped = false;
  const timer = setInterval(() => {
    if (running) return;
    running = input
      .run(() => stopped)
      .catch(input.onError)
      .finally(() => {
        running = null;
      });
  }, input.intervalMs);
  timer.unref();
  return {
    async stop() {
      stopped = true;
      clearInterval(timer);
      await running;
    },
  };
}
