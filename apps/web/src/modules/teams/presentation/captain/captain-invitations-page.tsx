"use client";

import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useCreateRosterInvitationMutation } from "../competition-team-queries.ts";
import { rosterInvitationLink } from "../roster-invitation-link.ts";
import { teamConsoleError } from "../team-console-error.ts";
import { captainLinks } from "./captain-links.tsx";
import { CaptainInvitationsPageView } from "./captain-invitations-page-view.tsx";
import { useCaptainTeam } from "./use-captain-team.ts";
import { useCaptainTeamDetail } from "./use-captain-team-detail.ts";

export function CaptainInvitationsPage({
  competitionId,
  organizationId,
}: Readonly<{ competitionId: string; organizationId: string | null }>) {
  const { t } = useI18n();
  const { access, capabilities, retry } = useCaptainTeam({
    competitionId,
    organizationId,
    required: "manageInvitations",
  });
  const { scope, detail, competitionName } = useCaptainTeamDetail(access);
  const createInvitation = useCreateRosterInvitationMutation(scope);
  const { data, variables, error, reset } = createInvitation;
  const created =
    data &&
    data.teamId === scope.teamId &&
    data.competitionId === scope.competitionId &&
    data.organizationId === scope.organizationId
      ? {
          url: rosterInvitationLink(data.token),
          recipient: variables?.inviteeIdentifier ?? null,
          group: variables?.redeemPolicy === "multi",
        }
      : null;

  return (
    <CaptainInvitationsPageView
      access={access}
      busy={createInvitation.isPending}
      capabilities={capabilities}
      competitionName={competitionName}
      detail={detail.data ?? null}
      error={detail.error ? teamConsoleError(detail.error, t) : null}
      createError={error ? teamConsoleError(error, t) : null}
      created={created}
      onReset={reset}
      links={captainLinks(organizationId, competitionId)}
      onCreateInvitation={async (input) => {
        await createInvitation.mutateAsync(input);
      }}
      onRetry={retry}
      onRetryDetail={() => void detail.refetch()}
    />
  );
}
