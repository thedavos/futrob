import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { schedulePeriodicTask } from "./periodic-task.ts";

describe("schedulePeriodicTask", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("skips ticks while a run is in progress and continues after a failure", async () => {
    const finish: Array<() => void> = [];
    const errors: Error[] = [];
    let runs = 0;
    const task = schedulePeriodicTask({
      intervalMs: 100,
      onError: (error) => errors.push(error),
      run: () => {
        runs += 1;
        if (runs === 2) return Promise.reject(new Error("failed"));
        return new Promise((resolve) => finish.push(resolve));
      },
    });

    await vi.advanceTimersByTimeAsync(300);
    expect(runs).toBe(1);
    finish.shift()?.();
    await vi.advanceTimersByTimeAsync(200);
    expect(errors).toEqual([new Error("failed")]);
    expect(runs).toBe(3);
    finish.shift()?.();
    await task.stop();
  });

  it("tells a run in progress to stop and waits for it", async () => {
    const events: string[] = [];
    let step: () => void = () => undefined;
    const task = schedulePeriodicTask({
      intervalMs: 100,
      onError: () => undefined,
      async run(shouldStop) {
        while (!shouldStop()) {
          events.push("step");
          await new Promise<void>((resolve) => {
            step = resolve;
          });
        }
        events.push("ended");
      },
    });
    await vi.advanceTimersByTimeAsync(100);

    const stopped = task.stop().then(() => events.push("stopped"));
    step();
    await stopped;
    await vi.advanceTimersByTimeAsync(500);

    expect(events).toEqual(["step", "ended", "stopped"]);
  });
});
