import {
  Outlet,
  createFileRoute,
  redirect,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import type { PostAuthDestinationDto } from "@futrob/api-contracts";
import { authClient } from "@/modules/identity/auth-client.ts";
import { browserOnboardingDraftStore } from "@/modules/identity/presentation/onboarding/onboarding-draft-storage.ts";
import { OnboardingFlowProvider } from "@/modules/identity/presentation/onboarding/onboarding-flow.tsx";
import {
  competitionHandoffDestination,
  onboardingHandoffFromSearch,
  onboardingHandoffSearchSchema,
  resolveOnboardingHandoff,
} from "@/modules/identity/presentation/onboarding/onboarding-handoff.ts";
import {
  getOnboardingBootstrap,
  getOnboardingHandoffClub,
} from "@/modules/identity/server/get-onboarding-bootstrap.functions.ts";
import { RouteLoadError } from "@/shared/presentation/route-load-state.tsx";
import { PendingScreen } from "@/shared/presentation/status-screen.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

export const Route = createFileRoute("/_app/onboarding")({
  validateSearch: onboardingHandoffSearchSchema,
  loader: {
    // Read on enter only: the flow drops the handoff params once it moves to another step.
    // Blocking, so coming back never mounts the flow with a handoff an earlier entry consumed.
    staleReloadMode: "blocking",
    handler: async ({ location }) => {
      const handoff = onboardingHandoffFromSearch(location.search);
      const bootstrap = await getOnboardingBootstrap();
      const resolve = () =>
        handoff
          ? resolveOnboardingHandoff(handoff, (locator) =>
              getOnboardingHandoffClub({ data: locator }),
            )
          : Promise.resolve(null);

      if (bootstrap.destination) {
        if (handoff?.kind === "player-plus")
          throw redirect({ to: "/player/statistics", search: { plus: "manage" }, replace: true });
        if (handoff?.kind === "club")
          throw redirect({ to: "/player/game-accounts", replace: true });
        if (handoff?.kind === "organization-invitation" || handoff?.kind === "invitation") {
          throw redirect({
            to: "/invitations/accept/$plainToken",
            params: { plainToken: handoff.code },
            replace: true,
          });
        }
        const resolved = await resolve();
        if (resolved?.kind === "competition") {
          throw redirect({ ...competitionHandoffDestination(resolved), replace: true });
        }
        redirectToPostAuthDestination(bootstrap.destination);
      }

      return {
        initialStatus: bootstrap.status,
        account: bootstrap.account,
        handoff: await resolve(),
      };
    },
  },
  shouldReload: ({ cause }) => cause === "enter",
  pendingComponent: OnboardingPending,
  errorComponent: OnboardingLoadError,
  component: OnboardingLayout,
});

function OnboardingPending() {
  const { t } = useI18n();
  return <PendingScreen message={t("onboarding.loading.preparing")} />;
}

function OnboardingLoadError(props: ErrorComponentProps) {
  const { t } = useI18n();
  return (
    <RouteLoadError
      {...props}
      description={t("onboarding.loading.errorDescription")}
      title={t("onboarding.loading.error")}
    />
  );
}

function OnboardingLayout() {
  const { initialStatus, handoff } = Route.useLoaderData();
  const userId = authClient.useSession().data?.user.id;

  return (
    <OnboardingFlowProvider
      draftStore={userId ? browserOnboardingDraftStore(userId) : undefined}
      handoff={handoff}
      initialStatus={initialStatus}
      key={userId}
    >
      <Outlet />
    </OnboardingFlowProvider>
  );
}

function redirectToPostAuthDestination(destination: PostAuthDestinationDto): never {
  switch (destination.kind) {
    case "organization":
      throw redirect({
        to: "/orgs/$orgId",
        params: { orgId: destination.organizationId },
        replace: true,
      });
    case "organizationPicker":
      throw redirect({ to: "/orgs", replace: true });
    case "personal":
      throw redirect({ to: "/player", replace: true });
    case "onboarding":
      throw redirect({ to: "/onboarding/intention", replace: true });
  }
}
