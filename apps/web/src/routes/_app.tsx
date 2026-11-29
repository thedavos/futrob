import type { ReactNode } from "react";
import { Navigate, Outlet, createFileRoute, useLocation } from "@tanstack/react-router";
import { NOINDEX_META } from "@/shared/infrastructure/seo/crawl-policy.ts";
import { authClient } from "@/modules/identity/auth-client.ts";
import { AccountDeletionGate } from "@/modules/identity/presentation/account-deletion-gate.tsx";
import { useOnboardingStatusQuery } from "@/modules/identity/presentation/identity-queries.ts";
import { PrivateContentGate } from "@/modules/identity/presentation/private-content-gate.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LiveStatusRegion } from "@/shared/presentation/live-status-region.tsx";
import {
  AuthenticatedContent,
  useIsBareAuthenticatedRoute,
} from "@/shared/presentation/shell/authenticated-content.tsx";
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
 * Starts onboarding status in parallel with the account-deletion check so opening the shell
 * avoids a second serial round-trip, while keeping AccountDeletionGate strictly first (ADR-0030):
 * nothing renders from it until the gate opens. Bare routes skip it: they never mount the shell's
 * onboarding gate, and `/onboarding` seeds the status from its own loader.
 */
function SignedInAppGates({ children }: { readonly children: ReactNode }) {
  useOnboardingStatusQuery(!useIsBareAuthenticatedRoute());
  return (
    <AccountDeletionGate>
      <AuthenticatedContent>{children}</AuthenticatedContent>
    </AccountDeletionGate>
  );
}
