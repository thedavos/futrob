// @vitest-environment jsdom

import { createContext, use } from "react";
import type { AccountDeletionStatusDto } from "@futrob/api-contracts";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import type { OnboardingAccount } from "@/modules/identity/server/get-onboarding-bootstrap.functions.ts";
import { createAppQueryClient } from "@/shared/presentation/query/create-query-client.ts";
import { identityBrowserClient } from "@/modules/identity/presentation/identity-browser-client.ts";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useLocation,
} from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { AppToastProvider } from "@/shared/presentation/app-toast-provider.tsx";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { OnboardingCompletedGate } from "@/modules/identity/presentation/onboarding-completed-gate.tsx";
import { Route } from "./_app.tsx";

const Session = createContext<{
  data: { actorId: string; user: { id: string } } | null;
  isPending: boolean;
  error?: { status: number };
  refetch?: () => void;
}>({ data: null, isPending: false });
vi.mock("@/modules/identity/auth-client.ts", () => ({
  authClient: { useSession: () => use(Session) },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each([
  ["/player/statistics", undefined],
  ["/player/statistics?club=10754&from=2026-08-10&to=2026-08-16", undefined],
  ["/player/matches?club=%2210754%22&view=league&sort=oldest", undefined],
  ["/player/matches", { status: 401 }],
] as const)("sends an anonymous player to login once and keeps %s", async (destination, error) => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  const root = createRootRoute();
  const app = createRoute({
    getParentRoute: () => root,
    id: "_app",
    component: Route.options.component,
  });
  const player = createRoute({ getParentRoute: () => app, path: "player/statistics" });
  const matches = createRoute({ getParentRoute: () => app, path: "player/matches" });
  const login = createRoute({
    getParentRoute: () => root,
    path: "login",
    component: () => <h1>Inicia sesión</h1>,
  });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([player, matches]), login]),
    history: createMemoryHistory({ initialEntries: [destination] }),
  });
  const navigate = router.navigate;
  // Bound a repeated redirect so a regression cannot lock the test runner.
  const redirects = vi
    .spyOn(router, "navigate")
    .mockImplementationOnce(navigate)
    .mockResolvedValue(undefined);
  render(
    <Session value={{ data: null, isPending: false, error }}>
      <I18nProvider initialLocale="es">
        <RouterProvider router={router} />
      </I18nProvider>
    </Session>,
  );
  await screen.findByRole("heading", { name: "Inicia sesión" });
  expect(redirects).toHaveBeenCalledTimes(1);
  expect(router.state.location.search).toEqual({ redirectTo: destination });
});

describe("onboarding access", () => {
  it("redirects an incomplete account only once while the onboarding loader is pending", async () => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    function ProtectedPage() {
      // The shell still renders the previous match when the location changes.
      const location = useLocation();
      return <OnboardingCompletedGate>{location.pathname}</OnboardingCompletedGate>;
    }
    const root = createRootRoute();
    const player = createRoute({
      getParentRoute: () => root,
      path: "player",
      component: ProtectedPage,
    });
    let finishLoading!: () => void;
    const pending = new Promise<void>((resolve) => {
      finishLoading = resolve;
    });
    const onboarding = createRoute({
      getParentRoute: () => root,
      path: "onboarding",
      loader: () => pending,
      component: () => <h1>Inicio</h1>,
    });
    const router = createRouter({
      routeTree: root.addChildren([player, onboarding]),
      history: createMemoryHistory({ initialEntries: ["/player"] }),
    });
    const navigate = router.navigate;
    const redirects = vi
      .spyOn(router, "navigate")
      .mockImplementationOnce(navigate)
      .mockResolvedValue(undefined);
    const client = createAppQueryClient();
    client.setQueryData(queryKeys.identity.onboardingStatus(), { completed: false });
    render(
      <QueryClientProvider client={client}>
        <I18nProvider initialLocale="es">
          <AppToastProvider>
            <RouterProvider router={router} />
          </AppToastProvider>
        </I18nProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(router.state.location.pathname).toBe("/onboarding"));
    finishLoading();
    await screen.findByRole("heading", { name: "Inicio" });
    expect(redirects).toHaveBeenCalledTimes(1);
  });

  function openReview(preload: OnboardingAccount | null) {
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    const root = createRootRoute();
    const app = createRoute({
      getParentRoute: () => root,
      id: "_app",
      component: Route.options.component,
    });
    const onboarding = createRoute({
      getParentRoute: () => app,
      path: "onboarding",
      loader: () => ({ account: preload }),
      component: () => <h1>Confirmar</h1>,
    });
    const router = createRouter({
      routeTree: root.addChildren([app.addChildren([onboarding])]),
      history: createMemoryHistory({ initialEntries: ["/onboarding?intent=player-plus"] }),
    });
    const client = createAppQueryClient();
    client.setDefaultOptions({ queries: { retry: false, staleTime: 30_000 } });
    let finishRetry!: () => void;
    const retry = new Promise<void>((resolve) => {
      finishRetry = resolve;
    });
    const refetch = vi.fn(() => retry);
    const tree = (pending: boolean, failed = false, cached = false) => (
      <Session
        value={{
          data:
            pending || (failed && !cached) ? null : { actorId: "actor-a", user: { id: "user-a" } },
          isPending: pending,
          error: failed ? { status: 500 } : undefined,
          refetch,
        }}
      >
        <QueryClientProvider client={client}>
          <I18nProvider initialLocale="es">
            <AppToastProvider>
              <RouterProvider router={router} />
            </AppToastProvider>
          </I18nProvider>
        </QueryClientProvider>
      </Session>
    );
    const view = render(tree(true));
    return {
      client,
      router,
      refetch,
      finishRetry,
      failSession: (cached: boolean) => view.rerender(tree(false, true, cached)),
      confirmSession: () => view.rerender(tree(false)),
    };
  }

  const active: AccountDeletionStatusDto = { deletion: { status: "active" }, blockers: [] };
  const scheduled: AccountDeletionStatusDto = {
    deletion: {
      status: "scheduled",
      requestedAt: "2026-11-10T09:00:00.000Z",
      scheduledFor: "2026-12-10T09:00:00.000Z",
    },
    blockers: [],
  };

  it.each([false, true])(
    "keeps the destination private and retries a session outage (cached %s)",
    async (cached) => {
      const view = openReview({ actorId: "actor-a", checkedAt: Date.now(), status: active });
      await screen.findByText("Verificando tu sesión…");
      view.failSession(cached);
      expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo verificar tu acceso");
      expect(screen.queryByText("Confirmar")).toBeNull();
      expect(view.router.state.location.href).toBe("/onboarding?intent=player-plus");
      fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(view.refetch).toHaveBeenCalledOnce();
      // Better Auth clears the error immediately and can retain the last identity during refetch.
      if (cached) view.confirmSession();
      expect(screen.getByText("Verificando tu sesión…")).toBeVisible();
      expect(screen.queryByText("Confirmar")).toBeNull();
      view.confirmSession();
      await act(async () => view.finishRetry());
      expect(await screen.findByRole("heading", { name: "Confirmar" })).toBeVisible();
    },
  );

  it("keeps the same live status from the pending session through an uncached account check", async () => {
    let resolve!: (status: AccountDeletionStatusDto) => void;
    const read = new Promise<AccountDeletionStatusDto>((done) => {
      resolve = done;
    });
    vi.spyOn(identityBrowserClient, "getAccountDeletion").mockReturnValue(read);
    const view = openReview(null);
    const original = (await screen.findByText("Verificando tu sesión…")).closest('[role="status"]');
    view.confirmSession();
    const next = (await screen.findByText("Preparando tu cuenta…")).closest('[role="status"]');
    expect(original).toBeInTheDocument();
    expect(next).toBe(original);
    expect(screen.queryByRole("heading")).toBeNull();
    resolve(active);
    expect(await screen.findByRole("heading", { name: "Confirmar" })).toBeVisible();
    expect(original).not.toBeInTheDocument();
  });

  it("uses the confirmed actor's server read once and rechecks after an identity reset", async () => {
    const get = vi.spyOn(identityBrowserClient, "getAccountDeletion").mockResolvedValue(scheduled);
    const view = openReview({ actorId: "actor-a", checkedAt: Date.now(), status: active });
    await screen.findByText("Verificando tu sesión…");
    view.confirmSession();
    await screen.findByRole("heading", { name: "Confirmar" });
    expect(get).not.toHaveBeenCalled();
    await act(() => view.client.resetQueries());
    expect(await screen.findByRole("heading", { name: /Tu cuenta se eliminará/ })).toBeVisible();
    expect(get).toHaveBeenCalledOnce();
  });

  it("keeps the cancellation path for a scheduled account from the server", async () => {
    const get = vi.spyOn(identityBrowserClient, "getAccountDeletion").mockResolvedValue(active);
    const view = openReview({ actorId: "actor-a", checkedAt: Date.now(), status: scheduled });
    await screen.findByText("Verificando tu sesión…");
    view.confirmSession();
    expect(await screen.findByRole("button", { name: "Cancelar eliminación" })).toBeVisible();
    expect(screen.queryByText("Confirmar")).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  it("does not open a cached active account after the server reports a scheduled deletion", async () => {
    const view = openReview({ actorId: "actor-a", checkedAt: Date.now(), status: scheduled });
    await screen.findByText("Verificando tu sesión…");
    const previous = new Date();
    previous.setSeconds(previous.getSeconds() - 2);
    view.client.setQueryData(queryKeys.identity.accountDeletion(), active, {
      updatedAt: previous.getTime(),
    });
    view.confirmSession();
    expect(await screen.findByRole("button", { name: "Cancelar eliminación" })).toBeVisible();
    expect(screen.queryByText("Confirmar")).toBeNull();
  });

  it.each(["another actor", "expired", "future"])(
    "does not open access from a snapshot for %s",
    async (kind) => {
      const get = vi
        .spyOn(identityBrowserClient, "getAccountDeletion")
        .mockRejectedValueOnce(new Error("unavailable"))
        .mockResolvedValueOnce(active);
      const view = openReview({
        actorId: kind === "another actor" ? "actor-b" : "actor-a",
        checkedAt:
          kind === "expired" ? 0 : kind === "future" ? Number.MAX_SAFE_INTEGER : Date.now(),
        status: active,
      });
      await screen.findByText("Verificando tu sesión…");
      view.confirmSession();
      expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo verificar tu acceso");
      expect(screen.queryByText("Confirmar")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(await screen.findByText("Confirmar")).toBeVisible();
      expect(get).toHaveBeenCalledTimes(2);
    },
  );
});
