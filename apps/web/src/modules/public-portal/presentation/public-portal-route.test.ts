// @vitest-environment jsdom

import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { describe, expect, it, vi } from "vite-plus/test";
import type { PortalRead } from "./public-portal-model.ts";
import { sectionData } from "./public-portal-route.tsx";

type Read = PortalRead<{ readonly value: string }>;

const ready = (value: string): Read => ({ status: "ready", data: { value } });
const failed: Read = { status: "error" } as Read;

/**
 * A portal-like tree: `/` stands in for another tab and `SECTION` for a cached portal section.
 * The section borrows a registered path so navigation type-checks against the app's router.
 */
const SECTION = "/pricing";

function portalRouter(
  loader: (preload: boolean) => unknown,
  options?: { readonly preload?: boolean; readonly staleTime?: number },
) {
  const rootRoute = createRootRoute();
  const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: "/" });
  const sectionRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: SECTION,
    preload: options?.preload,
    staleTime: options?.staleTime ?? 30_000,
    loader: ({ preload }) => loader(preload),
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, sectionRoute]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
    defaultPreload: "intent",
  });
  const section = () => router.state.matches.find((match) => match.routeId === SECTION);
  return { router, section };
}

describe("portal section loaders", () => {
  it("reads again on the click when the hover preload failed", async () => {
    let read = failed;
    const loader = vi.fn(() => sectionData(read));
    const { router, section } = portalRouter(loader);
    await router.load();

    await router.preloadRoute({ to: SECTION });
    read = ready("recovered");
    await router.navigate({ to: SECTION });

    expect(loader).toHaveBeenCalledTimes(2);
    expect(section()?.loaderData).toEqual({ value: "recovered" });
  });

  it("reads again when the visitor returns to a failed tab within the cache window", async () => {
    let read = failed;
    const loader = vi.fn(() => sectionData(read));
    const { router, section } = portalRouter(loader);
    await router.load();

    await router.navigate({ to: SECTION });
    expect(section()?.status).toBe("error");
    await router.navigate({ to: "/" });
    read = ready("recovered");
    await router.navigate({ to: SECTION });

    expect(loader).toHaveBeenCalledTimes(2);
    expect(section()?.loaderData).toEqual({ value: "recovered" });
  });

  it("still reuses a successful read within the cache window", async () => {
    const loader = vi.fn(() => sectionData(ready("standings")));
    const { router } = portalRouter(loader);
    await router.load();

    await router.navigate({ to: SECTION });
    await router.navigate({ to: "/" });
    await router.navigate({ to: SECTION });

    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("keeps partial teams data when hover preload overlaps navigation and standings fails", async () => {
    let resolveStandings: (read: Read) => void = () => {};
    const standingsPending = new Promise<Read>((resolve) => {
      resolveStandings = resolve;
    });
    const loader = vi.fn(async () => {
      const teamsRead = ready("teams-list");
      const standingsRead = await standingsPending;
      const { value: teams } = sectionData(teamsRead);
      return {
        teams,
        standings: standingsRead.status === "ready" ? standingsRead.data.value : null,
      };
    });
    const { router, section } = portalRouter(loader, { preload: false, staleTime: 0 });
    await router.load();

    // Hover preload is skipped for partial-degradation routes; clicking starts the real load.
    const preloadPromise = router.preloadRoute({ to: SECTION });
    const navigatePromise = router.navigate({ to: SECTION });
    resolveStandings(failed);
    await Promise.all([preloadPromise, navigatePromise]);

    expect(loader).toHaveBeenCalledTimes(1);
    expect(section()?.status).toBe("success");
    expect(section()?.loaderData).toEqual({ teams: "teams-list", standings: null });
  });
});
