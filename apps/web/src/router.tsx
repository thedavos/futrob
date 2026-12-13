import { getScrollRestorationKey } from "@/shared/presentation/scroll-restoration.ts";
import type {} from "@tanstack/react-start";
import { createRouter } from "@tanstack/react-router";
import { createAppQueryClient } from "@/shared/presentation/query/create-query-client.ts";
import { routeTree } from "./routeTree.gen.ts";

export function getRouter() {
  const queryClient = createAppQueryClient();
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    scrollRestoration: true,
    getScrollRestorationKey,
  });
}

declare module "@tanstack/react-router" {
  interface HistoryState {
    playerListScrollKey?: string;
  }
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
