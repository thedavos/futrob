// @vitest-environment jsdom

import type { PropsWithChildren } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  type InfiniteData,
} from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  CompetitionDto,
  CompetitionTeamManagementDetailResponse,
} from "@futrob/api-contracts";
import { futrobApiError } from "@futrob/sdk/testing";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { createAppQueryClient } from "@/shared/presentation/query/create-query-client.ts";
import { useOrganizationCompetitionsQuery } from "@/modules/competitions/presentation/competition-queries.ts";
import { listOrganizationCompetitions } from "@/modules/competitions/presentation/competitions-browser-client.ts";
import { invalidateOrganizationCompetitions } from "@/modules/competitions/presentation/organization-competitions-cache.ts";
import { useMeBootstrapQuery } from "@/modules/identity/presentation/identity-queries.ts";
import { useCompetitionTeamNamesQuery } from "@/modules/statistics/presentation/competition-team-stats/competition-team-stats-queries.ts";
import {
  useCompetitionTeamClubNamesQuery,
  useChangeRosterRoleMutation,
  useCompetitionTeamManagementQuery,
  useDecideTeamEntryMutation,
  useSetRosterOpenMutation,
} from "./competition-team-queries.ts";
import { teamsBrowserClient } from "./teams-browser-client.ts";
import { teamManagementFixture, teamSummaryFixture } from "./competition-teams-view.fixtures.ts";

const organizationCompetitionFixture: CompetitionDto = {
  id: "comp-1",
  organizationId: "org-1",
  name: "Liga Futrob",
  status: "published",
  modality: "fc-clubs",
  exploreListing: "listed",
  resultSource: "ea-clubs",
  manualPlayerStatsEnabled: false,
  gameEdition: "FC 26",
  platform: "playstation",
  region: "south-america",
  timeZone: "America/Lima",
  format: "league",
  teams: { min: 2, max: 16 },
  schedule: { startsOn: null, endsOn: null },
  cover: { kind: "preset", preset: "league" },
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("competition Team pagination", () => {
  it("requests and accumulates the next cursor page", async () => {
    const list = vi
      .spyOn(teamsBrowserClient, "listCompetitionManagement")
      .mockResolvedValueOnce({ items: [], nextCursor: "team-25" })
      .mockResolvedValueOnce({ items: [], nextCursor: null });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => useCompetitionTeamManagementQuery("org-1", "competition-1"),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    let fetched: Awaited<ReturnType<typeof result.current.fetchNextPage>> | undefined;
    await act(async () => {
      fetched = await result.current.fetchNextPage();
    });

    expect(list).toHaveBeenNthCalledWith(1, "org-1", "competition-1", {
      cursor: undefined,
      limit: 25,
    });
    expect(list).toHaveBeenNthCalledWith(2, "org-1", "competition-1", {
      cursor: "team-25",
      limit: 25,
    });
    expect(fetched?.data?.pages).toHaveLength(2);
  });

  it("walks every cursor page into a club-name map", async () => {
    const first = teamSummaryFixture();
    const second = teamSummaryFixture();
    vi.spyOn(teamsBrowserClient, "listCompetitionManagement")
      .mockResolvedValueOnce({
        items: [{ ...first, team: { ...first.team, id: "team-1" } }],
        nextCursor: "team-25",
      })
      .mockResolvedValueOnce({
        items: [
          {
            ...second,
            team: { ...second.team, id: "team-2" },
            externalClub: second.externalClub
              ? { ...second.externalClub, externalClubName: "Tigres" }
              : null,
          },
        ],
        nextCursor: null,
      });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => useCompetitionTeamClubNamesQuery("org-1", "competition-1"),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ "team-1": "Cuervos EA", "team-2": "Tigres" });
  });

  it("shares the full team-management list cache between club names and team stats names", async () => {
    const first = teamSummaryFixture();
    const list = vi.spyOn(teamsBrowserClient, "listCompetitionManagement").mockResolvedValueOnce({
      items: [{ ...first, team: { ...first.team, id: "team-1", name: "Cuervos FC" } }],
      nextCursor: null,
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const clubNames = renderHook(() => useCompetitionTeamClubNamesQuery("org-1", "competition-1"), {
      wrapper,
    });
    await waitFor(() => expect(clubNames.result.current.isSuccess).toBe(true));

    const teamNames = renderHook(
      () => useCompetitionTeamNamesQuery("org-1", "competition-1", true),
      { wrapper },
    );
    await waitFor(() => expect(teamNames.result.current.isSuccess).toBe(true));

    expect(teamNames.result.current.data).toEqual({
      kind: "ok",
      names: { "team-1": "Cuervos FC" },
    });
    expect(list).toHaveBeenCalledTimes(1);
  });

  it("asks again for a refusal another screen stored once access is restored", async () => {
    const list = vi
      .spyOn(teamsBrowserClient, "listCompetitionManagement")
      .mockRejectedValueOnce(futrobApiError(403, "authorization.forbidden"))
      .mockResolvedValueOnce({ items: [teamSummaryFixture()], nextCursor: null });
    // The app default: successful reads stay fresh for 30 s.
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const clubNames = renderHook(() => useCompetitionTeamClubNamesQuery("org-1", "competition-1"), {
      wrapper,
    });
    await waitFor(() => expect(clubNames.result.current.isSuccess).toBe(true));
    expect(clubNames.result.current.data).toEqual({});

    const teamNames = renderHook(
      () => useCompetitionTeamNamesQuery("org-1", "competition-1", true),
      { wrapper },
    );

    await waitFor(() =>
      expect(teamNames.result.current.data).toEqual({
        kind: "ok",
        names: { "team-1": "Cuervos FC" },
      }),
    );
    expect(list).toHaveBeenCalledTimes(2);
  });
});

const scope = { organizationId: "org-1", competitionId: "competition-1", teamId: "team-1" };
const listKey = queryKeys.teams.competitionManagement("org-1", "competition-1");
const detailKey = queryKeys.teams.competitionManagementDetail("org-1", "competition-1", "team-1");
const otherListKey = queryKeys.teams.competitionManagement("org-1", "competition-2");

function seededClient() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const otherTeam = teamSummaryFixture();
  const list = {
    pageParams: [undefined],
    pages: [
      {
        items: [teamSummaryFixture(), { ...otherTeam, team: { ...otherTeam.team, id: "team-2" } }],
        nextCursor: null,
      },
    ],
  };
  queryClient.setQueryData(listKey, list);
  queryClient.setQueryData(otherListKey, list);
  queryClient.setQueryData(detailKey, teamManagementFixture());
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

function rosterStates(queryClient: QueryClient, key: readonly unknown[]) {
  const list =
    queryClient.getQueryData<
      InfiniteData<Awaited<ReturnType<typeof teamsBrowserClient.listCompetitionManagement>>>
    >(key);
  return list?.pages.flatMap((page) => page.items.map((item) => [item.team.id, item.roster.state]));
}

function roles(queryClient: QueryClient) {
  return queryClient
    .getQueryData<CompetitionTeamManagementDetailResponse>(detailKey)
    ?.members.map((member) => [member.membership.id, member.membership.role]);
}

describe("closing a competition Team roster", () => {
  it("shows the roster closed in the detail and its list row before the server answers", async () => {
    vi.spyOn(teamsBrowserClient, "closeRoster").mockReturnValue(new Promise(() => undefined));
    const { queryClient, wrapper } = seededClient();
    const { result } = renderHook(() => useSetRosterOpenMutation(scope), { wrapper });

    act(() => result.current.mutate(false));

    await waitFor(() =>
      expect(
        queryClient.getQueryData<CompetitionTeamManagementDetailResponse>(detailKey)?.roster.state,
      ).toBe("closed"),
    );
    expect(
      queryClient.getQueryData<CompetitionTeamManagementDetailResponse>(detailKey)?.roster.lockedAt,
    ).toEqual(expect.any(String));
    expect(rosterStates(queryClient, listKey)).toEqual([
      ["team-1", "closed"],
      ["team-2", "open"],
    ]);
    expect(rosterStates(queryClient, otherListKey)).toEqual([
      ["team-1", "open"],
      ["team-2", "open"],
    ]);
  });

  it("shows the roster open again when closing fails", async () => {
    vi.spyOn(teamsBrowserClient, "closeRoster").mockRejectedValue(new Error("network"));
    vi.spyOn(teamsBrowserClient, "listCompetitionManagement").mockReturnValue(
      new Promise(() => undefined),
    );
    vi.spyOn(teamsBrowserClient, "getCompetitionTeamManagement").mockReturnValue(
      new Promise(() => undefined),
    );
    const { queryClient, wrapper } = seededClient();
    const { result } = renderHook(() => useSetRosterOpenMutation(scope), { wrapper });

    await act(() => result.current.mutateAsync(false).catch(() => undefined));

    expect(
      queryClient.getQueryData<CompetitionTeamManagementDetailResponse>(detailKey)?.roster,
    ).toMatchObject({ state: "open", lockedAt: null });
    expect(rosterStates(queryClient, listKey)).toEqual([
      ["team-1", "open"],
      ["team-2", "open"],
    ]);
    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(otherListKey)?.isInvalidated).toBe(false);
  });
});

describe("overlapping roster changes", () => {
  it("keeps another Team's pending close when the first close fails", async () => {
    let failFirst: (error: Error) => void = () => {};
    vi.spyOn(teamsBrowserClient, "closeRoster")
      .mockReturnValueOnce(
        new Promise((_resolve, reject) => {
          failFirst = reject;
        }),
      )
      .mockReturnValueOnce(new Promise(() => undefined));
    vi.spyOn(teamsBrowserClient, "listCompetitionManagement").mockReturnValue(
      new Promise(() => undefined),
    );
    vi.spyOn(teamsBrowserClient, "getCompetitionTeamManagement").mockReturnValue(
      new Promise(() => undefined),
    );
    const { queryClient, wrapper } = seededClient();
    const { result } = renderHook(
      () => ({
        first: useSetRosterOpenMutation(scope),
        second: useSetRosterOpenMutation({ ...scope, teamId: "team-2" }),
      }),
      { wrapper },
    );

    act(() => result.current.first.mutate(false));
    await waitFor(() =>
      expect(rosterStates(queryClient, listKey)).toEqual([
        ["team-1", "closed"],
        ["team-2", "open"],
      ]),
    );
    act(() => result.current.second.mutate(false));
    await waitFor(() =>
      expect(rosterStates(queryClient, listKey)).toEqual([
        ["team-1", "closed"],
        ["team-2", "closed"],
      ]),
    );
    act(() => failFirst(new Error("network")));

    await waitFor(() =>
      expect(rosterStates(queryClient, listKey)).toEqual([
        ["team-1", "open"],
        ["team-2", "closed"],
      ]),
    );
  });
});

describe("changing a roster role", () => {
  it("shows the new captain and demotes the previous one before the server answers", async () => {
    vi.spyOn(teamsBrowserClient, "changeRosterRole").mockReturnValue(new Promise(() => undefined));
    const { queryClient, wrapper } = seededClient();
    const { result } = renderHook(() => useChangeRosterRoleMutation(scope), { wrapper });

    act(() => result.current.mutate({ membershipId: "member-2", role: "captain" }));

    await waitFor(() =>
      expect(roles(queryClient)).toEqual([
        ["member-1", "player"],
        ["member-2", "captain"],
      ]),
    );
  });

  it("keeps the captain when another member becomes vice captain", async () => {
    vi.spyOn(teamsBrowserClient, "changeRosterRole").mockReturnValue(new Promise(() => undefined));
    const { queryClient, wrapper } = seededClient();
    const { result } = renderHook(() => useChangeRosterRoleMutation(scope), { wrapper });

    act(() => result.current.mutate({ membershipId: "member-2", role: "vice_captain" }));

    await waitFor(() =>
      expect(roles(queryClient)).toEqual([
        ["member-1", "captain"],
        ["member-2", "vice_captain"],
      ]),
    );
  });

  it("restores the previous roles when the change fails", async () => {
    vi.spyOn(teamsBrowserClient, "changeRosterRole").mockRejectedValue(new Error("forbidden"));
    vi.spyOn(teamsBrowserClient, "getCompetitionTeamManagement").mockReturnValue(
      new Promise(() => undefined),
    );
    const { queryClient, wrapper } = seededClient();
    const { result } = renderHook(() => useChangeRosterRoleMutation(scope), { wrapper });

    await act(() =>
      result.current
        .mutateAsync({ membershipId: "member-2", role: "captain" })
        .catch(() => undefined),
    );

    expect(roles(queryClient)).toEqual([
      ["member-1", "captain"],
      ["member-2", "player"],
    ]);
  });

  it("refreshes Inicio and the shell selector with one competitions read after approving an entry (#406)", async () => {
    vi.spyOn(teamsBrowserClient, "decideEntry").mockResolvedValueOnce({
      id: "entry-1",
      organizationId: "org-1",
      competitionId: "comp-1",
      teamId: "team-1",
      status: "approved",
      createdAt: "2026-09-01T00:00:00.000Z",
    });
    let approvedTeamsCount = 1;
    const competitionReads: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
          "https://web.test",
        );
        if (url.pathname === "/api/v1/organizations/org-1/competitions") {
          competitionReads.push(url.search);
          return Response.json({
            competitions: [{ ...organizationCompetitionFixture, approvedTeamsCount }],
            organizationTeamsCount: 10,
          });
        }
        return Response.json({ code: "api.not_found" }, { status: 404 });
      }),
    );
    const queryClient = createAppQueryClient();
    // `/me/bootstrap` seeded the shell selector's basic portfolio.
    queryClient.setQueryData(queryKeys.competitions.byOrganizationSelector("org-1"), {
      competitions: [organizationCompetitionFixture],
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => ({
        selector: useQuery({
          queryKey: queryKeys.competitions.byOrganizationSelector("org-1"),
          queryFn: () => listOrganizationCompetitions("org-1"),
        }),
        inicio: useOrganizationCompetitionsQuery("org-1"),
        decide: useDecideTeamEntryMutation("org-1", "comp-1", "team-1"),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.inicio.data?.organizationTeamsCount).toBe(10));
    expect(competitionReads).toEqual([""]);

    approvedTeamsCount = 2;
    await act(() => result.current.decide.mutateAsync({ entryId: "entry-1", decision: "approve" }));

    await waitFor(() =>
      expect(result.current.inicio.data?.competitions[0]?.approvedTeamsCount).toBe(2),
    );
    expect(result.current.selector.data?.competitions[0]?.approvedTeamsCount).toBe(2);
    expect(competitionReads).toEqual(["", ""]);
  });

  it("does not overwrite a newer selector portfolio with a late Inicio response (#406)", async () => {
    let deliverStaleList: (response: Response) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            deliverStaleList = resolve;
          }),
      ),
    );
    const queryClient = createAppQueryClient();
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const inicio = renderHook(() => useOrganizationCompetitionsQuery("org-1"), { wrapper });
    await waitFor(() => expect(inicio.result.current.fetchStatus).toBe("fetching"));

    // While Inicio's read is in flight, a draft is created and the selector reads the new
    // portfolio. (Unmounting Inicio instead cancels its read through the consumed signal.)
    const draft = { ...organizationCompetitionFixture, id: "comp-draft", status: "draft" as const };
    queryClient.setQueryData(queryKeys.competitions.byOrganizationSelector("org-1"), {
      competitions: [organizationCompetitionFixture, draft],
    });
    deliverStaleList(
      Response.json({ competitions: [organizationCompetitionFixture], organizationTeamsCount: 1 }),
    );
    await waitFor(() => expect(inicio.result.current.isSuccess).toBe(true));

    expect(
      queryClient
        .getQueryData<{ competitions: readonly CompetitionDto[] }>(
          queryKeys.competitions.byOrganizationSelector("org-1"),
        )
        ?.competitions.map((competition) => competition.id),
    ).toEqual(["comp-1", "comp-draft"]);
  });

  it("keeps Inicio's enriched byOrganization cache separate from bootstrap's basic selector portfolio (#406)", async () => {
    const requestedPaths: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
          "https://web.test",
        );
        requestedPaths.push(url.pathname);
        if (url.pathname === "/api/v1/me/bootstrap") {
          return Response.json({
            deletion: { deletion: { status: "active" }, blockers: [] },
            onboarding: {
              completed: true,
              completedAt: "2026-09-01T00:00:00.000Z",
              version: 1,
              path: "organization",
              currentStep: null,
            },
            preferences: { sidebarLayout: "navigation" },
            postAuthDestination: { kind: "organization", organizationId: "org-1" },
            memberships: [],
            accessibleCompetitions: [],
            organizationCompetitions: [
              { organizationId: "org-1", competitions: [organizationCompetitionFixture] },
            ],
            player: { profile: null, gameAccounts: [], externalClubs: [] },
            teams: { teams: [], activeRosterMembershipId: null },
          });
        }
        if (url.pathname === "/api/v1/organizations/org-1/competitions") {
          return Response.json({
            competitions: [
              { ...organizationCompetitionFixture, approvedTeamsCount: 8, pendingTeamsCount: 1 },
            ],
            organizationTeamsCount: 10,
          });
        }
        return Response.json({ code: "api.not_found" }, { status: 404 });
      }),
    );

    const queryClient = createAppQueryClient();
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    // Cold-start shell bootstrap seeds only `byOrganizationSelector`.
    const bootstrap = renderHook(() => useMeBootstrapQuery(true), { wrapper });
    await waitFor(() => expect(bootstrap.result.current.isSuccess).toBe(true));

    // Navigating cold to Inicio reads enriched counts from `/organizations/org-1/competitions`
    // without triggering `/teams` or `/participants` fallbacks.
    const inicio = renderHook(() => useOrganizationCompetitionsQuery("org-1"), { wrapper });
    await waitFor(() => expect(inicio.result.current.isSuccess).toBe(true));

    expect(inicio.result.current.data?.organizationTeamsCount).toBe(10);
    expect(inicio.result.current.data?.competitions[0]?.approvedTeamsCount).toBe(8);
    expect(requestedPaths).toEqual([
      "/api/v1/me/bootstrap",
      "/api/v1/organizations/org-1/competitions",
    ]);
  });
});

describe("refreshing the organization's competitions after a change (#406)", () => {
  const draft = { ...organizationCompetitionFixture, id: "comp-draft", status: "draft" as const };
  const listOf = (...competitions: readonly CompetitionDto[]) =>
    Response.json({ competitions, organizationTeamsCount: 1 });

  /** Every competitions read waits until the test answers it, in any order. */
  function deferredCompetitionReads() {
    const reads: ((response: Response) => void)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            reads.push(resolve);
          }),
      ),
    );
    return reads;
  }

  function mountSelectorAndInicio() {
    const queryClient = createAppQueryClient();
    // `/me/bootstrap` seeded the shell selector's basic portfolio.
    queryClient.setQueryData(queryKeys.competitions.byOrganizationSelector("org-1"), {
      competitions: [organizationCompetitionFixture],
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    // Read `data` while rendering, as the shell does, so TanStack re-renders on data changes.
    const selector = renderHook(
      () => {
        const { data, refetch } = useQuery({
          queryKey: queryKeys.competitions.byOrganizationSelector("org-1"),
          queryFn: () => listOrganizationCompetitions("org-1"),
        });
        return { data, refetch };
      },
      { wrapper },
    );
    const inicio = renderHook(
      () => {
        const { data, isSuccess } = useOrganizationCompetitionsQuery("org-1");
        return { data, isSuccess };
      },
      { wrapper },
    );
    return { queryClient, selector, inicio };
  }

  const selectorIds = (data: { competitions: readonly CompetitionDto[] } | undefined) =>
    data?.competitions.map((competition) => competition.id);

  it("reads the selector itself when Inicio unmounts during its refetch", async () => {
    const reads = deferredCompetitionReads();
    const { queryClient, selector, inicio } = mountSelectorAndInicio();
    await waitFor(() => expect(reads).toHaveLength(1));
    reads[0]!(listOf(organizationCompetitionFixture));
    await waitFor(() => expect(inicio.result.current.isSuccess).toBe(true));

    const refreshed = invalidateOrganizationCompetitions(queryClient, "org-1");
    await waitFor(() => expect(reads).toHaveLength(2));
    inicio.unmount();
    await waitFor(() => expect(reads).toHaveLength(3));
    reads[2]!(listOf(organizationCompetitionFixture, draft));
    await act(() => refreshed);
    reads[1]!(listOf(organizationCompetitionFixture));

    await waitFor(() =>
      expect(selectorIds(selector.result.current.data)).toEqual(["comp-1", "comp-draft"]),
    );
  });

  it("restarts Inicio's first read when it started before the change (#406)", async () => {
    const reads = deferredCompetitionReads();
    const { queryClient, selector, inicio } = mountSelectorAndInicio();
    await waitFor(() => expect(reads).toHaveLength(1));
    void selector.result.current.refetch();
    await waitFor(() => expect(reads).toHaveLength(2));

    const refreshed = invalidateOrganizationCompetitions(queryClient, "org-1");
    await waitFor(() => expect(reads).toHaveLength(3));
    reads[1]!(listOf(organizationCompetitionFixture, draft));
    reads[0]!(listOf(organizationCompetitionFixture));
    reads[2]!(listOf(organizationCompetitionFixture, draft));
    await act(() => refreshed);

    await waitFor(() => {
      expect(selectorIds(selector.result.current.data)).toEqual(["comp-1", "comp-draft"]);
      expect(selectorIds(inicio.result.current.data)).toEqual(["comp-1", "comp-draft"]);
    });
    expect(reads).toHaveLength(3);
  });

  it("drops a selector read started before the change and keeps Inicio's fresh list", async () => {
    const reads = deferredCompetitionReads();
    const { queryClient, selector, inicio } = mountSelectorAndInicio();
    await waitFor(() => expect(reads).toHaveLength(1));
    reads[0]!(listOf(organizationCompetitionFixture));
    await waitFor(() => expect(inicio.result.current.isSuccess).toBe(true));
    void selector.result.current.refetch();
    await waitFor(() => expect(reads).toHaveLength(2));

    const refreshed = invalidateOrganizationCompetitions(queryClient, "org-1");
    await waitFor(() => expect(reads).toHaveLength(3));
    reads[1]!(listOf(organizationCompetitionFixture));
    reads[2]!(listOf(organizationCompetitionFixture, draft));
    await act(() => refreshed);

    await waitFor(() => {
      expect(selectorIds(selector.result.current.data)).toEqual(["comp-1", "comp-draft"]);
      expect(inicio.result.current.data?.competitions).toHaveLength(2);
    });
    expect(reads).toHaveLength(3);
  });
});
