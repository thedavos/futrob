import { createFileRoute, Outlet, useChildMatches } from "@tanstack/react-router";
import { authClient } from "@/modules/identity/auth-client.ts";
import { RosterInvitationPage } from "@/modules/teams/presentation/roster-invitation-page.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/roster-invitations/accept")({
  head: localizedHead("rosterInvitations.accept.documentTitle"),
  component: AcceptRosterInvitationPage,
});

function AcceptRosterInvitationPage() {
  const user = authClient.useSession().data?.user;
  const deepLink = useChildMatches({ select: (matches) => matches.length > 0 });
  return (
    <RosterInvitationPage accountName={user?.name?.trim() || user?.email} avatar={user?.image}>
      {deepLink ? <Outlet /> : null}
    </RosterInvitationPage>
  );
}
