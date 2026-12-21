import { useState, type ReactNode } from "react";
import {
  Navigate,
  Outlet,
  createFileRoute,
  useLocation,
  useMatch,
  useRouter,
} from "@tanstack/react-router";
import { NOINDEX_META } from "@/shared/infrastructure/seo/crawl-policy.ts";
import { authClient } from "@/modules/identity/auth-client.ts";
import { AccountDeletionGate } from "@/modules/identity/presentation/account-deletion-gate.tsx";
import { useMeBootstrapQuery } from "@/modules/identity/presentation/identity-queries.ts";
import { PrivateContentGate } from "@/modules/identity/presentation/private-content-gate.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LiveStatusRegion } from "@/shared/presentation/live-status-region.tsx";
import {
  AuthenticatedContent,
  useIsBareAuthenticatedRoute,
} from "@/shared/presentation/shell/authenticated-content.tsx";
import {
  WORKSPACE_SELECTION_KIND,
  workspaceSelectionFromPathname,
} from "@/shared/presentation/shell/workspace-selection.ts";
import { PersistedQueries } from "@/shared/presentation/query/persistence/persisted-queries.tsx";
import { SessionActorContext, sessionActorId } from "@/shared/presentation/query/session-actor.ts";
import {
  AccessPendingHost,
  FailedScreen,
  PendingScreen,
} from "@/shared/presentation/status-screen.tsx";

export const Route = createFileRoute("/_app")({
  // Signed-in area: never in search results, whatever a crawler manages to reach.
  head: () => ({ meta: [NOINDEX_META] }),
  component: AppLayout,
});

function LoginRedirect() {
  const router = useRouter();
  // Only capture the protected path at sign-out. Subscribing to the pending login
  // location would restart the redirect before the auth layout mounts.
  const [redirectTo] = useState(() => {
    const { pathname, searchStr } = router.state.location;
    return pathname + searchStr;
  });
  return <Navigate replace search={{ redirectTo }} to="/login" />;
}

function AppLayout() {
  const { t } = useI18n();
  const session = authClient.useSession();
  // While refetching, Better Auth can clear the error before replacing a cached identity.
  const [retrying, setRetrying] = useState(false);
  const checking = session.isPending || retrying;
  async function retrySession() {
    setRetrying(true);
    try {
      await session.refetch();
    } finally {
      setRetrying(false);
    }
  }

  return (
    <AccessPendingHost initialMessage={checking ? t("auth.session.checking") : null}>
      <LiveStatusRegion />
      {checking ? (
        <PendingScreen message={t("auth.session.checking")} />
      ) : session.error && session.error.status !== 401 ? (
        <FailedScreen
          title={t("auth.session.checkFailed")}
          description={t("auth.session.checkFailedDescription")}
          retryLabel={t("common.retry")}
          onRetry={() => void retrySession()}
        />
      ) : session.error || session.data?.user == null ? (
        <LoginRedirect />
      ) : (
        <PrivateContentGate>
          <SessionActorContext value={sessionActorId.parse(session.data)}>
            {/* Inside the gate: restores only once the session and its actor are confirmed. */}
            <PersistedQueries actorId={sessionActorId.parse(session.data)} />
            <SignedInAppGates>
              <Outlet />
            </SignedInAppGates>
          </SessionActorContext>
        </PrivateContentGate>
      )}
    </AccessPendingHost>
  );
}

/**
 * Loads the authenticated shell bootstrap (`GET /api/v1/me/bootstrap`) in one round-trip and
 * seeds every shell query cache before mounting AccountDeletionGate (ADR-0030) and the shell.
 * Bare routes skip it: they never mount the shell's onboarding gate, and `/onboarding` seeds
 * status from its own loader.
 */
function SignedInAppGates({ children }: { readonly children: ReactNode }) {
  const { t } = useI18n();
  const isBare = useIsBareAuthenticatedRoute();
  const onboarding = useMatch({
    from: "/_app/onboarding",
    shouldThrow: false,
    select: (match) => match.loaderData?.account,
  });
  const location = useLocation();
  const [initialScope] = useState(() => {
    const fromPath = workspaceSelectionFromPathname(location.pathname);
    if (fromPath?.kind === WORKSPACE_SELECTION_KIND.organization) {
      return { organizationId: fromPath.organizationId };
    }
    if (fromPath?.kind === WORKSPACE_SELECTION_KIND.competition) {
      return {
        organizationId: fromPath.organizationId ?? undefined,
        competitionId: fromPath.competitionId,
      };
    }
    return {};
  });
  const bootstrap = useMeBootstrapQuery(!isBare, initialScope);

  if (!isBare && bootstrap.isPending) {
    return <PendingScreen message={t("auth.session.preparingSpace")} />;
  }

  return (
    <AccountDeletionGate account={onboarding}>
      <AuthenticatedContent>{children}</AuthenticatedContent>
    </AccountDeletionGate>
  );
}
