import { useRef, useState } from "react";
import { createFileRoute, useRouter, useRouterState } from "@tanstack/react-router";
import { handOffInvitationToOnboarding } from "@/modules/identity/presentation/onboarding/onboarding-handoff.ts";
import { AcceptInvitationDeepLink } from "@/modules/organizations/presentation/accept-invitation-deep-link.tsx";
import {
  forgetInvitationAccept,
  loadInvitationAccept,
  type InvitationAcceptLoaderResult,
} from "@/modules/organizations/presentation/accept-invitation-once.ts";
import { localizedHead } from "@/shared/presentation/i18n/localized-head.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import type { AppRouterContext } from "@/shared/presentation/query/router-context.ts";

// Never pin a pre-login 401 or stale error across redirects; `acceptInvitationOnce` guards duplicate POSTs.
export const ACCEPT_INVITATION_ROUTE_CACHE = {
  preload: false,
  staleTime: 0,
  gcTime: 0,
} as const;

export function acceptInvitationRouteLoader({
  context,
  params,
  preload,
}: Readonly<{
  context: AppRouterContext;
  params: Readonly<{ plainToken: string }>;
  preload: boolean;
}>): Promise<InvitationAcceptLoaderResult> {
  return loadInvitationAccept(
    params.plainToken,
    preload,
    () => handOffInvitationToOnboarding(params.plainToken),
    async () => {
      await Promise.all([
        context.queryClient.invalidateQueries({ queryKey: queryKeys.organizations.mine() }),
        context.queryClient.invalidateQueries({
          queryKey: queryKeys.organizations.postAuthDestination(),
        }),
        context.queryClient.invalidateQueries({ queryKey: queryKeys.competitions.mine() }),
        context.queryClient.invalidateQueries({ queryKey: queryKeys.authorization.all }),
      ]);
    },
  );
}

export const Route = createFileRoute("/_app/invitations/accept/$plainToken")({
  ssr: false,
  ...ACCEPT_INVITATION_ROUTE_CACHE,
  head: localizedHead("invitations.accept.title"),
  pendingComponent: AcceptInvitationPending,
  loader: ({ context, params, preload }) =>
    acceptInvitationRouteLoader({ context, params, preload }),
  component: AcceptInvitationDeepLinkPage,
});

function AcceptInvitationPending() {
  return <AcceptInvitationDeepLink error={null} />;
}

export function AcceptInvitationDeepLinkView({
  plainToken,
  result,
  routeId,
}: Readonly<{
  plainToken: string;
  result: InvitationAcceptLoaderResult;
  routeId: string;
}>) {
  const router = useRouter();
  const retryingRef = useRef(false);
  const [invalidating, setInvalidating] = useState(false);
  const loaderBusy = useRouterState({
    select: (state) =>
      state.isLoading ||
      state.matches.some((match) => match.routeId === routeId && match.isFetching !== false),
  });
  const retrying = loaderBusy || invalidating;

  if (result.kind !== "error") {
    return <AcceptInvitationPending />;
  }

  return (
    <AcceptInvitationDeepLink
      error={result.error}
      onRetry={() => {
        if (retryingRef.current || retrying) return;
        retryingRef.current = true;
        setInvalidating(true);
        forgetInvitationAccept(plainToken);
        void router.invalidate().finally(() => {
          retryingRef.current = false;
          setInvalidating(false);
        });
      }}
      retrying={retrying}
    />
  );
}

function AcceptInvitationDeepLinkPage() {
  const { plainToken } = Route.useParams();
  const result = Route.useLoaderData();
  return (
    <AcceptInvitationDeepLinkView plainToken={plainToken} result={result} routeId={Route.id} />
  );
}
