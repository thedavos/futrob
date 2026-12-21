import { ClubAssociationFeedback } from "./club-association-feedback.tsx";
import { useMemo, type ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { applyProps, typography, useExternalSync } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LiveStatusRegion } from "@/shared/presentation/live-status-region.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { searchStoryExternalClubs } from "@/modules/game-data/presentation/game-data-story-client.ts";
import { configureExternalClubSearch } from "@/modules/game-data/presentation/search-external-clubs.ts";
import { configurePlayerStory, type PlayerStoryState } from "./player-story-client.ts";

const styles = stylex.create({
  stub: {
    padding: "1.5rem",
    color: colors.mutedForeground,
  },
  frame: {
    display: "flex",
    minHeight: "100svh",
    flexDirection: "column",
    backgroundColor: colors.background,
    paddingInline: "1.5rem",
    paddingBlock: "1.5rem",
  },
});

export type PlayerStoryRoute = {
  readonly path: string;
  readonly component: () => ReactElement;
};

export function PlayerStoryStub({ label }: { readonly label: string }) {
  return <p {...applyProps(undefined, undefined, typography.body, styles.stub)}>{label}</p>;
}

function hydratePlayerStoryQueries(client: QueryClient, state: PlayerStoryState): void {
  if (state.profile !== "pending" && state.profile !== "error") {
    client.setQueryData(queryKeys.players.me(), state.profile);
  }
  if (state.teams !== "pending" && state.teams !== "error") {
    client.setQueryData(queryKeys.players.meTeams(), state.teams);
  }
  if (state.rosterInvitations !== "pending" && state.rosterInvitations !== "error") {
    client.setQueryData(queryKeys.players.meRosterInvitations(), state.rosterInvitations);
  }
  if (state.nextEncounter && state.nextEncounter !== "pending" && state.nextEncounter !== "error") {
    client.setQueryData(queryKeys.players.meNextEncounter(), state.nextEncounter);
  }
}

export function PlayerStoryShell({
  state,
  initialPath,
  routes,
  locale = "es",
  liveRegion = false,
}: {
  readonly state: PlayerStoryState;
  readonly initialPath: string;
  readonly routes: readonly PlayerStoryRoute[];
  readonly locale?: Locale;
  /** Mount the layout's `LiveStatusRegion`, for pages that announce through `PageScaffold`. */
  readonly liveRegion?: boolean;
}) {
  const client = useMemo(() => {
    configurePlayerStory(state);
    configureExternalClubSearch(searchStoryExternalClubs);
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity, gcTime: Infinity },
        mutations: { retry: false },
      },
    });
    hydratePlayerStoryQueries(queryClient, state);
    return queryClient;
  }, [state]);

  useExternalSync(() => {
    configureExternalClubSearch(searchStoryExternalClubs);
    return () => configureExternalClubSearch(null);
  }, []);

  const router = useMemo(() => {
    const rootRoute = createRootRoute({
      component: Outlet,
    });
    const childrenRoutes = routes.map((route) =>
      createRoute({
        getParentRoute: () => rootRoute,
        path: route.path,
        component: route.component,
      }),
    );
    return createRouter({
      routeTree: rootRoute.addChildren(childrenRoutes),
      history: createMemoryHistory({ initialEntries: [initialPath] }),
    });
  }, [initialPath, routes]);

  return (
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale={locale} persistLocale={async () => undefined}>
        {liveRegion ? <LiveStatusRegion /> : null}
        <div {...applyProps(undefined, undefined, styles.frame)}>
          <ClubAssociationFeedback>
            <RouterProvider router={router} />
          </ClubAssociationFeedback>
        </div>
      </I18nProvider>
    </QueryClientProvider>
  );
}
