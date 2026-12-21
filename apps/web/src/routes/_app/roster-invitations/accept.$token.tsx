import { createFileRoute, useRouter, useRouterState } from "@tanstack/react-router";
import { AcceptRosterInvitationDeepLink } from "@/modules/teams/presentation/accept-roster-invitation-deep-link.tsx";
import {
  forgetRosterInvitationAccept,
  loadRosterInvitationAccept,
} from "@/modules/teams/presentation/accept-roster-invitation-once.ts";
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
  const retrying = useRouterState({ select: (state) => state.isLoading });

  if (result.kind !== "error") {
    return <AcceptRosterInvitationPending />;
  }

  return (
    <AcceptRosterInvitationDeepLink
      error={result.error}
      onRetry={() => {
        forgetRosterInvitationAccept(token);
        void router.invalidate();
      }}
      retrying={retrying}
    />
  );
}
