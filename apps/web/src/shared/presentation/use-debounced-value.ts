"use client";

import { useState } from "react";
import { useExternalSync } from "@futrob/ui";

/** Standard interactive search debounce window (250–300 ms). */
export const DEFAULT_SEARCH_DEBOUNCE_MS = 250;

/**
 * Delays updates to `value` by `delayMs` using `useExternalSync` (raw `useEffect` is banned).
 * Cancels pending timers on value changes and unmount.
 */
export function useDebouncedValue<T>(value: T, delayMs = DEFAULT_SEARCH_DEBOUNCE_MS): T {
  const [debounced, setDebounced] = useState(value);
  useExternalSync(() => {
    if (delayMs <= 0) return;
    const timer = setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return delayMs <= 0 ? value : debounced;
}
