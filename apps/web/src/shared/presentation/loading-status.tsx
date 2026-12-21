"use client";

import { useRef } from "react";
import { applyStyles, useExternalSync, vis, LoadingPass, typography } from "@futrob/ui";
import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";

const styles = stylex.create({
  line: {
    display: "flex",
    gap: "0.5rem",
    alignItems: "center",
    color: colors.mutedForeground,
    minWidth: 0,
    minHeight: "1.25rem",
    marginBottom: "0.5rem",
  },
});

/**
 * Delay between mounting the empty region and writing its message. Screen
 * readers register a live region from the accessibility tree, which updates
 * after the browser renders; a frame callback can run before that, so wait
 * long enough for the empty region to be picked up first (React Aria's live
 * announcer uses the same margin).
 */
export const LOADING_STATUS_DELAY_MS = 100;

/**
 * Polite live region that mounts empty and writes its message shortly after.
 * Screen readers skip a status region that appears already filled, so this
 * keeps a loading state that is present on the first render audible.
 * Render it outside any `aria-busy` subtree; pass `""` to clear it.
 */
export function LoadingStatus({ message }: { readonly message: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useExternalSync(() => {
    const node = ref.current;
    if (!node) return;
    if (!message) {
      node.textContent = "";
      return;
    }
    const timer = window.setTimeout(() => {
      node.textContent = message;
    }, LOADING_STATUS_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [message]);

  return (
    <span {...applyStyles(message ? styles.line : vis.srOnly, typography.caption)}>
      {message ? <LoadingPass /> : null}
      <span aria-atomic="true" aria-live="polite" ref={ref} role="status" />
    </span>
  );
}
