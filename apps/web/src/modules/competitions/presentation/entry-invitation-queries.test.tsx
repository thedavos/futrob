// @vitest-environment jsdom

import type { PropsWithChildren } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  EntryInvitationLinkResponse,
  ListSentEntryInvitationsResponse,
  SentEntryInvitationDto,
} from "@futrob/api-contracts";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import { CompetitionsClientError } from "./competitions-browser-client.ts";
import { useCompetitionEntryInvitations } from "./entry-invitations/use-competition-entry-invitations.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  useEntryInvitationCommands,
  useRespondToEntryInvitation,
  useSentEntryInvitationsQuery,
} from "./entry-invitation-queries.ts";

const getEntryInvitationLink = vi.fn<() => Promise<EntryInvitationLinkResponse>>();
const inviteTeamCaptain = vi.fn<() => Promise<SentEntryInvitationDto>>();
const revokeEntryInvitation = vi.fn<() => Promise<void>>();
const listSentEntryInvitations =
  vi.fn<
    (options?: { readonly signal?: AbortSignal }) => Promise<ListSentEntryInvitationsResponse>
  >();

vi.mock("./entry-invitations-browser-client.ts", () => ({
  getEntryInvitationLink: () => getEntryInvitationLink(),
  inviteTeamCaptain: () => inviteTeamCaptain(),
  declineEntryInvitation: async () => undefined,
  revokeEntryInvitation: () => revokeEntryInvitation(),
  listSentEntryInvitations: (
    _orgId: string,
    _compId: string,
    options?: { readonly signal?: AbortSignal },
  ) => listSentEntryInvitations(options),
}));

const sentKey = queryKeys.competitions.entryInvitations("org-1", "competition-1");

function invitation(id: string): SentEntryInvitationDto {
  return {
    id,
    inviteeActorId: `actor-${id}`,
    inviteeLabel: `Capitán ${id}`,
    message: null,
    status: "pending",
    createdAt: "2026-10-20T00:00:00.000Z",
    expiresAt: null,
    respondedAt: null,
    acceptedEntryId: null,
  };
}

function renderCommands() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  queryClient.setQueryData<ListSentEntryInvitationsResponse>(sentKey, {
    invitations: [invitation("a"), invitation("b")],
  });
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useEntryInvitationCommands("org-1", "competition-1"), {
    wrapper,
  });
  const statuses = () =>
    queryClient
      .getQueryData<ListSentEntryInvitationsResponse>(sentKey)
      ?.invitations.map((sent) => [sent.id, sent.status]);
  return { queryClient, result, statuses, wrapper };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("revoking a sent entry invitation", () => {
  it("keeps the invitation pending until the server confirms revocation", async () => {
    let finishRevoke!: () => void;
    revokeEntryInvitation.mockReturnValue(
      new Promise<void>((resolve) => {
        finishRevoke = resolve;
      }),
    );
    listSentEntryInvitations.mockResolvedValue({
      invitations: [{ ...invitation("a"), status: "revoked" }, invitation("b")],
    });
    const { result, statuses } = renderCommands();

    act(() => result.current.revoke.mutate("a"));

    await waitFor(() => expect(result.current.revoke.isPending).toBe(true));
    expect(statuses()).toEqual([
      ["a", "pending"],
      ["b", "pending"],
    ]);

    await act(async () => {
      finishRevoke();
    });
    await waitFor(() => expect(result.current.revoke.isSuccess).toBe(true));
    expect(statuses()).toEqual([
      ["a", "revoked"],
      ["b", "pending"],
    ]);
  });

  it("keeps the invitation pending, marks an error, and invalidates the sent list when revoking fails", async () => {
    revokeEntryInvitation.mockRejectedValue(new Error("already decided"));
    const { queryClient, result, statuses } = renderCommands();

    await act(() => result.current.revoke.mutateAsync("a").catch(() => undefined));

    expect(statuses()).toEqual([
      ["a", "pending"],
      ["b", "pending"],
    ]);
    expect(queryClient.getQueryState(sentKey)?.isInvalidated).toBe(true);
    await waitFor(() => expect(result.current.revoke.isError).toBe(true));
  });

  it("cancels an in-flight sent-invitations read before inserting a newly created invitation", async () => {
    let resolveStaleRead!: (value: ListSentEntryInvitationsResponse) => void;
    let observedSignal: AbortSignal | undefined;
    listSentEntryInvitations.mockImplementation((options) => {
      observedSignal = options?.signal;
      return new Promise<ListSentEntryInvitationsResponse>((resolve) => {
        resolveStaleRead = resolve;
      });
    });
    const created = invitation("c");
    inviteTeamCaptain.mockResolvedValue(created);
    const { queryClient, result, statuses } = renderCommands();

    const staleRead = queryClient.fetchQuery({
      queryKey: sentKey,
      staleTime: 0,
      queryFn: ({ signal }) => listSentEntryInvitations({ signal }),
    });

    await act(async () => {
      await result.current.invite.mutateAsync({
        inviteeActorId: "actor-c",
        inviteeLabel: "Capitán c",
        message: null,
      });
    });
    expect(observedSignal?.aborted).toBe(true);

    resolveStaleRead({ invitations: [invitation("a"), invitation("b")] });
    await staleRead.catch(() => undefined);

    expect(statuses()).toEqual([
      ["c", "pending"],
      ["a", "pending"],
      ["b", "pending"],
    ]);
  });

  it.each([
    ["an expired invitation the server revoked", "revoked"],
    ["an invitation the player declined meanwhile", "declined"],
  ] as const)("shows %s once the player is invited again", async (_name, status) => {
    const again = { ...invitation("a2"), inviteeActorId: "actor-a" };
    const respondedAt = "2026-10-21T00:00:00.000Z";
    inviteTeamCaptain.mockResolvedValue(again);
    listSentEntryInvitations.mockResolvedValue({
      invitations: [again, { ...invitation("a"), status, respondedAt }, invitation("b")],
    });
    const { queryClient, result, statuses, wrapper } = renderCommands();
    renderHook(() => useSentEntryInvitationsQuery("org-1", "competition-1", true), { wrapper });
    expect(listSentEntryInvitations).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.invite.mutateAsync({
        inviteeActorId: "actor-a",
        inviteeLabel: "Capitán a",
        message: null,
      });
    });

    expect(statuses()).toEqual([
      ["a2", "pending"],
      ["a", status],
      ["b", "pending"],
    ]);
    expect(
      queryClient.getQueryData<ListSentEntryInvitationsResponse>(sentKey)?.invitations[1]
        ?.respondedAt,
    ).toBe(respondedAt);
  });

  it("refreshes the sent list when an invite confirms before the initial list load finishes", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    let listCalls = 0;
    listSentEntryInvitations.mockImplementation(() => {
      listCalls += 1;
      if (listCalls === 1) {
        return new Promise<ListSentEntryInvitationsResponse>(() => undefined);
      }
      return Promise.resolve({ invitations: [invitation("new"), invitation("existing")] });
    });
    inviteTeamCaptain.mockResolvedValue(invitation("new"));

    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useEntryInvitationCommands("org-1", "competition-1"), {
      wrapper,
    });

    // Initial list GET is still pending (no cached list yet)
    void queryClient
      .fetchQuery({
        queryKey: sentKey,
        queryFn: ({ signal }) => listSentEntryInvitations({ signal }),
      })
      .catch(() => undefined);

    await act(async () => {
      await result.current.invite.mutateAsync({
        inviteeActorId: "actor-new",
        inviteeLabel: "Capitán new",
        message: null,
      });
    });

    expect(queryClient.getQueryState(sentKey)?.isInvalidated).toBe(true);
  });

  it("shows Procesando… on the pending row while revocation waits for server confirmation", async () => {
    const user = userEvent.setup();
    let finishRevoke!: () => void;
    revokeEntryInvitation.mockReturnValue(
      new Promise<void>((resolve) => {
        finishRevoke = resolve;
      }),
    );
    listSentEntryInvitations.mockResolvedValue({ invitations: [invitation("a")] });
    function SentListHost() {
      const { sentInvitations } = useCompetitionEntryInvitations({
        organizationId: "org-1",
        competitionId: "competition-1",
        competition: { name: "Liga", platform: "playstation" },
        canInvite: true,
        participantsLocked: false,
      });
      return <>{sentInvitations}</>;
    }
    render(
      <PresentationTestProvider initialLocale="es">
        <QueryTestProvider>
          <SentListHost />
        </QueryTestProvider>
      </PresentationTestProvider>,
    );

    const revokeButton = await screen.findByRole("button", {
      name: "Revocar invitación de Capitán a",
    });
    await user.click(revokeButton);

    await waitFor(() => expect(revokeButton).toHaveTextContent("Procesando…"));
    expect(revokeButton).toBeDisabled();
    expect(screen.getByText("Pendiente")).toBeVisible();

    listSentEntryInvitations.mockResolvedValue({
      invitations: [{ ...invitation("a"), status: "revoked" }],
    });
    await act(async () => {
      finishRevoke();
    });
    await waitFor(() => expect(screen.getByText("Revocada")).toBeVisible());
  });
});

function InviteTeam() {
  const { invite, dialog } = useCompetitionEntryInvitations({
    organizationId: "org-1",
    competitionId: "competition-1",
    competition: { name: "Liga", platform: "playstation" },
    canInvite: true,
    participantsLocked: false,
  });
  return (
    <>
      <button type="button" onClick={invite?.onOpen}>
        Invitar equipo
      </button>
      {dialog}
    </>
  );
}

it("retries the invitation link query after showing the competition error", async () => {
  const user = userEvent.setup();
  listSentEntryInvitations.mockResolvedValue({ invitations: [] });
  getEntryInvitationLink
    .mockRejectedValueOnce(new CompetitionsClientError(409, "competitions.not_editable"))
    .mockResolvedValueOnce({
      link: { id: "link-1", code: "share-1", createdAt: "2026-10-20T00:00:00.000Z" },
    });
  render(
    <PresentationTestProvider initialLocale="es">
      <QueryTestProvider>
        <InviteTeam />
      </QueryTestProvider>
    </PresentationTestProvider>,
  );

  await user.click(screen.getByRole("button", { name: "Invitar equipo" }));
  await user.click(await screen.findByRole("tab", { name: "Por enlace" }));
  const alert = await screen.findByText("La competición ya no admite equipos nuevos.");
  expect(alert).toBeVisible();
  expect(getEntryInvitationLink).toHaveBeenCalledOnce();
  await user.click(screen.getByRole("button", { name: "Reintentar" }));

  expect(await screen.findByRole("textbox", { name: "Enlace de invitación" })).toHaveValue(
    `${window.location.origin}/entry-invitations/link/share-1`,
  );
  expect(getEntryInvitationLink).toHaveBeenCalledTimes(2);
});

it("invalidates personal pending and paged activity after an invitation response", async () => {
  const client = new QueryClient();
  const filters = { status: "open", requiresAction: true } as const;
  const keys = [
    queryKeys.activities.mine({ ...filters, limit: 50 }),
    queryKeys.activities.mineFeed(filters),
    queryKeys.activities.mineFeed(),
  ];
  for (const key of keys) client.setQueryData(key, {});
  const { result } = renderHook(() => useRespondToEntryInvitation({ invitationId: "inv-1" }), {
    wrapper: ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  await act(async () => {
    await result.current.decline.mutateAsync("inv-1");
  });
  for (const key of keys) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
});
