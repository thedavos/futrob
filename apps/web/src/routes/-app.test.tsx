// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { Route } from "./_app.tsx";

vi.mock("@/modules/identity/auth-client.ts", () => ({
  authClient: { useSession: () => ({ data: null, isPending: false }) },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each([
  "/player/statistics",
  "/player/statistics?club=10754&from=2026-08-10&to=2026-08-16",
  "/player/matches?club=%2210754%22&view=league&sort=oldest",
])("sends an anonymous player to login once and keeps %s", async (destination) => {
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
    <I18nProvider initialLocale="es">
      <RouterProvider router={router} />
    </I18nProvider>,
  );
  await screen.findByRole("heading", { name: "Inicia sesión" });
  expect(redirects).toHaveBeenCalledTimes(1);
  expect(router.state.location.search).toEqual({ redirectTo: destination });
});
