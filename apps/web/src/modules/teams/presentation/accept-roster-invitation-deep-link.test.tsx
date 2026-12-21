// @vitest-environment jsdom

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
} from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  AcceptRosterInvitationRequest,
  AcceptRosterInvitationResponse,
} from "@futrob/api-contracts";
import { futrobApiError } from "@futrob/sdk/testing";
import { Route as tokenPage } from "@/routes/_app/roster-invitations/accept.$token.tsx";
import { Route as acceptPage } from "@/routes/_app/roster-invitations/accept.tsx";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { AcceptRosterInvitationDeepLink } from "./accept-roster-invitation-deep-link.tsx";
import {
  loadRosterInvitationAccept,
  resetRosterInvitationAcceptOnceForTests,
  rosterInvitationAcceptFailure,
} from "./accept-roster-invitation-once.ts";

vi.mock("@/modules/identity/auth-client.ts", () => ({
  authClient: { useSession: () => ({ data: { user: { name: "Leo Andes" } } }) },
}));

const accepted: AcceptRosterInvitationResponse = {
  id: "membership-1",
  organizationId: "org-1",
  competitionId: "comp-1",
  teamId: "team-1",
  playerProfileId: "profile-1",
  gameAccountId: null,
  role: "player",
  createdAt: "2026-08-14T22:00:00.000Z",
};

const mocks = vi.hoisted(() => ({
  accept:
    vi.fn<(input: AcceptRosterInvitationRequest) => Promise<AcceptRosterInvitationResponse>>(),
}));

vi.mock("./teams-browser-client.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./teams-browser-client.ts")>();
  return {
    ...actual,
    teamsBrowserClient: {
      ...actual.teamsBrowserClient,
      acceptRosterInvitation: (input: AcceptRosterInvitationRequest) => mocks.accept(input),
    },
  };
});

afterEach(() => {
  cleanup();
  mocks.accept.mockReset();
  resetRosterInvitationAcceptOnceForTests();
  vi.useRealTimers();
});

describe("loadRosterInvitationAccept", () => {
  it("POSTs once across concurrent loader calls, remount, and a focus-style replay", async () => {
    mocks.accept.mockResolvedValue(accepted);
    const [first, second] = await Promise.allSettled([
      loadRosterInvitationAccept("roster-token", false),
      loadRosterInvitationAccept("roster-token", false),
    ]);
    const remount = loadRosterInvitationAccept("roster-token", false);
    window.dispatchEvent(new Event("focus"));
    const afterFocus = loadRosterInvitationAccept("roster-token", false);

    for (const result of [first, second]) {
      expect(result.status).toBe("rejected");
      if (result.status === "rejected") {
        expect(isRedirect(result.reason)).toBe(true);
      }
    }
    await expect(remount).rejects.toSatisfy((error: unknown) => isRedirect(error));
    await expect(afterFocus).rejects.toSatisfy((error: unknown) => isRedirect(error));
    expect(mocks.accept).toHaveBeenCalledTimes(1);
    expect(mocks.accept).toHaveBeenCalledWith({ token: "roster-token" });
  });

  it("treats an already-accepted roster invitation as success and redirects to player", async () => {
    mocks.accept.mockResolvedValue(accepted);
    await expect(loadRosterInvitationAccept("already-accepted", false)).rejects.toSatisfy(
      (error: unknown) => isRedirect(error) && error.options.to === "/player",
    );
    expect(mocks.accept).toHaveBeenCalledTimes(1);
  });
});

describe("AcceptRosterInvitationDeepLink", () => {
  it("offers a usable retry after auto-accept is rate limited", async () => {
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
        <RosterAcceptHarness token="roster-token" />
      </StrictMode>,
    );

    expect(await screen.findByText("Podrás reintentar en 2 s.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reintentar en 2 s" })).toBeDisabled();
    expect(mocks.accept).toHaveBeenCalledTimes(1);

    void act(() => vi.advanceTimersByTime(2_000));
    fireEvent.click(screen.getByRole("button", { name: "Reintentar invitación" }));

    expect(await screen.findByText("Jugador (destino)")).toBeTruthy();
    await waitFor(() => expect(mocks.accept).toHaveBeenCalledTimes(2));
    expect(mocks.accept).toHaveBeenLastCalledWith({ token: "roster-token" });
  });

  it("redirects once under StrictMode when the roster invitation was already accepted", async () => {
    mocks.accept.mockResolvedValue(accepted);
    render(
      <StrictMode>
        <RosterAcceptHarness token="already-accepted" />
      </StrictMode>,
    );
    expect(await screen.findByText("Jugador (destino)")).toBeTruthy();
    expect(mocks.accept).toHaveBeenCalledTimes(1);
  });

  it("re-enables retry after each failed redemption", async () => {
    mocks.accept
      .mockRejectedValueOnce(futrobApiError(400, "teams.roster_invitation_invalid"))
      .mockRejectedValueOnce(futrobApiError(400, "teams.roster_invitation_invalid"));
    render(<RosterAcceptHarness token="bad-token" />);
    const retry = await screen.findByRole("button", { name: "Reintentar invitación" });
    fireEvent.click(retry);
    await waitFor(() => expect(mocks.accept).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("button", { name: "Reintentar invitación" })).toBeEnabled();
  });

  it("localizes roster deep-link errors in English when locale is en", async () => {
    mocks.accept.mockRejectedValueOnce(futrobApiError(400, "teams.roster_full"));
    render(<RosterAcceptHarness locale="en" token="full-token" />);

    expect(await screen.findByRole("heading", { name: "Join a roster" })).toBeTruthy();
    expect(await screen.findByText(/The roster is already full/)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Retry invitation" })).toBeTruthy();
  });

  it("preserves the remaining retry countdown when re-rendered with the same loader error", () => {
    vi.useFakeTimers();
    const loaderError = rosterInvitationAcceptFailure(
      futrobApiError(429, "api.rate_limited", { retryAfterSeconds: 5 }),
    );
    const onRetry = vi.fn();

    const { rerender } = render(
      <PresentationTestProvider initialLocale="en">
        <AcceptRosterInvitationDeepLink error={loaderError} onRetry={onRetry} />
      </PresentationTestProvider>,
    );

    expect(screen.getByRole("button", { name: "Retry in 5s" })).toBeDisabled();

    void act(() => vi.advanceTimersByTime(2_000));
    expect(screen.getByRole("button", { name: "Retry in 3s" })).toBeDisabled();

    rerender(
      <PresentationTestProvider initialLocale="en">
        <AcceptRosterInvitationDeepLink error={loaderError} onRetry={onRetry} retrying={false} />
      </PresentationTestProvider>,
    );

    expect(screen.getByRole("button", { name: "Retry in 3s" })).toBeDisabled();
  });
});

function RosterAcceptHarness({
  locale = "es",
  token,
}: Readonly<{ locale?: Locale; token: string }>) {
  const [router] = useState(() => {
    const rootRoute = createRootRoute({ component: Outlet });
    const pageRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/roster-invitations/accept",
      component: acceptPage.options.component,
    });
    const acceptRoute = createRoute({
      getParentRoute: () => pageRoute,
      path: "$token",
      staleTime: Infinity,
      gcTime: Infinity,
      preload: false,
      pendingComponent: () => <AcceptRosterInvitationDeepLink error={null} />,
      loader: ({ params, preload }) => loadRosterInvitationAccept(params.token, preload),
      component: tokenPage.options.component,
    });
    const destinationRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/player",
      component: () => <p>Jugador (destino)</p>,
    });
    return createRouter({
      routeTree: rootRoute.addChildren([pageRoute.addChildren([acceptRoute]), destinationRoute]),
      history: createMemoryHistory({
        initialEntries: [`/roster-invitations/accept/${token}`],
      }),
      defaultPreload: false,
    });
  });
  return (
    <PresentationTestProvider initialLocale={locale}>
      <QueryTestProvider>
        <RouterProvider router={router} />
      </QueryTestProvider>
    </PresentationTestProvider>
  );
}
