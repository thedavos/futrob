import { createContext, useContext, useState } from "react";
import type { PlayerMatchContext } from "./player-matches-search.ts";

// The parent matches route owns the validated list context, including on direct detail entry.
export const PlayerMatchesContext = createContext<PlayerMatchContext>({});
export function usePlayerMatchContext() {
  return useContext(PlayerMatchesContext);
}

// The layout survives a round trip to a match. Keep this UI state out of detail links.
export const MATCH_BATCH_SIZE = 10;
export function useMatchWindow(scope: string) {
  const inherited = useContext(PlayerMatchWindowContext);
  const localScope = inherited ? "" : scope;
  const [batch, setBatch] = useState({ scope: localScope, limit: MATCH_BATCH_SIZE });
  if (inherited) return inherited;
  if (batch.scope !== scope) setBatch({ scope, limit: MATCH_BATCH_SIZE });
  return {
    limit: batch.limit,
    showMore: () =>
      setBatch((current) => ({ ...current, limit: current.limit + MATCH_BATCH_SIZE })),
  };
}
export const PlayerMatchWindowContext = createContext<{
  readonly limit: number;
  readonly showMore: () => void;
} | null>(null);
