import { createFileRoute, useRouter } from "@tanstack/react-router";
import { AcceptRosterInvitationDeepLink } from "@/modules/teams/presentation/accept-roster-invitation-deep-link.tsx";
import {
  forgetRosterInvitationAccept,
  loadRosterInvitationAccept,
  localizeRosterInvitationAcceptFailure,
} from "@/modules/teams/presentation/accept-roster-invitation-once.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";

export const Route = createFileRoute("/_app/roster-invitations/accept/$token")({
  ssr: false,
  preload: false,
  staleTime: Infinity,
  gcTime: Infinity,
  head: localizedHead("rosterInvitations.accept.documentTitle"),
  pendingComponent: AcceptRosterInvitationPending,
  loader: ({ params, preload }) => loadRosterInvitationAccept(params.token, preload),
  component: AcceptRosterInvitationTokenPage,
});

function AcceptRosterInvitationPending() {
  return <AcceptRosterInvitationDeepLink error={null} />;
}

function AcceptRosterInvitationTokenPage() {
  const { token } = Route.useParams();
  const result = Route.useLoaderData();
  const router = useRouter();
  const { t } = useI18n();

  if (result.kind !== "error") {
    return <AcceptRosterInvitationPending />;
  }

  return (
    <AcceptRosterInvitationDeepLink
      error={localizeRosterInvitationAcceptFailure(result.error, t)}
      onRetry={() => {
        forgetRosterInvitationAccept(token);
        void router.invalidate();
      }}
      retrying={router.state.isLoading}
    />
  );
}
