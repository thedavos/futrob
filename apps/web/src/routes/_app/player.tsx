import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEmailVerificationNotice } from "@/modules/identity/presentation/email-verification.tsx";
import { PlayerHomePage } from "@/modules/player-home/presentation/player-home-page.tsx";
import { playerHomeSearchSchema } from "@/modules/player-home/presentation/player-home-search.ts";
import { useWorkspaceSelectedClubId } from "@/shared/presentation/shell/use-workspace-selection.tsx";

export const Route = createFileRoute("/_app/player")({
  validateSearch: playerHomeSearchSchema,
  component: PlayerRoute,
});

function PlayerRoute() {
  return <PlayerHomeRoutePage />;
}

function PlayerHomeRoutePage() {
  const { externalClubId, profileReady } = useWorkspaceSelectedClubId();
  const { clubAssociation } = Route.useSearch();
  const navigate = useNavigate();
  const { name, verification } = useEmailVerificationNotice();
  return (
    <PlayerHomePage
      externalClubId={externalClubId}
      viewerName={name}
      verification={verification}
      onDismissClubFailure={
        clubAssociation === "failed"
          ? () => void navigate({ to: "/player", search: {}, replace: true })
          : undefined
      }
      profileReady={profileReady}
    />
  );
}
