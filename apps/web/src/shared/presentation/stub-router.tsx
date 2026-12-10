import { useState, type ReactNode } from "react";
import type { Decorator } from "@storybook/react-vite";
import {
  RouterContextProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";

function createStubRouter(initialPath: string) {
  const rootRoute = createRootRoute();
  // One catch-all route: typed `<Link>`s build their `href` without the app's route tree.
  const anyPath = createRoute({ getParentRoute: () => rootRoute, path: "$" });
  return createRouter({
    routeTree: rootRoute.addChildren([anyPath]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
}

/**
 * Router context for rendering a page view in isolation (tests and stories): its links
 * resolve to real `href`s and render synchronously, without loaders or navigation.
 */
export function StubRouterProvider({
  children,
  initialPath = "/",
}: {
  readonly children: ReactNode;
  readonly initialPath?: string;
}) {
  const [router] = useState(() => createStubRouter(initialPath));
  return <RouterContextProvider router={router}>{children}</RouterContextProvider>;
}

/** Storybook decorator form of `StubRouterProvider`. */
export const withStubRouter: Decorator = (Story) => (
  <StubRouterProvider>
    <Story />
  </StubRouterProvider>
);
