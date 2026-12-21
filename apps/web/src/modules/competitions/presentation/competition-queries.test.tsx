// @vitest-environment jsdom

import type { PropsWithChildren } from "react";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  CompetitionDraftDto,
  CompetitionEntryDto,
  ListCompetitionParticipantsResponse,
} from "@futrob/api-contracts";
import { createAppQueryClient } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { leagueDraft } from "./competition-rules-fixtures.ts";
import { CompetitionsClientError } from "./competitions-browser-client.ts";
import {
  useCompetitionRulesQuery,
  usePublishCompetitionMutation,
  useRemoveCompetitionParticipantMutation,
  useUpdateCompetitionCoverMutation,
  useUpdateCompetitionDraftMutation,
} from "./competition-queries.ts";

const removeCompetitionParticipant = vi.fn<() => Promise<void>>();
const updateCompetitionDraft = vi.fn<() => Promise<CompetitionDraftDto>>();
const updateCompetitionCover = vi.fn<() => Promise<CompetitionDraftDto>>();
const publishCompetition = vi.fn<() => Promise<CompetitionDraftDto>>();
const getCompetitionDraft = vi.fn<() => Promise<CompetitionDraftDto>>();

vi.mock("./competitions-browser-client.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./competitions-browser-client.ts")>()),
  removeCompetitionParticipant: () => removeCompetitionParticipant(),
  updateCompetitionDraft: () => updateCompetitionDraft(),
  updateCompetitionCover: () => updateCompetitionCover(),
  publishCompetition: () => publishCompetition(),
  getCompetitionDraft: () => getCompetitionDraft(),
}));

const participantsKey = queryKeys.competitions.participants("org-1", "competition-1");

function entry(id: string): CompetitionEntryDto {
  return {
    id,
    organizationId: "org-1",
    competitionId: "competition-1",
    teamId: `team-${id}`,
    status: "approved",
    createdAt: "2026-10-20T00:00:00.000Z",
  };
}

function renderRemove() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  queryClient.setQueryData<ListCompetitionParticipantsResponse>(participantsKey, {
    participants: [entry("entry-1"), entry("entry-2")],
  });
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => useRemoveCompetitionParticipantMutation("org-1", "competition-1"),
    { wrapper },
  );
  const participantIds = () =>
    queryClient
      .getQueryData<ListCompetitionParticipantsResponse>(participantsKey)
      ?.participants.map((participant) => participant.id);
  return { queryClient, result, participantIds };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("removing a competition participant", () => {
  it("keeps the participant in cache until the server confirms removal", async () => {
    let finishRemove!: () => void;
    removeCompetitionParticipant.mockReturnValue(
      new Promise<void>((resolve) => {
        finishRemove = resolve;
      }),
    );
    const { result, participantIds } = renderRemove();

    act(() => result.current.mutate("entry-1"));

    await waitFor(() => expect(result.current.isPending).toBe(true));
    expect(participantIds()).toEqual(["entry-1", "entry-2"]);

    await act(async () => {
      finishRemove();
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(participantIds()).toEqual(["entry-2"]);
  });

  it("keeps the participant untouched and invalidates the list to reconcile when removing fails", async () => {
    removeCompetitionParticipant.mockRejectedValue(new Error("not editable"));
    const { queryClient, result, participantIds } = renderRemove();

    await act(() => result.current.mutateAsync("entry-1").catch(() => undefined));

    expect(participantIds()).toEqual(["entry-1", "entry-2"]);
    expect(queryClient.getQueryState(participantsKey)?.isInvalidated).toBe(true);
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("commands on a competition draft", () => {
  it("publishes only after an earlier draft save has reached the server", async () => {
    let finishSave: (draft: CompetitionDraftDto) => void = () => {};
    updateCompetitionDraft.mockReturnValue(
      new Promise((resolve) => {
        finishSave = resolve;
      }),
    );
    publishCompetition.mockResolvedValue(leagueDraft);
    const queryClient = new QueryClient();
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => ({
        update: useUpdateCompetitionDraftMutation("org-1", "competition-1"),
        publish: usePublishCompetitionMutation("org-1", "competition-1"),
      }),
      { wrapper },
    );

    act(() => result.current.update.mutate({} as never));
    act(() => result.current.publish.mutate());
    await waitFor(() => expect(updateCompetitionDraft).toHaveBeenCalled());
    expect(publishCompetition).not.toHaveBeenCalled();

    finishSave(leagueDraft);

    await waitFor(() => expect(publishCompetition).toHaveBeenCalled());
  });

  it("shows the saved draft the server returned", async () => {
    const saved = { ...leagueDraft, competition: { ...leagueDraft.competition, name: "Liga Sur" } };
    updateCompetitionDraft.mockResolvedValue(saved);
    const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    const draftKey = queryKeys.competitions.draft("org-1", "competition-1");
    queryClient.setQueryData(draftKey, leagueDraft);
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => useUpdateCompetitionDraftMutation("org-1", "competition-1"),
      { wrapper },
    );

    await act(() => result.current.mutateAsync({} as never));

    expect(queryClient.getQueryData<CompetitionDraftDto>(draftKey)?.competition.name).toBe(
      "Liga Sur",
    );
  });

  it("marks the explore catalog stale once a cover is saved", async () => {
    updateCompetitionCover.mockResolvedValue(leagueDraft);
    const queryClient = new QueryClient();
    const catalogKey = [...queryKeys.competitions.all, "explore", {}, "actor-1"];
    queryClient.setQueryData(catalogKey, { pages: [], pageParams: [] });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => useUpdateCompetitionCoverMutation("org-1", "competition-1"),
      { wrapper },
    );

    await act(() => result.current.mutateAsync({ kind: "preset", preset: "league" }));

    expect(queryClient.getQueryState(catalogKey)?.isInvalidated).toBe(true);
  });

  it("marks the rules view stale once a draft is saved", async () => {
    updateCompetitionDraft.mockResolvedValue(leagueDraft);
    const queryClient = new QueryClient();
    const rulesKey = queryKeys.competitions.rules("org-1", "competition-1");
    queryClient.setQueryData(rulesKey, { kind: "rules", draft: leagueDraft });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => useUpdateCompetitionDraftMutation("org-1", "competition-1"),
      { wrapper },
    );

    await act(() => result.current.mutateAsync({} as never));

    expect(queryClient.getQueryState(rulesKey)?.isInvalidated).toBe(true);
  });

  it("lets the rules view finish its own read when a save lands meanwhile", async () => {
    let finishRead: (draft: CompetitionDraftDto) => void = () => {};
    getCompetitionDraft.mockReturnValue(
      new Promise((resolve) => {
        finishRead = resolve;
      }),
    );
    updateCompetitionDraft.mockResolvedValue(leagueDraft);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => ({
        rules: useCompetitionRulesQuery("org-1", "competition-1"),
        update: useUpdateCompetitionDraftMutation("org-1", "competition-1"),
      }),
      { wrapper },
    );
    await waitFor(() => expect(getCompetitionDraft).toHaveBeenCalled());

    await act(() => result.current.update.mutateAsync({} as never));
    act(() => finishRead(leagueDraft));

    await waitFor(() => expect(result.current.rules.data?.kind).toBe("rules"));
  });
});

describe("rules freshness", () => {
  it("keeps loaded rules on return to the tab but asks again after a refusal", async () => {
    getCompetitionDraft.mockRejectedValueOnce(
      new CompetitionsClientError(403, "authorization.forbidden"),
    );
    getCompetitionDraft.mockResolvedValue(leagueDraft);
    const queryClient = createAppQueryClient();
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useCompetitionRulesQuery("org-1", "competition-1"), {
      wrapper,
    });
    await waitFor(() => expect(result.current.data?.kind).toBe("refused"));

    act(() => focusManager.onFocus());
    await waitFor(() => expect(result.current.data?.kind).toBe("rules"));
    expect(getCompetitionDraft).toHaveBeenCalledTimes(2);

    act(() => focusManager.onFocus());
    expect(result.current.isFetching).toBe(false);
    expect(getCompetitionDraft).toHaveBeenCalledTimes(2);
  });
});
