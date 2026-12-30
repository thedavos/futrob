// @vitest-environment jsdom

import { QueryClient } from "@tanstack/react-query";
import { StrictMode, useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  isRedirect,
  redirect,
  useRouterState,
} from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { AcceptInvitationRequest, RedeemInvitationResponse } from "@futrob/api-contracts";
import { futrobApiError } from "@futrob/sdk/testing";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import { purgeCachedIdentity } from "@/shared/presentation/query/identity-change.ts";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { AcceptInvitationDeepLink } from "./accept-invitation-deep-link.tsx";
import {
  forgetInvitationAccept,
  invitationAcceptFailure,
  loadInvitationAccept,
  resetInvitationAcceptOnceForTests,
  type InvitationAcceptLoaderResult,
} from "./accept-invitation-once.ts";

const accepted: RedeemInvitationResponse = {
  organizationId: "org-1",
  organizationName: "Org Test",
  role: "member",
  competitionId: "comp-1",
  competitionName: "Liga Test",
  competitionRole: "player",
  destination: { kind: "competition", organizationId: "org-1", competitionId: "comp-1" },
};

const acceptedOrganizationStaff: RedeemInvitationResponse = {
  organizationId: "org-1",
  organizationName: "Org Test",
  role: "staff",
  competitionId: null,
  competitionName: null,
  competitionRole: null,
  destination: { kind: "organization", organizationId: "org-1" },
};

const acceptedOrganizationMember: RedeemInvitationResponse = {
  organizationId: "org-1",
  organizationName: "Org Test",
  role: "member",
  competitionId: null,
  competitionName: null,
  competitionRole: null,
  destination: { kind: "organization", organizationId: "org-1" },
};

const mocks = vi.hoisted(() => ({
  useSession: vi.fn().mockReturnValue({ data: null }),
  resend: vi.fn(),
  accept: vi.fn<(input: AcceptInvitationRequest) => Promise<RedeemInvitationResponse>>(),
}));

vi.mock("@/modules/identity/auth-client.ts", () => ({
  authClient: { useSession: mocks.useSession, sendVerificationEmail: mocks.resend },
}));

vi.mock("./organizations-browser-client.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./organizations-browser-client.ts")>();
  return {
    ...actual,
    organizationsBrowserClient: {
      ...actual.organizationsBrowserClient,
      acceptInvitation: (input: AcceptInvitationRequest) => mocks.accept(input),
    },
  };
});

afterEach(() => {
  cleanup();
  mocks.accept.mockReset();
  mocks.resend.mockReset();
  mocks.useSession.mockReturnValue({ data: null });
  resetInvitationAcceptOnceForTests();
  vi.useRealTimers();
});

describe("loadInvitationAccept", () => {
  it("POSTs once across concurrent loader calls, remount, and a focus-style replay", async () => {
    mocks.accept.mockResolvedValue(accepted);
    const [first, second] = await Promise.allSettled([
      loadInvitationAccept("competition-token", false),
      loadInvitationAccept("competition-token", false),
    ]);
    const remount = loadInvitationAccept("competition-token", false);

    for (const result of [first, second]) {
      expect(result.status).toBe("rejected");
      if (result.status === "rejected") {
        expect(isRedirect(result.reason)).toBe(true);
      }
    }
    await expect(remount).rejects.toSatisfy((error: unknown) => isRedirect(error));
    expect(mocks.accept).toHaveBeenCalledTimes(1);
    expect(mocks.accept).toHaveBeenCalledWith({ token: "competition-token" });
  });

  it("redirects organization staff and member invitations to the organization space and notifies onAccepted (#565)", async () => {
    const onAccepted = vi.fn(async () => undefined);
    mocks.accept.mockResolvedValueOnce(acceptedOrganizationStaff);

    const staffOutcome = await loadInvitationAccept(
      "org-staff-token",
      false,
      undefined,
      onAccepted,
    ).catch((caught: unknown) => caught);
    expect(isRedirect(staffOutcome)).toBe(true);
    if (isRedirect(staffOutcome)) {
      expect(staffOutcome.options).toMatchObject({
        to: "/orgs/$orgId",
        params: { orgId: "org-1" },
        replace: true,
      });
    }
    expect(onAccepted).toHaveBeenCalledExactlyOnceWith(acceptedOrganizationStaff);

    mocks.accept.mockResolvedValueOnce(acceptedOrganizationMember);
    const memberOutcome = await loadInvitationAccept("org-member-token", false).catch(
      (caught: unknown) => caught,
    );
    expect(isRedirect(memberOutcome)).toBe(true);
    if (isRedirect(memberOutcome)) {
      expect(memberOutcome.options).toMatchObject({
        to: "/orgs/$orgId",
        params: { orgId: "org-1" },
        replace: true,
      });
    }
  });

  it("does not redeem the link when the check before accepting fails, and retries it", async () => {
    mocks.accept.mockResolvedValue(accepted);
    const check = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("status unavailable"))
      .mockImplementationOnce(async () => {
        throw redirect({
          to: "/onboarding/invitation",
          search: { invitation: "competition-token" },
        });
      });

    await expect(loadInvitationAccept("competition-token", false, check)).resolves.toMatchObject({
      kind: "error",
    });
    await expect(loadInvitationAccept("competition-token", false, check)).rejects.toSatisfy(
      (error: unknown) => isRedirect(error) && error.options.to === "/onboarding/invitation",
    );
    expect(mocks.accept).not.toHaveBeenCalled();
  });

  it("does not POST on preload", async () => {
    mocks.accept.mockResolvedValue(accepted);
    await expect(loadInvitationAccept("competition-token", true)).resolves.toEqual({
      kind: "preload",
    });
    expect(mocks.accept).not.toHaveBeenCalled();
  });

  it("treats an already-accepted invitation as success and redirects", async () => {
    mocks.accept.mockResolvedValue(accepted);
    await expect(loadInvitationAccept("already-accepted", false)).rejects.toSatisfy(
      (error: unknown) =>
        isRedirect(error) && error.options.to === "/orgs/$orgId/competitions/$competitionId",
    );
    expect(mocks.accept).toHaveBeenCalledTimes(1);
  });

  it("POSTs again only after an explicit retry forget", async () => {
    mocks.accept
      .mockRejectedValueOnce(
        futrobApiError(429, "api.rate_limited", {
          requestId: "2170e2f6-a47e-4338-83c3-27c054630800",
          retryAfterSeconds: 2,
        }),
      )
      .mockResolvedValueOnce(accepted);

    const limited = await loadInvitationAccept("competition-token", false);
    expect(limited).toEqual({
      kind: "error",
      error: {
        kind: "catalog",
        messageKey: "invitations.accept.rateLimited",
        requestId: "2170e2f6-a47e-4338-83c3-27c054630800",
        retryAfterSeconds: 2,
      },
    });
    await expect(loadInvitationAccept("competition-token", false)).resolves.toEqual(limited);
    expect(mocks.accept).toHaveBeenCalledTimes(1);

    forgetInvitationAccept("competition-token");
    await expect(loadInvitationAccept("competition-token", false)).rejects.toSatisfy(
      (error: unknown) => isRedirect(error),
    );
    expect(mocks.accept).toHaveBeenCalledTimes(2);
  });

  it("clears cached redemption outcomes when identity changes so a second actor POSTs fresh (#565)", async () => {
    mocks.accept.mockResolvedValue(acceptedOrganizationStaff);
    const queryClient = new QueryClient();

    await expect(loadInvitationAccept("multi-org-token", false)).rejects.toSatisfy(
      (error: unknown) => isRedirect(error),
    );
    expect(mocks.accept).toHaveBeenCalledTimes(1);

    purgeCachedIdentity(queryClient);

    await expect(loadInvitationAccept("multi-org-token", false)).rejects.toSatisfy(
      (error: unknown) => isRedirect(error),
    );
    expect(mocks.accept).toHaveBeenCalledTimes(2);
  });
});

describe("AcceptInvitationDeepLink", () => {
  it("offers verification without sharing or automatically redeeming the invitation", async () => {
    const email = "recipient@example.test";
    mocks.useSession.mockReturnValue({
      data: { user: { email, emailVerified: false } },
      refetch: vi.fn().mockResolvedValue(undefined),
    });
    mocks.resend.mockResolvedValue({ error: null });
    mocks.accept
      .mockRejectedValueOnce(futrobApiError(409, "organizations.invitation_invalid"))
      .mockResolvedValueOnce(accepted);
    render(<InvitationAcceptHarness token="directed-test" />);
    fireEvent.click(await screen.findByRole("button", { name: "Reenviar enlace" }));
    expect(await screen.findByText(/Te enviamos otro enlace/)).toBeTruthy();
    expect(screen.getByText(/vuelve a esta pestaña para reintentar/)).toBeTruthy();
    expect(screen.queryByText("La invitación ya no es válida.")).toBeNull();
    expect(mocks.resend).toHaveBeenCalledWith({ email, callbackURL: "/verify-email" });
    expect(mocks.accept).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar invitación" }));
    expect(await screen.findByText("Copa (destino)")).toBeTruthy();
    expect(mocks.accept).toHaveBeenCalledTimes(2);
    expect(mocks.accept).toHaveBeenLastCalledWith({ token: "directed-test" });
  });

  it("refreshes the email status before showing another rejection after verification elsewhere", async () => {
    const email = "other@example.test";
    const refetch = vi.fn(async () => {
      mocks.useSession.mockReturnValue({ data: { user: { email, emailVerified: true } } });
    });
    mocks.useSession.mockReturnValue({ data: { user: { email, emailVerified: false } }, refetch });
    mocks.accept.mockRejectedValue(futrobApiError(409, "organizations.invitation_invalid"));
    render(<InvitationAcceptHarness token="other-recipient" />);
    await screen.findByRole("button", { name: "Reenviar enlace" });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar invitación" }));
    await waitFor(() => expect(mocks.accept).toHaveBeenCalledTimes(2));
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("La invitación ya no es válida.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reenviar enlace" })).toBeNull();
  });

  it("keeps invalid links generic for verified accounts", async () => {
    mocks.useSession.mockReturnValue({
      data: { user: { email: "recipient@example.test", emailVerified: true } },
    });
    mocks.accept.mockRejectedValueOnce(futrobApiError(409, "organizations.invitation_invalid"));
    render(<InvitationAcceptHarness token="invalid-test" />);
    expect(await screen.findByText("La invitación ya no es válida.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reenviar enlace" })).toBeNull();
  });

  it("keeps the token available for manual retry after rate limiting", async () => {
    mocks.accept
      .mockRejectedValueOnce(
        futrobApiError(429, "api.rate_limited", {
          requestId: "2170e2f6-a47e-4338-83c3-27c054630800",
          retryAfterSeconds: 2,
        }),
      )
      .mockResolvedValueOnce(accepted);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(
      <StrictMode>
        <InvitationAcceptHarness token="competition-token" />
      </StrictMode>,
    );

    expect(await screen.findByText("Podrás reintentar en 2 s.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reintentar en 2 s" })).toBeDisabled();
    expect(mocks.accept).toHaveBeenCalledTimes(1);

    void act(() => vi.advanceTimersByTime(2_000));
    fireEvent.click(screen.getByRole("button", { name: "Reintentar invitación" }));

    expect(await screen.findByText("Copa (destino)")).toBeTruthy();
    await waitFor(() => expect(mocks.accept).toHaveBeenCalledTimes(2));
    expect(mocks.accept).toHaveBeenLastCalledWith({ token: "competition-token" });
  });

  it("redirects once under StrictMode when the invitation was already accepted", async () => {
    mocks.accept.mockResolvedValue(accepted);
    render(
      <StrictMode>
        <InvitationAcceptHarness token="already-accepted" />
      </StrictMode>,
    );

    expect(await screen.findByText("Copa (destino)")).toBeTruthy();
    expect(mocks.accept).toHaveBeenCalledTimes(1);
  });

  it("clears the progress indicator after a deep-link error and exposes an enabled retry button (#565)", async () => {
    mocks.accept.mockRejectedValueOnce(futrobApiError(400, "organizations.invitation_revoked"));
    render(<InvitationAcceptHarness token="revoked-token" />);

    expect(await screen.findByText("La invitación fue revocada.")).toBeTruthy();
    const retryButton = await screen.findByRole("button", { name: "Reintentar invitación" });
    expect(retryButton).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Procesando…" })).toBeNull();
  });

  it("redirects an organization staff deep link to the organization workspace (#565)", async () => {
    mocks.accept.mockResolvedValueOnce(acceptedOrganizationStaff);
    render(<InvitationAcceptHarness token="org-staff-link" />);

    expect(await screen.findByText("Organización (destino)")).toBeTruthy();
    expect(mocks.accept).toHaveBeenCalledExactlyOnceWith({ token: "org-staff-link" });
  });

  it("localizes error and retry copy in English when locale is en", async () => {
    mocks.accept.mockRejectedValueOnce(futrobApiError(400, "organizations.invitation_expired"));
    render(<InvitationAcceptHarness locale="en" token="expired-token" />);

    expect(await screen.findByRole("heading", { name: "Accept invitation" })).toBeTruthy();
    expect(screen.getByText("The invitation has expired.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry invitation" })).toBeEnabled();
  });

  it("preserves the remaining retry countdown when re-rendered with the same loader error", () => {
    vi.useFakeTimers();
    const loaderError = invitationAcceptFailure(
      futrobApiError(429, "api.rate_limited", { retryAfterSeconds: 5 }),
    );
    const onRetry = vi.fn();

    const { rerender } = render(
      <PresentationTestProvider initialLocale="en">
        <AcceptInvitationDeepLink error={loaderError} onRetry={onRetry} />
      </PresentationTestProvider>,
    );

    expect(screen.getByRole("button", { name: "Retry in 5s" })).toBeDisabled();

    void act(() => vi.advanceTimersByTime(2_000));
    expect(screen.getByRole("button", { name: "Retry in 3s" })).toBeDisabled();

    rerender(
      <PresentationTestProvider initialLocale="en">
        <AcceptInvitationDeepLink error={loaderError} onRetry={onRetry} retrying={false} />
      </PresentationTestProvider>,
    );

    expect(screen.getByRole("button", { name: "Retry in 3s" })).toBeDisabled();
  });
});

function InvitationAcceptHarness({
  locale = "es",
  token,
}: Readonly<{ locale?: Locale; token: string }>) {
  const [router] = useState(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    const acceptRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/invitations/accept/$plainToken",
      staleTime: Infinity,
      gcTime: Infinity,
      preload: false,
      pendingComponent: () => <AcceptInvitationDeepLink error={null} />,
      loader: ({ params, preload }) => loadInvitationAccept(params.plainToken, preload),
      component: function AcceptPage() {
        const { plainToken } = acceptRoute.useParams();
        const result = acceptRoute.useLoaderData() as InvitationAcceptLoaderResult;
        const retrying = useRouterState({ select: (state) => state.isLoading });
        if (result.kind !== "error") return <AcceptInvitationDeepLink error={null} />;
        return (
          <AcceptInvitationDeepLink
            error={result.error}
            onRetry={() => {
              forgetInvitationAccept(plainToken);
              void router.invalidate();
            }}
            retrying={retrying}
          />
        );
      },
    });
    const destinationRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId/competitions/$competitionId",
      component: () => <p>Copa (destino)</p>,
    });
    const organizationRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/orgs/$orgId",
      component: () => <p>Organización (destino)</p>,
    });
    return createRouter({
      routeTree: rootRoute.addChildren([acceptRoute, destinationRoute, organizationRoute]),
      history: createMemoryHistory({ initialEntries: [`/invitations/accept/${token}`] }),
      defaultPreload: false,
    });
  });
  return (
    <PresentationTestProvider initialLocale={locale}>
      <RouterProvider router={router} />
    </PresentationTestProvider>
  );
}
