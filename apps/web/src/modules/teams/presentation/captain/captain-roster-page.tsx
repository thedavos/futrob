"use client";

import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { TeamSanctionsSection } from "@/modules/competitions/presentation/sanctions/team-sanctions-section.tsx";
import { useSearchClubsMutation } from "@/modules/game-data/presentation/game-data-queries.ts";
import {
  useChangeRosterRoleMutation,
  useConnectExternalClubMutation,
  useSetRosterOpenMutation,
} from "../competition-team-queries.ts";
import { teamConsoleError } from "../team-console-error.ts";
import { captainLinks } from "./captain-links.tsx";
import { CaptainRosterPageView } from "./captain-roster-page-view.tsx";
import { useCaptainTeam } from "./use-captain-team.ts";
import { useCaptainTeamDetail } from "./use-captain-team-detail.ts";

export function CaptainRosterPage({
  competitionId,
  organizationId,
  page = "captain.roster",
}: Readonly<{
  competitionId: string;
  organizationId: string | null;
  page?: "captain.roster" | "competitionPlayer.team";
}>) {
  const { t } = useI18n();
  const { access, capabilities, membershipId, retry } = useCaptainTeam({
    competitionId,
    organizationId,
    required: page === "competitionPlayer.team" ? "readRoster" : "manageRoster",
  });
  const { scope, detail, competitionName, manualResults } = useCaptainTeamDetail(access);
  const changeRole = useChangeRosterRoleMutation(scope);
  const setRosterOpen = useSetRosterOpenMutation(scope);
  const connectClub = useConnectExternalClubMutation(scope);
  const searchClubs = useSearchClubsMutation();
  const error =
    detail.error ??
    changeRole.error ??
    setRosterOpen.error ??
    connectClub.error ??
    searchClubs.error;

  /** Each new action starts clean, so an earlier failure doesn't outlive a later success. */
  function clearActionErrors() {
    changeRole.reset();
    setRosterOpen.reset();
    connectClub.reset();
    searchClubs.reset();
  }

  return (
    <CaptainRosterPageView
      page={page}
      competitionName={competitionName}
      manualResults={manualResults}
      membershipId={membershipId}
      access={access}
      busy={changeRole.isPending || setRosterOpen.isPending || connectClub.isPending}
      capabilities={capabilities}
      detail={detail.data ?? null}
      error={error ? teamConsoleError(error, t) : null}
      footer={access.kind === "ready" ? <TeamSanctionsSection {...access.scope} compact /> : null}
      links={captainLinks(organizationId, competitionId)}
      onChangeRole={async (membershipId, role) => {
        clearActionErrors();
        await changeRole.mutateAsync({ membershipId, role });
      }}
      onConnectClub={async (club) => {
        clearActionErrors();
        await connectClub.mutateAsync({
          providerKey: club.providerKey,
          externalClubId: club.externalClubId,
          externalClubName: club.name,
          platform: club.platform,
          gameEdition: club.gameEdition,
        });
      }}
      onRetry={retry}
      onRetryDetail={() => {
        clearActionErrors();
        void detail.refetch();
      }}
      onSearchClubs={async (query, options) => {
        clearActionErrors();
        const result = await searchClubs.mutateAsync({
          query,
          providerKey: "ea-clubs",
          signal: options?.signal,
        });
        return result.clubs;
      }}
      onSetRosterOpen={async (open) => {
        clearActionErrors();
        await setRosterOpen.mutateAsync(open);
      }}
    />
  );
}
