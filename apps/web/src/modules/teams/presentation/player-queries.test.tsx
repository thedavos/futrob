// @vitest-environment jsdom

import type { PropsWithChildren } from "react";
import {
  focusManager,
  onlineManager,
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { GetMyPlayerProfileResponse } from "@futrob/api-contracts";
import { futrobApiError } from "@futrob/sdk/testing";
import { useMeBootstrapQuery } from "@/modules/identity/presentation/identity-queries.ts";
import { I18nProvider } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { createAppQueryClient } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { PlayerGameAccountsPage } from "./player-game-accounts-page.tsx";
import {
  useAssociateMyExternalClubMutation,
  useMyNextEncounterQuery,
  useMyPlayerProfileQuery,
} from "./player-queries.ts";
import { teamsBrowserClient } from "./teams-browser-client.ts";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const existingProfile: GetMyPlayerProfileResponse = {
  profile: { id: "profile-1", createdAt: "2026-08-01T00:00:00.000Z" },
  gameAccounts: [],
  externalClubs: [
    {
      playerProfileId: "profile-1",
      providerKey: "ea-clubs",
      externalClubId: "10754",
      externalClubName: "Night Owls",
      platform: "common-gen5",
      gameEdition: "fc26",
      imageUrl: null,
      associatedAt: "2026-08-01T12:00:00.000Z",
    },
  ],
};

const newClubInput = {
  providerKey: "ea-clubs" as const,
  externalClubId: "22110",
  platform: "common-gen5",
  gameEdition: "fc26",
  name: "Cuervos FC1",
  imageUrl: "https://example.com/cuervos.png",
};

describe("useAssociateMyExternalClubMutation", () => {
  it("does not put a club in cache before the server responds", async () => {
    vi.spyOn(teamsBrowserClient, "associateMyExternalClub").mockReturnValue(
      new Promise(() => undefined),
    );
    const queryClient = createClient();
    queryClient.setQueryData(queryKeys.players.me(), existingProfile);
    const { result } = renderHook(() => useAssociateMyExternalClubMutation(), {
      wrapper: wrapperFor(queryClient),
    });

    act(() => {
      result.current.mutate(newClubInput);
    });

    await waitFor(() => expect(result.current.isPending).toBe(true));
    expect(queryClient.getQueryData(queryKeys.players.me())).toEqual(existingProfile);
  });

  it("surfaces an offline failure instead of queuing a club for later", async () => {
    const error = new TypeError("Failed to fetch");
    vi.spyOn(teamsBrowserClient, "associateMyExternalClub").mockRejectedValue(error);
    const queryClient = createClient();
    queryClient.setQueryData(queryKeys.players.me(), existingProfile);
    const { result } = renderHook(() => useAssociateMyExternalClubMutation(), {
      wrapper: wrapperFor(queryClient),
    });

    const wasOnline = onlineManager.isOnline();
    onlineManager.setOnline(false);
    try {
      act(() => result.current.mutate(newClubInput));
      await waitFor(() => expect(result.current.isError || result.current.isPaused).toBe(true));
      expect(result.current.error).toBe(error);
      expect(queryClient.getQueryData(queryKeys.players.me())).toEqual(existingProfile);
    } finally {
      onlineManager.setOnline(wasOnline);
    }
  });

  it("refreshes an existing club in place so the default active club stays first", async () => {
    const active = existingProfile.externalClubs[0]!;
    const other = { ...active, externalClubId: "22110", externalClubName: "Cuervos FC1" };
    const updated = { ...active, externalClubName: "Fera Night Owls" };
    vi.spyOn(teamsBrowserClient, "associateMyExternalClub").mockResolvedValue({
      profile: existingProfile.profile!,
      externalClub: updated,
    });
    const queryClient = createClient();
    queryClient.setQueryData(queryKeys.players.me(), {
      ...existingProfile,
      externalClubs: [active, other],
    });
    const { result } = renderHook(() => useAssociateMyExternalClubMutation(), {
      wrapper: wrapperFor(queryClient),
    });
    await act(() =>
      result.current.mutateAsync({
        ...newClubInput,
        externalClubId: updated.externalClubId,
        name: updated.externalClubName,
      }),
    );
    expect(
      queryClient.getQueryData<GetMyPlayerProfileResponse>(queryKeys.players.me())?.externalClubs,
    ).toEqual([updated, other]);
  });

  it("writes the server association into the profile cache", async () => {
    const associate = vi.spyOn(teamsBrowserClient, "associateMyExternalClub").mockResolvedValue({
      profile: { id: "profile-1", createdAt: "2026-08-01T00:00:00.000Z" },
      externalClub: {
        playerProfileId: "profile-1",
        providerKey: "ea-clubs",
        externalClubId: "22110",
        externalClubName: "Cuervos FC1",
        platform: "common-gen5",
        gameEdition: "fc26",
        imageUrl: "https://example.com/cuervos.png",
        associatedAt: "2026-08-14T22:00:00.000Z",
      },
    });
    const queryClient = createClient();
    queryClient.setQueryData(queryKeys.players.me(), existingProfile);
    const { result } = renderHook(() => useAssociateMyExternalClubMutation(), {
      wrapper: wrapperFor(queryClient),
    });

    await act(() => result.current.mutateAsync(newClubInput));

    expect(associate).toHaveBeenCalledWith(newClubInput);
    const cached = queryClient.getQueryData<GetMyPlayerProfileResponse>(queryKeys.players.me());
    expect(cached?.externalClubs.map((club) => club.externalClubName)).toEqual([
      "Night Owls",
      "Cuervos FC1",
    ]);
    expect(cached?.externalClubs.at(-1)?.associatedAt).toBe("2026-08-14T22:00:00.000Z");
  });
});

describe("a profile read started before a club is associated", () => {
  const associated = {
    ...existingProfile.externalClubs[0]!,
    externalClubId: "22110",
    externalClubName: "Cuervos FC1",
  };
  const complete = {
    ...existingProfile,
    externalClubs: [...existingProfile.externalClubs, associated],
  };

  it.each([
    { state: "a loaded profile", loaded: true },
    { state: "no profile yet", loaded: false },
  ])("does not hide the club when it answers late, with $state", async ({ loaded }) => {
    let answerLate = (_stored: GetMyPlayerProfileResponse) => {};
    const lateRead = new Promise<GetMyPlayerProfileResponse>((resolve) => {
      answerLate = resolve;
    });
    const read = vi.spyOn(teamsBrowserClient, "getMyProfile").mockResolvedValue(complete);
    if (loaded) read.mockResolvedValueOnce(existingProfile);
    read.mockReturnValueOnce(lateRead);
    vi.spyOn(teamsBrowserClient, "associateMyExternalClub").mockResolvedValue({
      profile: existingProfile.profile!,
      externalClub: associated,
    });
    const client = createClient();
    const { result } = renderHook(
      () => ({
        profile: useMyPlayerProfileQuery(),
        associate: useAssociateMyExternalClubMutation(),
      }),
      { wrapper: wrapperFor(client) },
    );
    if (loaded) {
      await waitFor(() => expect(result.current.profile.data).toEqual(existingProfile));
      void client.refetchQueries({ queryKey: queryKeys.players.me() });
    }
    await waitFor(() => expect(read).toHaveBeenCalledTimes(loaded ? 2 : 1));

    await act(async () => {
      await result.current.associate.mutateAsync(newClubInput);
      answerLate(existingProfile);
      await lateRead;
    });
    await waitFor(() => expect(client.isFetching()).toBe(0));

    expect(result.current.profile.data).toEqual(complete);
  });
});

describe("a shell bootstrap that left before a change", () => {
  it("answers late without undoing it, and still fills what did not change", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-01T12:00:00.000Z") });
    const associated = { ...existingProfile.externalClubs[0]!, externalClubId: "22110" };
    const bootstrap = {
      deletion: { deletion: { status: "active" }, blockers: [] },
      onboarding: {
        completed: true,
        completedAt: "2026-09-01T00:00:00.000Z",
        version: 1,
        path: "player",
        currentStep: null,
      },
      preferences: { sidebarLayout: "navigation" },
      postAuthDestination: { kind: "personal" },
      memberships: [],
      accessibleCompetitions: [],
      organizationCompetitions: [],
      player: existingProfile,
      teams: { teams: [], activeRosterMembershipId: null },
    };
    let answerLate = (_response: Response) => {};
    const fetchBootstrap = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(Response.json(bootstrap))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          answerLate = resolve;
        }),
      );
    vi.stubGlobal("fetch", fetchBootstrap);
    vi.spyOn(teamsBrowserClient, "associateMyExternalClub").mockResolvedValue({
      profile: existingProfile.profile!,
      externalClub: associated,
    });
    const client = createAppQueryClient();
    const { result } = renderHook(
      () => {
        const shell = useMeBootstrapQuery(true);
        return {
          shell,
          profile: useQuery({
            queryKey: queryKeys.players.me(),
            queryFn: () => teamsBrowserClient.getMyProfile(),
            enabled: shell.isSuccess,
            staleTime: Infinity,
          }),
          associate: useAssociateMyExternalClubMutation(),
        };
      },
      { wrapper: wrapperFor(client) },
    );
    await waitFor(() => expect(result.current.profile.data).toEqual(existingProfile));

    vi.setSystemTime(new Date("2026-10-01T12:01:00.000Z"));
    act(() => focusManager.onFocus());
    await waitFor(() => expect(fetchBootstrap).toHaveBeenCalledTimes(2));
    await act(() => result.current.associate.mutateAsync(newClubInput));
    await client.invalidateQueries({ queryKey: queryKeys.organizations.mine() });
    answerLate(
      Response.json({ ...bootstrap, teams: { teams: [], activeRosterMembershipId: "roster-1" } }),
    );
    await waitFor(() => expect(client.isFetching()).toBe(0));

    expect(result.current.profile.data?.externalClubs).toEqual([
      ...existingProfile.externalClubs,
      associated,
    ]);
    expect(client.getQueryState(queryKeys.organizations.mine())?.isInvalidated).toBe(true);
    expect(client.getQueryData(queryKeys.players.meTeams())).toEqual({
      teams: [],
      activeRosterMembershipId: "roster-1",
    });
  });
});

describe("PlayerGameAccountsPage retry recovery", () => {
  it("shows RetryAlert on load failure without empty setup and recovers on retry", async () => {
    const profile = vi
      .spyOn(teamsBrowserClient, "getMyProfile")
      .mockRejectedValueOnce(futrobApiError(500, "api.internal_error"))
      .mockResolvedValue({
        ...existingProfile,
        gameAccounts: [
          {
            id: "acc-1",
            playerProfileId: "profile-1",
            identifier: "davos282",
            providerExternalPlayerId: null,
            platform: "playstation",
            gameEdition: "FC 26",
            createdAt: "2026-08-01T00:00:00.000Z",
          },
        ],
      });

    const root = createRootRoute({ component: Outlet });
    const gameAccounts = createRoute({
      getParentRoute: () => root,
      path: "/player/game-accounts",
      component: PlayerGameAccountsPage,
    });
    const matches = createRoute({
      getParentRoute: () => root,
      path: "/player/matches",
      component: () => null,
    });
    const stats = createRoute({
      getParentRoute: () => root,
      path: "/player/statistics",
      component: () => null,
    });
    const router = createRouter({
      routeTree: root.addChildren([gameAccounts, matches, stats]),
      history: createMemoryHistory({ initialEntries: ["/player/game-accounts"] }),
    });

    render(
      <I18nProvider initialLocale="es" persistLocale={async () => undefined}>
        <QueryClientProvider client={createClient()}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </I18nProvider>,
    );

    expect(await screen.findByText("No se pudieron cargar tus datos de juego.")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Registra tu identificador de EA" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("davos282")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
    profile.mockRejectedValueOnce(futrobApiError(500, "api.internal_error"));
    fireEvent.click(screen.getByRole("button", { name: "Actualizar datos" }));
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeVisible();
    expect(screen.getByText("davos282")).toBeVisible();
    profile.mockRejectedValueOnce(futrobApiError(403, "authorization.forbidden"));
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("No tienes acceso a esta página")).toBeVisible();
    expect(screen.queryByText("davos282")).toBeNull();
    expect(screen.getByRole("link", { name: "Volver al inicio" })).toHaveAttribute(
      "href",
      "/player",
    );
  });
});

describe("freshness on return to the tab", () => {
  it("reads the next encounter again but keeps the semi-static profile for minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-01T12:00:00.000Z") });
    const profile = vi.spyOn(teamsBrowserClient, "getMyProfile").mockResolvedValue(existingProfile);
    const next = vi
      .spyOn(teamsBrowserClient, "getMyNextEncounter")
      .mockResolvedValue({ encounter: null });
    const client = createAppQueryClient();
    const visit = renderHook(
      () => ({ profile: useMyPlayerProfileQuery(), next: useMyNextEncounterQuery() }),
      { wrapper: wrapperFor(client) },
    );
    await waitFor(() => expect(visit.result.current.next.isSuccess).toBe(true));
    await waitFor(() => expect(visit.result.current.profile.isSuccess).toBe(true));

    vi.setSystemTime(new Date("2026-10-01T12:01:00.000Z"));
    act(() => focusManager.onFocus());
    await waitFor(() => expect(next).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(profile).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date("2026-10-01T12:04:00.000Z"));
    act(() => focusManager.onFocus());
    await waitFor(() => expect(profile).toHaveBeenCalledTimes(2));
  });

  const crest = "https://example.com/night-owls.png";
  it.each([
    { crests: "EA has the missing crest", stored: null, found: crest, returns: 2, reads: 1 },
    { crests: "EA has no crest either", stored: null, found: null, returns: 10, reads: 4 },
    { crests: "the crest is already stored", stored: crest, found: crest, returns: 2, reads: 0 },
  ])(
    "reads the profile $reads times over $returns one-minute returns when $crests",
    async ({ stored, found, returns, reads }) => {
      const start = new Date("2026-10-01T12:00:00.000Z").getTime();
      vi.useFakeTimers({ toFake: ["Date"], now: start });
      const withCrest = (imageUrl: string | null): GetMyPlayerProfileResponse => ({
        ...existingProfile,
        externalClubs: existingProfile.externalClubs.map((club) => ({ ...club, imageUrl })),
      });
      let saved = stored;
      vi.stubGlobal("fetch", async () =>
        Response.json({
          deletion: { deletion: { status: "active" }, blockers: [] },
          onboarding: {
            completed: true,
            completedAt: "2026-09-01T00:00:00.000Z",
            version: 1,
            path: "player",
            currentStep: null,
          },
          preferences: { sidebarLayout: "navigation" },
          postAuthDestination: { kind: "personal" },
          memberships: [],
          accessibleCompetitions: [],
          organizationCompetitions: [],
          player: withCrest(saved),
          teams: { teams: [], activeRosterMembershipId: null },
        }),
      );
      const profile = vi.spyOn(teamsBrowserClient, "getMyProfile").mockImplementation(async () => {
        saved = found;
        return withCrest(found);
      });
      const client = createAppQueryClient();
      const shown: (string | null | undefined)[] = [];
      function Crest() {
        const { data } = useMyPlayerProfileQuery();
        shown.push(data?.externalClubs[0]?.imageUrl);
        return null;
      }
      function Shell() {
        return useMeBootstrapQuery(true).isPending ? null : <Crest />;
      }
      render(<Shell />, { wrapper: wrapperFor(client) });
      await waitFor(() => expect(shown).not.toHaveLength(0));
      await waitFor(() => expect(client.isFetching()).toBe(0));
      expect(shown[0]).toBe(stored);
      // The first load already looks for a missing crest, before any return to the tab.
      expect(profile).toHaveBeenCalledTimes(stored ? 0 : 1);
      expect(shown.at(-1)).toBe(found);

      for (let minute = 1; minute <= returns; minute += 1) {
        vi.setSystemTime(start + minute * 60_000);
        act(() => focusManager.onFocus());
        await waitFor(() => expect(client.isFetching()).toBe(0));
      }

      expect(shown.at(-1)).toBe(found);
      expect(profile).toHaveBeenCalledTimes(reads);
    },
  );
});

function createClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity },
      mutations: { retry: false },
    },
  });
}

function wrapperFor(queryClient: QueryClient) {
  return function Wrapper({ children }: PropsWithChildren) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}
