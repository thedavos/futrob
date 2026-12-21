import { useState } from "react";
import { useExternalSync } from "@futrob/ui";

/** Refresh local labels and actions at the next upcoming deadline or local midnight. */
export function useExpiryRefresh(
  now: Date,
  entries: readonly { readonly expiresAt: string | null }[] | undefined,
  first?: Date,
) {
  const [, refresh] = useState(0);
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const next = entries?.reduce(
    (time, item) => {
      const expiry = item.expiresAt ? Date.parse(item.expiresAt) : 0;
      return expiry > now.getTime() ? Math.min(time, expiry) : time;
    },
    first && first > now ? Math.min(midnight.getTime(), first.getTime()) : midnight.getTime(),
  );
  useExternalSync(() => {
    if (next === undefined) return;
    const timer = setTimeout(() => refresh((n) => n + 1), Math.max(0, next - Date.now()));
    return () => clearTimeout(timer);
  }, [next]);
}
