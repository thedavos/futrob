import { useState, type ReactNode } from "react";
import { Navigate, Outlet, createFileRoute, useLocation } from "@tanstack/react-router";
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
import { PendingScreen } from "@/shared/presentation/status-screen.tsx";

export const Route = createFileRoute("/_app")({
  // Signed-in area: never in search results, whatever a crawler manages to reach.
  head: () => ({ meta: [NOINDEX_META] }),
  component: AppLayout,
});

function AppLayout() {
  const location = useLocation();
  const { t } = useI18n();
  const session = authClient.useSession();

  return (
    <>
      <LiveStatusRegion />
      {session.isPending ? (
        <PendingScreen message={t("auth.session.checking")} />
      ) : session.data?.user == null ? (
        <Navigate replace search={{ redirectTo: location.pathname }} to="/login" />
      ) : (
        <PrivateContentGate>
          <SignedInAppGates>
            <Outlet />
          </SignedInAppGates>
        </PrivateContentGate>
      )}
    </>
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
    return <PendingScreen message={t("auth.session.checking")} />;
  }

  return (
    <AccountDeletionGate>
      <AuthenticatedContent>{children}</AuthenticatedContent>
    </AccountDeletionGate>
  );
}
