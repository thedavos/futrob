import { createContext, useContext } from "react";
import type { PlayerMatchContext } from "./player-matches-search.ts";

// The parent matches route owns the validated list context, including on direct detail entry.
export const PlayerMatchesContext = createContext<PlayerMatchContext>({});
export function usePlayerMatchContext() {
  return useContext(PlayerMatchesContext);
}
