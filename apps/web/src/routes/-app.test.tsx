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

it("sends an anonymous player to login once and keeps the original return path", async () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  const root = createRootRoute();
  const app = createRoute({
    getParentRoute: () => root,
    id: "_app",
    component: Route.options.component,
  });
  const player = createRoute({ getParentRoute: () => app, path: "player/statistics" });
  const login = createRoute({
    getParentRoute: () => root,
    path: "login",
    component: () => <h1>Inicia sesión</h1>,
  });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([player]), login]),
    history: createMemoryHistory({ initialEntries: ["/player/statistics"] }),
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
  expect(router.state.location.search).toEqual({ redirectTo: "/player/statistics" });
});
