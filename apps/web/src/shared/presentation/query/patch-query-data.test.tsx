// @vitest-environment jsdom

import type { PropsWithChildren } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  ActorPreferencesDto,
  CompetitionDraftDto,
  EmailPreferencesDto,
  ListCompetitionParticipantsResponse,
  ListMemberAccessGrantsResponse,
  MemberAccessGrantDto,
} from "@futrob/api-contracts";
import { purgeCachedIdentity } from "./identity-change.ts";
import { beginOptimisticQueryPatch } from "./patch-query-data.ts";
import { queryKeys } from "./query-keys.ts";
import { useSaveActorPreferencesMutation } from "@/modules/identity/presentation/identity-queries.ts";
import { identityBrowserClient } from "@/modules/identity/presentation/identity-browser-client.ts";
import { useSaveEmailPreferencesMutation } from "@/modules/notifications/presentation/email-queries.ts";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import {
  useAddCompetitionParticipantMutation,
  useUpdateCompetitionDraftMutation,
  useUpdateCompetitionExploreListingMutation,
} from "@/modules/competitions/presentation/competition-queries.ts";
import { leagueDraft } from "@/modules/competitions/presentation/competition-rules-fixtures.ts";
import {
  useGrantMemberPermissionMutation,
  useRevokeMemberGrantMutation,
} from "@/modules/organizations/presentation/organization-queries.ts";
import { organizationsBrowserClient } from "@/modules/organizations/presentation/organizations-browser-client.ts";
import { invalidateEncounterResultProjections } from "@/modules/results/presentation/official-selection-queries.ts";
import { useDecideTeamEntryMutation } from "@/modules/teams/presentation/competition-team-queries.ts";
import { teamsBrowserClient } from "@/modules/teams/presentation/teams-browser-client.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: PropsWithChildren) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("optimistic UI rollback under overlapping preference writes", () => {
  it("preserves a later sidebarLayout write when an earlier write fails, and restores base if both fail", async () => {
    const first = deferred<ActorPreferencesDto>();
    const second = deferred<ActorPreferencesDto>();
    vi.spyOn(identityBrowserClient, "saveActorPreferences")
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity }, mutations: { retry: false } },
    });
    const key = queryKeys.identity.preferences();
    queryClient.setQueryData<ActorPreferencesDto>(key, { sidebarLayout: "navigation" });

    const { result } = renderHook(
      () => ({
        first: useSaveActorPreferencesMutation(),
        second: useSaveActorPreferencesMutation(),
      }),
      { wrapper: createWrapper(queryClient) },
    );

    act(() => result.current.first.mutate({ sidebarLayout: "pending-queue" }));
    await waitFor(() =>
      expect(queryClient.getQueryData<ActorPreferencesDto>(key)?.sidebarLayout).toBe(
        "pending-queue",
      ),
    );

    act(() => result.current.second.mutate({ sidebarLayout: "navigation" }));
    await waitFor(() =>
      expect(queryClient.getQueryData<ActorPreferencesDto>(key)?.sidebarLayout).toBe("navigation"),
    );

    // First fails while second is pending -> second's value stays intact.
    await act(async () => {
      first.reject(new Error("network"));
    });
    await waitFor(() => expect(result.current.first.isError).toBe(true));
    expect(queryClient.getQueryData<ActorPreferencesDto>(key)?.sidebarLayout).toBe("navigation");

    // Second also fails -> restores confirmed base ("navigation"), never ghosting failed "pending-queue".
    await act(async () => {
      second.reject(new Error("network"));
    });
    await waitFor(() => expect(result.current.second.isError).toBe(true));
    expect(queryClient.getQueryData<ActorPreferencesDto>(key)?.sidebarLayout).toBe("navigation");
  });

  it("rolls back only the failed field across overlapping email preference writes and advances confirmed base on success", async () => {
    const first = deferred<EmailPreferencesDto>();
    const second = deferred<EmailPreferencesDto>();
    vi.spyOn(browserSdkClient().email, "savePreferences")
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity }, mutations: { retry: false } },
    });
    const key = queryKeys.notifications.emailPreferences();
    queryClient.setQueryData<EmailPreferencesDto>(key, {
      locale: "es",
      nonCriticalEmail: true,
    });

    const { result } = renderHook(
      () => ({
        localeWrite: useSaveEmailPreferencesMutation(),
        noticesWrite: useSaveEmailPreferencesMutation(),
      }),
      { wrapper: createWrapper(queryClient) },
    );

    // Write 1 changes locale: es -> en
    act(() => result.current.localeWrite.mutate({ locale: "en", nonCriticalEmail: true }));
    await waitFor(() =>
      expect(queryClient.getQueryData<EmailPreferencesDto>(key)).toEqual({
        locale: "en",
        nonCriticalEmail: true,
      }),
    );

    // Write 2 changes nonCriticalEmail: true -> false (while locale write is still in flight)
    act(() => result.current.noticesWrite.mutate({ locale: "en", nonCriticalEmail: false }));
    await waitFor(() =>
      expect(queryClient.getQueryData<EmailPreferencesDto>(key)).toEqual({
        locale: "en",
        nonCriticalEmail: false,
      }),
    );

    // Write 1 fails -> locale reverts to "es", but Write 2's nonCriticalEmail: false survives!
    await act(async () => {
      first.reject(new Error("timeout"));
    });
    await waitFor(() => expect(result.current.localeWrite.isError).toBe(true));
    expect(queryClient.getQueryData<EmailPreferencesDto>(key)).toEqual({
      locale: "es",
      nonCriticalEmail: false,
    });

    // Write 2 succeeds -> confirmed state sticks.
    await act(async () => {
      second.resolve({ locale: "es", nonCriticalEmail: false });
    });
    await waitFor(() => expect(result.current.noticesWrite.isSuccess).toBe(true));
    expect(queryClient.getQueryData<EmailPreferencesDto>(key)).toEqual({
      locale: "es",
      nonCriticalEmail: false,
    });
  });

  it("serializes overlapping sidebarLayout saves across mounts so cache matches the server's final write", async () => {
    const first = deferred<ActorPreferencesDto>();
    const second = deferred<ActorPreferencesDto>();
    const saveSpy = vi
      .spyOn(identityBrowserClient, "saveActorPreferences")
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity }, mutations: { retry: false } },
    });
    const key = queryKeys.identity.preferences();
    queryClient.setQueryData<ActorPreferencesDto>(key, { sidebarLayout: "navigation" });

    const mountA = renderHook(() => useSaveActorPreferencesMutation(), {
      wrapper: createWrapper(queryClient),
    });
    const mountB = renderHook(() => useSaveActorPreferencesMutation(), {
      wrapper: createWrapper(queryClient),
    });

    // Mount A starts saving "pending-queue", then Mount B saves "navigation" while A is in flight.
    act(() => mountA.result.current.mutate({ sidebarLayout: "pending-queue" }));
    act(() => mountB.result.current.mutate({ sidebarLayout: "navigation" }));

    // Shared mutation scope serializes the network writes so B does not race ahead of A.
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    expect(queryClient.getQueryData<ActorPreferencesDto>(key)?.sidebarLayout).toBe("navigation");

    await act(async () => {
      first.resolve({ sidebarLayout: "pending-queue" });
    });
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(2));
    // While B is in flight, optimistic "navigation" remains visible without flickering back.
    expect(queryClient.getQueryData<ActorPreferencesDto>(key)?.sidebarLayout).toBe("navigation");

    await act(async () => {
      second.resolve({ sidebarLayout: "navigation" });
    });
    await waitFor(() => expect(mountB.result.current.isSuccess).toBe(true));
    expect(queryClient.getQueryData<ActorPreferencesDto>(key)?.sidebarLayout).toBe("navigation");
  });

  it("preserves a newer confirmed patch when an older overlapping patch settles out of order", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } },
    });
    const key = queryKeys.identity.preferences();
    queryClient.setQueryData<ActorPreferencesDto>(key, { sidebarLayout: "navigation" });

    const older = beginOptimisticQueryPatch<ActorPreferencesDto>(queryClient, key, (current) => ({
      ...current,
      sidebarLayout: "pending-queue",
    }));
    const newer = beginOptimisticQueryPatch<ActorPreferencesDto>(queryClient, key, (current) => ({
      ...current,
      sidebarLayout: "navigation",
    }));

    // Newer confirms first -> must NOT replay older pending patch ("pending-queue").
    newer.commit({ sidebarLayout: "navigation" });
    expect(queryClient.getQueryData<ActorPreferencesDto>(key)?.sidebarLayout).toBe("navigation");

    // Older later fails or settles late -> newer confirmed choice stays intact.
    older.rollback();
    expect(queryClient.getQueryData<ActorPreferencesDto>(key)?.sidebarLayout).toBe("navigation");
  });

  it("ignores a late rollback from a previous account after purgeCachedIdentity", async () => {
    const accountAWrite = deferred<ActorPreferencesDto>();
    const saveSpy = vi
      .spyOn(identityBrowserClient, "saveActorPreferences")
      .mockReturnValueOnce(accountAWrite.promise);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity }, mutations: { retry: false } },
    });
    const key = queryKeys.identity.preferences();
    queryClient.setQueryData<ActorPreferencesDto>(key, { sidebarLayout: "navigation" });

    const { result } = renderHook(() => useSaveActorPreferencesMutation(), {
      wrapper: createWrapper(queryClient),
    });

    act(() => result.current.mutate({ sidebarLayout: "pending-queue" }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    expect(queryClient.getQueryData<ActorPreferencesDto>(key)?.sidebarLayout).toBe("pending-queue");

    // Account switches to B: cache resets and B's preferences load
    act(() => purgeCachedIdentity(queryClient));
    queryClient.setQueryData<ActorPreferencesDto>(key, { sidebarLayout: "pending-queue" });

    // Account A's deferred write now fails -> must NOT overwrite B's cache with A's base ("navigation")
    await act(async () => {
      accountAWrite.reject(new Error("account A rejected"));
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(queryClient.getQueryData<ActorPreferencesDto>(key)?.sidebarLayout).toBe("pending-queue");
  });

  it("drops a queued sidebarLayout PUT after purgeCachedIdentity so account B is never mutated", async () => {
    const first = deferred<ActorPreferencesDto>();
    const saveSpy = vi
      .spyOn(identityBrowserClient, "saveActorPreferences")
      .mockReturnValueOnce(first.promise);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity }, mutations: { retry: false } },
    });
    const key = queryKeys.identity.preferences();
    queryClient.setQueryData<ActorPreferencesDto>(key, { sidebarLayout: "navigation" });

    const mountA = renderHook(() => useSaveActorPreferencesMutation(), {
      wrapper: createWrapper(queryClient),
    });
    const mountB = renderHook(() => useSaveActorPreferencesMutation(), {
      wrapper: createWrapper(queryClient),
    });

    // Account A sends write #1 and queues write #2 behind the shared scope.
    act(() => mountA.result.current.mutate({ sidebarLayout: "pending-queue" }));
    act(() => mountB.result.current.mutate({ sidebarLayout: "navigation" }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));

    // Tab switches to Account B before write #1 finishes.
    act(() => purgeCachedIdentity(queryClient));
    queryClient.setQueryData<ActorPreferencesDto>(key, { sidebarLayout: "pending-queue" });

    // Write #1 finishes, releasing the mutation scope queue -> write #2 must NEVER send a PUT.
    await act(async () => {
      first.resolve({ sidebarLayout: "pending-queue" });
    });
    await waitFor(() => expect(mountB.result.current.isError).toBe(true));
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData<ActorPreferencesDto>(key)?.sidebarLayout).toBe("pending-queue");
  });

  it("drops a queued sidebarLayout PUT when another tab starts an identity transition before purge runs", async () => {
    window.localStorage.setItem("futrob:identity-epoch", "epoch-a");
    const first = deferred<ActorPreferencesDto>();
    const saveSpy = vi
      .spyOn(identityBrowserClient, "saveActorPreferences")
      .mockReturnValueOnce(first.promise);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity }, mutations: { retry: false } },
    });
    const key = queryKeys.identity.preferences();
    queryClient.setQueryData<ActorPreferencesDto>(key, { sidebarLayout: "navigation" });

    const mountA = renderHook(() => useSaveActorPreferencesMutation(), {
      wrapper: createWrapper(queryClient),
    });
    const mountB = renderHook(() => useSaveActorPreferencesMutation(), {
      wrapper: createWrapper(queryClient),
    });

    act(() => mountA.result.current.mutate({ sidebarLayout: "pending-queue" }));
    act(() => mountB.result.current.mutate({ sidebarLayout: "navigation" }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));

    // Another tab writes the shared identity-pending marker before this tab processes purgeCachedIdentity.
    window.localStorage.setItem("futrob:identity-pending:tab-2", "1700000000000");

    await act(async () => {
      first.resolve({ sidebarLayout: "pending-queue" });
    });
    await waitFor(() => expect(mountB.result.current.isError).toBe(true));
    expect(saveSpy).toHaveBeenCalledTimes(1);
    window.localStorage.removeItem("futrob:identity-pending:tab-2");
    window.localStorage.removeItem("futrob:identity-epoch");
  });
});

describe("optimistic UI rollback under overlapping competition draft metadata writes", () => {
  it("keeps overlapping explore-listing update when an earlier draft metadata save fails, and commits base cleanly", async () => {
    const draftSave = deferred<Response>();
    const listingSave = deferred<Response>();
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const path = String(input);
        if (path.endsWith("/explore-listing")) return listingSave.promise;
        return draftSave.promise;
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity }, mutations: { retry: false } },
    });
    const draftKey = queryKeys.competitions.draft("org-1", "competition-1");
    queryClient.setQueryData<CompetitionDraftDto>(draftKey, leagueDraft);

    const { result } = renderHook(
      () => ({
        updateDraft: useUpdateCompetitionDraftMutation("org-1", "competition-1"),
        updateListing: useUpdateCompetitionExploreListingMutation("org-1", "competition-1"),
      }),
      { wrapper: createWrapper(queryClient) },
    );

    const renameInput = {
      name: "Liga Optimista",
      gameEdition: leagueDraft.competition.gameEdition,
      platform: leagueDraft.competition.platform,
      region: leagueDraft.competition.region,
      timeZone: leagueDraft.competition.timeZone,
      format: leagueDraft.competition.format,
      teams: leagueDraft.competition.teams,
      schedule: leagueDraft.competition.schedule,
      cover: leagueDraft.competition.cover,
      rules: {
        regularStage: leagueDraft.rules.regularStage,
        knockoutStage: leagueDraft.rules.knockoutStage,
        maxRosterSize: leagueDraft.rules.maxRosterSize,
        rankingEligibility: leagueDraft.rules.rankingEligibility,
      },
    };

    // 1. Rename draft optimistically
    act(() => result.current.updateDraft.mutate(renameInput));
    await waitFor(() =>
      expect(queryClient.getQueryData<CompetitionDraftDto>(draftKey)?.competition.name).toBe(
        "Liga Optimista",
      ),
    );

    // 2. Toggle exploreListing optimistically while rename is still in flight
    act(() => result.current.updateListing.mutate("unlisted"));
    await waitFor(() =>
      expect(
        queryClient.getQueryData<CompetitionDraftDto>(draftKey)?.competition.exploreListing,
      ).toBe("unlisted"),
    );

    // 3. Rename fails -> name rolls back to original, while exploreListing stays "unlisted"!
    await act(async () => {
      draftSave.resolve(Response.json({ code: "api.internal_error" }, { status: 500 }));
    });
    await waitFor(() => expect(result.current.updateDraft.isError).toBe(true));
    const afterFirstFail = queryClient.getQueryData<CompetitionDraftDto>(draftKey);
    expect(afterFirstFail?.competition.name).toBe(leagueDraft.competition.name);
    expect(afterFirstFail?.competition.exploreListing).toBe("unlisted");

    // 4. Listing save also fails -> reverts cleanly back to original confirmed draft.
    await act(async () => {
      listingSave.resolve(Response.json({ code: "api.internal_error" }, { status: 500 }));
    });
    await waitFor(() => expect(result.current.updateListing.isError).toBe(true));
    const afterBothFail = queryClient.getQueryData<CompetitionDraftDto>(draftKey);
    expect(afterBothFail?.competition.name).toBe(leagueDraft.competition.name);
    expect(afterBothFail?.competition.exploreListing).toBe(leagueDraft.competition.exploreListing);
  });
});

describe("server-confirmed setQueryData and targeted invalidation for server-invariant mutations", () => {
  it("cancels an in-flight team detail GET before writing a confirmed entry approval", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity }, mutations: { retry: false } },
    });
    const detailKey = queryKeys.teams.competitionManagementDetail(
      "org-1",
      "competition-1",
      "team-1",
    );
    const pendingDetail = {
      team: { id: "team-1", name: "Cóndor FC" },
      entry: { id: "entry-1", status: "pending" },
    };
    queryClient.setQueryData(detailKey, pendingDetail);

    let resolveStaleDetail!: (value: typeof pendingDetail) => void;
    let detailSignal: AbortSignal | undefined;
    const staleDetailRead = queryClient.fetchQuery({
      queryKey: detailKey,
      staleTime: 0,
      queryFn: ({ signal }) => {
        detailSignal = signal;
        return new Promise<typeof pendingDetail>((resolve) => {
          resolveStaleDetail = resolve;
        });
      },
    });

    vi.spyOn(teamsBrowserClient, "decideEntry").mockResolvedValueOnce({
      id: "entry-1",
      organizationId: "org-1",
      competitionId: "competition-1",
      teamId: "team-1",
      status: "approved",
      createdAt: "2026-10-20T00:00:00.000Z",
    });

    const { result } = renderHook(
      () => useDecideTeamEntryMutation("org-1", "competition-1", "team-1"),
      { wrapper: createWrapper(queryClient) },
    );

    await act(async () => {
      await result.current.mutateAsync({ entryId: "entry-1", decision: "approve" });
    });
    expect(detailSignal?.aborted).toBe(true);

    resolveStaleDetail(pendingDetail);
    await staleDetailRead.catch(() => undefined);

    expect(queryClient.getQueryData<typeof pendingDetail>(detailKey)?.entry.status).toBe(
      "approved",
    );
  });

  it("waits for server confirmation before writing an added participant into cache", async () => {
    const serverEntry = {
      id: "entry-new",
      organizationId: "org-1",
      competitionId: "competition-1",
      teamId: "team-new",
      status: "approved" as const,
      createdAt: "2026-10-20T00:00:00.000Z",
    };
    const pending = deferred<Response>();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => pending.promise),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity }, mutations: { retry: false } },
    });
    const participantsKey = queryKeys.competitions.participants("org-1", "competition-1");
    queryClient.setQueryData<ListCompetitionParticipantsResponse>(participantsKey, {
      participants: [],
    });

    const { result } = renderHook(
      () => useAddCompetitionParticipantMutation("org-1", "competition-1"),
      { wrapper: createWrapper(queryClient) },
    );

    act(() => result.current.mutate({ kind: "existing-team", teamId: "team-new" }));
    await waitFor(() => expect(result.current.isPending).toBe(true));
    // No optimistic insert while pending
    expect(
      queryClient.getQueryData<ListCompetitionParticipantsResponse>(participantsKey)?.participants,
    ).toEqual([]);

    await act(async () => {
      pending.resolve(Response.json(serverEntry));
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(
      queryClient.getQueryData<ListCompetitionParticipantsResponse>(participantsKey)?.participants,
    ).toEqual([serverEntry]);
  });

  it("updates member grants via setQueryData only after server confirmation", async () => {
    const grant: MemberAccessGrantDto = {
      id: "grant-1",
      organizationId: "org-1",
      actorId: "actor-2",
      permission: "results.approve",
      effect: "allow",
      scopeType: "competition",
      scopeId: "comp-1",
      competitionId: "comp-1",
      grantedByActorId: "actor-1",
      reason: "Delegación",
      createdAt: "2026-10-20T00:00:00.000Z",
      updatedAt: "2026-10-20T00:00:00.000Z",
    };
    const pendingUpsert = deferred<MemberAccessGrantDto>();
    const pendingRevoke = deferred<void>();
    vi.spyOn(organizationsBrowserClient, "upsertGrant").mockReturnValueOnce(pendingUpsert.promise);
    vi.spyOn(organizationsBrowserClient, "revokeGrant").mockReturnValueOnce(pendingRevoke.promise);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity }, mutations: { retry: false } },
    });
    const grantsKey = queryKeys.organizations.memberGrants("org-1", "actor-2");
    queryClient.setQueryData<ListMemberAccessGrantsResponse>(grantsKey, { grants: [] });

    const { result } = renderHook(
      () => ({
        grant: useGrantMemberPermissionMutation("org-1", "actor-2"),
        revoke: useRevokeMemberGrantMutation("org-1", "actor-2"),
      }),
      { wrapper: createWrapper(queryClient) },
    );

    act(() =>
      result.current.grant.mutate({
        targetActorId: "actor-2",
        organizationId: "org-1",
        competitionId: "comp-1",
        permission: "results.approve",
        effect: "allow",
        scopeType: "competition",
        scopeId: "comp-1",
      }),
    );
    await waitFor(() => expect(result.current.grant.isPending).toBe(true));
    expect(queryClient.getQueryData<ListMemberAccessGrantsResponse>(grantsKey)?.grants).toEqual([]);

    await act(async () => {
      pendingUpsert.resolve(grant);
    });
    await waitFor(() => expect(result.current.grant.isSuccess).toBe(true));
    expect(queryClient.getQueryData<ListMemberAccessGrantsResponse>(grantsKey)?.grants).toEqual([
      grant,
    ]);

    act(() => result.current.revoke.mutate(grant));
    await waitFor(() => expect(result.current.revoke.isPending).toBe(true));
    expect(queryClient.getQueryData<ListMemberAccessGrantsResponse>(grantsKey)?.grants).toEqual([
      grant,
    ]);

    await act(async () => {
      pendingRevoke.resolve(undefined);
    });
    await waitFor(() => expect(result.current.revoke.isSuccess).toBe(true));
    expect(queryClient.getQueryData<ListMemberAccessGrantsResponse>(grantsKey)?.grants).toEqual([]);
  });

  it("invalidates only affected encounter and competition projections on result commands", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    const targetMatchCenter = queryKeys.encounters.matchCenter({
      actorId: "actor-1",
      organizationId: "org-1",
      competitionId: "comp-1",
      encounterId: "enc-1",
    });
    const targetList = queryKeys.encounters.competitionForActor("org-1", "comp-1", "actor-1");
    const otherCompetitionList = queryKeys.encounters.competitionForActor(
      "org-1",
      "comp-2",
      "actor-1",
    );
    const otherMatchCenter = queryKeys.encounters.matchCenter({
      actorId: "actor-1",
      organizationId: "org-1",
      competitionId: "comp-2",
      encounterId: "enc-2",
    });
    const targetFixture = queryKeys.scheduling.currentFixtureForActor("org-1", "comp-1", "actor-1");
    const otherFixture = queryKeys.scheduling.currentFixtureForActor("org-1", "comp-2", "actor-1");

    for (const key of [
      targetMatchCenter,
      targetList,
      otherCompetitionList,
      otherMatchCenter,
      targetFixture,
      otherFixture,
    ]) {
      queryClient.setQueryData(key, {});
    }

    await invalidateEncounterResultProjections(
      queryClient,
      { organizationId: "org-1", competitionId: "comp-1", encounterId: "enc-1" },
      { officialResultChanged: true },
    );

    expect(queryClient.getQueryState(targetMatchCenter)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(targetList)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(targetFixture)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(otherCompetitionList)?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(otherMatchCenter)?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(otherFixture)?.isInvalidated).toBe(false);
  });
});
