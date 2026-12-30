// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  AcceptInvitationRequest,
  OnboardingStatusDto,
  PreviewInvitationResponse,
  RedeemInvitationResponse,
} from "@futrob/api-contracts";
import { futrobApiError } from "@futrob/sdk/testing";
import { resetInvitationAcceptOnceForTests } from "@/modules/organizations/presentation/accept-invitation-once.ts";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import type { AppRouterContext } from "@/shared/presentation/query/router-context.ts";
import {
  ACCEPT_INVITATION_ROUTE_CACHE,
  AcceptInvitationDeepLinkView,
  acceptInvitationRouteLoader,
  Route as ProductionAcceptRoute,
} from "./$plainToken.tsx";

const mocks = vi.hoisted(() => ({
  useSession: vi.fn().mockReturnValue({ data: { user: { emailVerified: true } } }),
  getOnboardingStatus: vi.fn<() => Promise<OnboardingStatusDto>>(),
  previewInvitation:
    vi.fn<(input: AcceptInvitationRequest) => Promise<PreviewInvitationResponse>>(),
  acceptInvitation: vi.fn<(input: AcceptInvitationRequest) => Promise<RedeemInvitationResponse>>(),
}));

vi.mock("@/modules/identity/auth-client.ts", () => ({
  authClient: { useSession: mocks.useSession, sendVerificationEmail: vi.fn() },
}));

vi.mock("@/modules/identity/presentation/identity-browser-client.ts", () => ({
  identityBrowserClient: {
    getOnboardingStatus: () => mocks.getOnboardingStatus(),
  },
}));

vi.mock("@/modules/organizations/presentation/organizations-browser-client.ts", async (orig) => {
  const actual =
    await orig<
      typeof import("@/modules/organizations/presentation/organizations-browser-client.ts")
    >();
  return {
    ...actual,
    organizationsBrowserClient: {
      ...actual.organizationsBrowserClient,
      previewInvitation: (input: AcceptInvitationRequest) => mocks.previewInvitation(input),
      acceptInvitation: (input: AcceptInvitationRequest) => mocks.acceptInvitation(input),
    },
  };
});

afterEach(() => {
  cleanup();
  mocks.getOnboardingStatus.mockReset();
  mocks.previewInvitation.mockReset();
  mocks.acceptInvitation.mockReset();
  resetInvitationAcceptOnceForTests();
});

const completedOnboarding: OnboardingStatusDto = {
  completed: true,
  completedAt: "2026-12-01T00:00:00.000Z",
  version: 4,
  path: "player",
  currentStep: null,
};

const acceptedOrgStaff: RedeemInvitationResponse = {
  organizationId: "org-1",
  organizationName: "Liga Norte",
  role: "staff",
  competitionId: null,
  competitionName: null,
  competitionRole: null,
  destination: { kind: "organization", organizationId: "org-1" },
};

function createProductionHarness(initialEntry: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const rootRoute = createRootRouteWithContext<AppRouterContext>()({
    component: Outlet,
  });
  const appRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: "/_app",
    component: Outlet,
  });
  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/login",
    component: () => <p>Login screen</p>,
  });
  const orgRoute = createRoute({
    getParentRoute: () => appRoute,
    path: "/orgs/$orgId",
    component: () => <p>Org workspace</p>,
  });
  const acceptRoute = createRoute({
    getParentRoute: () => appRoute,
    path: "/invitations/accept/$plainToken",
    ...ACCEPT_INVITATION_ROUTE_CACHE,
    pendingComponent: ProductionAcceptRoute.options.pendingComponent,
    loader: ({ context, params, preload }) =>
      acceptInvitationRouteLoader({ context, params, preload }),
    component: function ProductionRouteWrapper() {
      const { plainToken } = acceptRoute.useParams();
      const result = acceptRoute.useLoaderData();
      return (
        <AcceptInvitationDeepLinkView
          plainToken={plainToken}
          result={result}
          routeId={acceptRoute.id}
        />
      );
    },
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([loginRoute, appRoute.addChildren([acceptRoute, orgRoute])]),
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
    defaultPreload: false,
  });
  return { queryClient, router };
}

describe("Production /_app/invitations/accept/$plainToken route (#565)", () => {
  it("does not cache a pre-login 401 and automatically redeems on return after login", async () => {
    mocks.getOnboardingStatus
      .mockRejectedValueOnce(futrobApiError(401, "api.unauthorized"))
      .mockResolvedValueOnce(completedOnboarding);
    mocks.acceptInvitation.mockResolvedValueOnce(acceptedOrgStaff);

    const { queryClient, router } = createProductionHarness("/invitations/accept/staff-tok-1");
    render(
      <QueryClientProvider client={queryClient}>
        <PresentationTestProvider initialLocale="es">
          <RouterProvider router={router} />
        </PresentationTestProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("button", { name: "Reintentar invitación" })).toBeEnabled();
    expect(mocks.acceptInvitation).not.toHaveBeenCalled();

    // Simulate redirect to /login and returning to the invitation link after signing in.
    await router.navigate({ to: "/login" });
    expect(await screen.findByText("Login screen")).toBeTruthy();

    await router.navigate({
      to: "/invitations/accept/$plainToken",
      params: { plainToken: "staff-tok-1" },
    });
    expect(await screen.findByText("Org workspace")).toBeTruthy();
    expect(mocks.acceptInvitation).toHaveBeenCalledExactlyOnceWith({ token: "staff-tok-1" });
  });

  it("prevents duplicate POSTs while a retry invalidation is in flight and clears Procesando… on failure", async () => {
    let rejectSecond!: (error: Error) => void;
    const secondAttempt = new Promise<RedeemInvitationResponse>((_resolve, reject) => {
      rejectSecond = reject;
    });
    mocks.getOnboardingStatus.mockResolvedValue(completedOnboarding);
    mocks.acceptInvitation
      .mockRejectedValueOnce(futrobApiError(409, "organizations.invitation_invalid"))
      .mockImplementationOnce(() => secondAttempt);

    const { queryClient, router } = createProductionHarness("/invitations/accept/retry-tok-1");
    render(
      <QueryClientProvider client={queryClient}>
        <PresentationTestProvider initialLocale="es">
          <RouterProvider router={router} />
        </PresentationTestProvider>
      </QueryClientProvider>,
    );

    const retryButton = await screen.findByRole("button", { name: "Reintentar invitación" });
    expect(retryButton).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Procesando…" })).toBeNull();
    expect(mocks.acceptInvitation).toHaveBeenCalledTimes(1);

    // Rapid double click during in-flight invalidation triggers only one retry POST.
    fireEvent.click(retryButton);
    fireEvent.click(retryButton);

    await waitFor(() => expect(screen.getByRole("button", { name: "Procesando…" })).toBeDisabled());
    expect(mocks.acceptInvitation).toHaveBeenCalledTimes(2);

    rejectSecond(futrobApiError(400, "organizations.invitation_revoked"));
    expect(await screen.findByText("La invitación fue revocada.")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Reintentar invitación" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Procesando…" })).toBeNull();
  });
});
