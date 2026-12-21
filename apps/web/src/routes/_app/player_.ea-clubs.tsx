import { createFileRoute, redirect } from "@tanstack/react-router";

// Keep existing bookmarks and shared links inside the authenticated player area.
export const Route = createFileRoute("/_app/player_/ea-clubs")({
  beforeLoad: () => {
    throw redirect({ to: "/player/game-accounts", replace: true });
  },
});
