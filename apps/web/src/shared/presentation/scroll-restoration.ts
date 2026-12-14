import type { ParsedLocation } from "@tanstack/react-router";

// The detail breadcrumb creates a new entry but should use its originating list's scroll slot.
export function getScrollRestorationKey({ pathname, state, href }: ParsedLocation) {
  if (pathname === "/player/matches" && state.playerListScrollKey) return state.playerListScrollKey;
  return state.__TSR_key || href;
}

export const appScrollRestoration = {
  scrollRestoration: true,
  // The authenticated shell scrolls below the command bar. Only reset on fresh navigation,
  // leaving history restoration and links with resetScroll={false} to the router.
  scrollToTopSelectors: ["#app-main"],
  getScrollRestorationKey,
};
