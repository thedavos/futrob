// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { useDebouncedValue } from "./use-debounced-value.ts";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useDebouncedValue", () => {
  it("coalesces rapid edits into a single debounced update and cancels timers on unmount", () => {
    vi.useFakeTimers();
    const { result, rerender, unmount } = renderHook(
      ({ value }: { value: string }) => useDebouncedValue(value, 250),
      { initialProps: { value: "" } },
    );

    expect(result.current).toBe("");

    rerender({ value: "c" });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    rerender({ value: "cu" });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    rerender({ value: "cuervos" });
    expect(result.current).toBe("");

    act(() => {
      vi.advanceTimersByTime(249);
    });
    expect(result.current).toBe("");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe("cuervos");

    rerender({ value: "halcones" });
    unmount();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current).toBe("cuervos");
  });
});
